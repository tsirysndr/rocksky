defmodule RemoteWs.Ws.Handler do
  @moduledoc """
  Dispatches a decoded inbound message to the register / command / message logic
  — a port of the `onMessage` body in apps/api/src/websocket/handler.ts.

  Pure with respect to the socket: it returns `{frames, new_state}` where `frames`
  is a list of JSON strings to push back to THIS connection, and performs
  broadcasts to other connections via RemoteWs.Devices. `conn_state` is the
  per-connection `%{device_id, did}`.

  Auth failures and unknown messages are swallowed (return `{[], state}`),
  mirroring the Node handler's try/catch which logs and drops.

  `handle/2` is the telemetry boundary: it wraps `dispatch/2` in one root span
  named after what the frame does, and one `rocksky.work.*` sample under the same
  name. See `RemoteWs.Telemetry`.
  """

  require OpenTelemetry.Tracer

  alias RemoteWs.{Auth, Devices, NowPlaying, Telemetry}

  alias RemoteWs.Ws.{Latest, PlaybackWorker}

  @type state :: %{device_id: String.t() | nil, did: String.t() | nil}

  @spec handle(map(), state()) :: {[String.t()], state()}
  def handle(msg, state) do
    Telemetry.work(span_name(msg), span_attributes(msg, state), fn ->
      {frames, new_state} = dispatch(msg, state)
      # `register` is where the connection learns its did and device id, so its
      # span can only be labelled with them once the work is done.
      OpenTelemetry.Tracer.set_attributes(identity(new_state))
      {frames, new_state}
    end)
  end

  defp dispatch(%{"type" => "register"} = msg, state), do: register(msg, state)
  defp dispatch(%{"type" => "command"} = msg, state), do: command(msg, state)
  defp dispatch(%{"type" => "set_primary"} = msg, state), do: set_primary(msg, state)
  defp dispatch(%{"type" => "message"} = msg, state), do: device_message(msg, state)
  defp dispatch(_msg, state), do: {[], state}

  # ---- telemetry labelling ----

  defp span_name(%{"type" => "message"} = msg), do: "ws.message." <> data_type(msg)

  defp span_name(%{"type" => type}) when type in ~w(register command set_primary),
    do: "ws." <> type

  defp span_name(_msg), do: "ws.unknown"

  # The branches device_message/2 dispatches on. Anything else is handled as a
  # status push, so it is labelled as one rather than becoming a time series of
  # its own for whatever a client made up.
  defp data_type(%{"data" => %{"type" => "track"}}), do: "track"
  defp data_type(%{"data" => %{"type" => "queue"}}), do: "queue"
  defp data_type(_msg), do: "status"

  defp span_attributes(%{"type" => "command", "action" => action}, state) when is_binary(action),
    do: Map.put(identity(state), :"rocksky.ws.action", action)

  defp span_attributes(_msg, state), do: identity(state)

  defp identity(state) do
    %{}
    |> put_present(:"rocksky.did", state[:did])
    |> put_present(:"rocksky.device_id", state[:device_id])
  end

  defp put_present(attributes, _key, nil), do: attributes
  defp put_present(attributes, key, value), do: Map.put(attributes, key, value)

  @doc """
  Called when a connection closes (from RemoteWs.Ws.Connection.terminate/2):
  announce the departure to the user's other devices and, if this was the primary
  device, end the profile now-playing.
  """
  def on_disconnect(%{did: did, device_id: device_id} = state)
      when is_binary(did) and is_binary(device_id) do
    Telemetry.work("ws.disconnect", identity(state), fn ->
      Devices.broadcast_except(
        did,
        device_id,
        Jason.encode!(%{type: "device_unregistered", device_id: device_id})
      )

      if worker = live_worker(state[:worker]),
        do: GenServer.call(elem(worker, 0), :finish, :infinity)

      NowPlaying.on_disconnect(did, device_id)
      :ok
    end)
  end

  def on_disconnect(_state), do: :ok

  # ---- register (handler.ts lines 320-354) ----

  defp register(%{"clientName" => client_name, "token" => token}, %{device_id: nil} = state)
       when is_binary(client_name) do
    case Auth.verify_token(token) do
      {:ok, %{did: did}} when is_binary(did) ->
        device_id = Ecto.UUID.generate()
        inbox = Latest.new()
        Devices.register(did, device_id, client_name, inbox)

        # Announce to the user's OTHER devices.
        Devices.broadcast_except(
          did,
          device_id,
          Jason.encode!(%{
            type: "device_registered",
            deviceId: device_id,
            clientName: client_name
          })
        )

        reply = Jason.encode!(%{status: "registered", deviceId: device_id})
        # Hand the new client a snapshot of the players currently streaming, so it
        # can populate its device list immediately (without waiting for the next
        # push). Only devices that have actually sent a track appear — controllers
        # (web/mobile) that never send a track are excluded.
        snapshot = Jason.encode!(devices_snapshot(did))

        session =
          Map.merge(state, %{
            device_id: device_id,
            did: did,
            name: client_name,
            inbox: inbox,
            token_hash: :crypto.hash(:sha256, token),
            verified_at: System.monotonic_time(:second),
            epoch: 0,
            track_epoch: 0,
            queue_epoch: 0,
            track: nil,
            fields: %{},
            status: nil,
            worker: nil,
            # Raw items of the queue being enriched, the last enrichment as
            # {raw_items, rows}, and the queue frame last broadcast.
            queue_raw: nil,
            queue_rows: nil,
            queue_sent: nil
          })

        {[reply, snapshot], session}

      _ ->
        {[], state}
    end
  end

  defp register(_msg, state), do: {[], state}

  defp devices_snapshot(did) do
    devices =
      for %{device_id: id, name: name} = meta <- Devices.metas(did),
          np = current_track(meta, did, id),
          not is_nil(np) do
        %{device_id: id, name: name, now_playing: np, queue: NowPlaying.device_queue(did, id)}
      end

    %{type: "devices", primary_device: NowPlaying.primary_device(did), devices: devices}
  end

  # ---- set_primary: the UI selected a device as the profile/scrobble source ----

  defp set_primary(%{"device_id" => device_id, "token" => token}, state)
       when is_binary(device_id) do
    case Auth.verify_token(token) do
      {:ok, %{did: did}} when is_binary(did) ->
        NowPlaying.set_primary(did, device_id, Devices.name_of(did, device_id))
        {[], state}

      _ ->
        {[], state}
    end
  end

  defp set_primary(_msg, state), do: {[], state}

  # ---- command (handler.ts lines 286-317) ----

  defp command(%{"action" => action, "token" => token} = msg, state) do
    case Auth.verify_token(token) do
      {:ok, %{did: did}} when is_binary(did) ->
        out = Jason.encode!(command_out(msg["type"], action, msg["args"]))
        # A stale/disconnected target must never turn a one-device command
        # into a broadcast. Only the legacy, explicitly untargeted form fans out.
        case Map.fetch(msg, "target") do
          :error ->
            Devices.broadcast(did, out)

          {:ok, target} when is_binary(target) and byte_size(target) > 0 ->
            Devices.send_to(did, target, out)

          {:ok, _invalid_target} ->
            :ok
        end

        {[], state}

      _ ->
        {[], state}
    end
  end

  defp command(_msg, state), do: {[], state}

  # `args` is omitted when nil, matching JSON.stringify dropping `undefined`.
  defp command_out(type, action, nil), do: %{type: type, action: action}
  defp command_out(type, action, args), do: %{type: type, action: action, args: args}

  # ---- device message: track / status (handler.ts lines 64-283) ----

  defp device_message(%{"data" => data, "token" => token}, %{device_id: id} = state)
       when is_map(data) and is_binary(token) and is_binary(id) do
    now = System.monotonic_time(:second)
    hash = :crypto.hash(:sha256, token)

    cond do
      hash == state.token_hash and now - state.verified_at < 5 ->
        publish(data, state)

      true ->
        case Auth.verify_token(token) do
          {:ok, %{did: did}} when did == state.did ->
            publish(data, %{state | verified_at: now, token_hash: hash})

          _ ->
            {[], state}
        end
    end
  end

  defp device_message(_msg, state), do: {[], state}

  # The session keeps the worker's pid; after a crash, frames posted to it would
  # vanish silently (the device list still looked alive, the profile went blank).
  defp live_worker({pid, _} = worker), do: if(Process.alive?(pid), do: worker, else: nil)
  defp live_worker(nil), do: nil

  # Dotted actions are signalling (DJ WebRTC offers, presence beacons) that ride
  # the command_error channel. Mobile builds before 2026-12-26 show every
  # command_error as a "playback rejected" dialog, and no mobile client takes
  # part in that signalling, so they never see those frames.
  @signal_blind_clients ~w(rocksky-mobile)

  defp publish(%{"type" => "command_error", "action" => action} = data, s)
       when is_binary(action) do
    frame = encode(data, s)

    if String.contains?(action, ".") do
      Devices.broadcast_unless_named(s.did, @signal_blind_clients, frame)
    else
      Devices.broadcast(s.did, frame)
    end

    {[], s}
  end

  defp publish(%{"type" => "command_error"} = data, s) do
    Devices.broadcast(s.did, encode(data, s))
    {[], s}
  end

  defp publish(data, s) do
    type = data["type"] || "status"
    worker = live_worker(s.worker) || PlaybackWorker.start(self(), s.did, s.device_id, s.name)
    {pid, table} = worker
    s = %{s | worker: worker}

    s =
      case type do
        "track" ->
          # Transport state is not part of the identity: a pause/resume must
          # keep the enrichment (liked, art, uris) attached to live frames.
          identity = Map.take(data, ~w(title artist album))

          if s.track == nil or identity != Map.take(s.track, ~w(title artist album)) do
            %{s | epoch: s.epoch + 1, track_epoch: s.epoch + 1, fields: %{}, track: data}
          else
            %{s | track: data}
          end

        "queue" ->
          %{s | epoch: s.epoch + 1, queue_epoch: s.epoch + 1, queue_raw: data["queue"]}

        _ when s.status != data ->
          %{s | epoch: s.epoch + 1, status: data}

        _ ->
          s
      end

    live =
      case type do
        "track" ->
          Map.merge(data, s.fields)

        # Players re-send the whole queue whenever only the index moves. With
        # the items unchanged, the enriched rows are still right: send them now
        # instead of sending the raw queue and then the same queue again.
        "queue" ->
          items = data["queue"]

          case s.queue_rows do
            {^items, rows} -> Map.put(data, "queue", rows)
            _ -> data
          end

        _ ->
          data
      end

    s = if type == "queue", do: %{s | queue_sent: live}, else: s

    s =
      if type == "status" and not is_nil(s.track) and data["status"] in [0, 1, 2] do
        track = Map.put(s.track, "is_playing", data["status"] == 1)
        :ets.insert(s.inbox, {:current_track, Map.merge(track, s.fields)})
        %{s | track: track}
      else
        s
      end

    broadcast_live(live, type, s)
    Latest.put(pid, table, {s.epoch, type}, data)
    {[], s}
  end

  defp encode(data, s), do: Jason.encode!(broadcast_envelope(data, s.device_id, s.name))

  # One delivery slot per device and frame type: a receiver that has fallen
  # behind gets the newest frame of each kind, never a backlog of stale ones.
  # Queue frames are hundreds of KB, so slots keyed by epoch let slow
  # controllers fall minutes behind on both the queue and the track.
  defp broadcast_live(data, type, s) do
    Devices.broadcast_latest(s.did, {s.device_id, type}, encode(data, s))
    if type == "track", do: :ets.insert(s.inbox, {:current_track, data})
  end

  def enriched({:track_fields, epoch, fields}, s) when epoch >= s.track_epoch do
    if fields != s.fields do
      broadcast_live(Map.merge(s.track, fields), "track", s)
    end

    %{s | fields: fields}
  end

  def enriched({:queue_fields, epoch, data}, %{queue_epoch: epoch} = s) do
    if data != s.queue_sent, do: broadcast_live(data, "queue", s)
    %{s | queue_rows: {s.queue_raw, data["queue"]}, queue_sent: data}
  end

  def enriched(_, s), do: s

  defp current_track(%{inbox: inbox}, did, id) when not is_nil(inbox) do
    case :ets.lookup(inbox, :current_track) do
      [{_, track}] -> track
      [] -> NowPlaying.device_np(did, id)
    end
  rescue
    ArgumentError -> nil
  end

  defp current_track(_, did, id), do: NowPlaying.device_np(did, id)

  # device_name omitted when nil (JSON.stringify drops undefined).
  defp broadcast_envelope(data, device_id, nil),
    do: %{type: "message", data: data, device_id: device_id}

  defp broadcast_envelope(data, device_id, device_name),
    do: %{type: "message", data: data, device_id: device_id, device_name: device_name}
end
