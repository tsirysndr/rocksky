defmodule RemoteWs.Ws.PlaybackWorker do
  @moduledoc "Runs ordered profile, cache and scrobble work outside the socket reader."
  use GenServer
  require Logger
  alias RemoteWs.NowPlaying
  alias RemoteWs.Ws.Latest

  def start(owner, did, id, name) do
    {:ok, pid} = GenServer.start_link(__MODULE__, {owner, did, id, name})
    {pid, GenServer.call(pid, :table)}
  end

  def init({owner, did, id, name}) do
    Process.monitor(owner)
    {:ok, %{owner: owner, did: did, id: id, name: name, queue: nil, table: Latest.new()}}
  end

  def handle_call(:table, _, s), do: {:reply, s.table, s}
  def handle_call(:finish, _, s), do: {:stop, :normal, :ok, s}

  def handle_info({:latest, table, {epoch, type} = key}, s) do
    data = Latest.take(table, key)

    s =
      case type do
        "track" ->
          enriched = NowPlaying.handle_track(s.did, s.id, s.name, data)
          fields = Map.take(enriched, ~w(liked album_art song_uri album_uri artist_uri))
          send(s.owner, {:track_fields, epoch, fields})
          s

        "queue" ->
          items = data["queue"]
          now = System.monotonic_time(:second)

          enriched =
            case s.queue do
              {^items, rows, expires} when now < expires ->
                NowPlaying.cache_queue(s.did, s.id, Map.put(data, "queue", rows))

              _ ->
                NowPlaying.handle_queue(s.did, s.id, data)
            end

          if enriched != data, do: send(s.owner, {:queue_fields, epoch, enriched})

          expires =
            case s.queue do
              {^items, _, expires} when now < expires -> expires
              _ -> now + 300
            end

          %{s | queue: {items, enriched["queue"], expires}}

        _ ->
          NowPlaying.handle_status(s.did, s.id, data)
          s
      end

    {:noreply, s}
  rescue
    error ->
      Logger.warning("Playback enrichment failed: #{inspect(error.__struct__)}")
      {:noreply, s}
  end

  def handle_info({:DOWN, _, :process, _, _}, s), do: {:stop, :normal, s}

  # A Redis call that timed out under load still delivers its `{ref, reply}`
  # later. Crashing on it took every later write for the device with it.
  def handle_info(_stray, s), do: {:noreply, s}
end
