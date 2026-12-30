defmodule RemoteWs.Ws.Connection do
  @moduledoc """
  The per-connection WebSocket process (WebSock behaviour, served by Bandit).
  Mirrors one client socket in the Node handler:

    * raw `"ping"` → `"pong"` (handler.ts lines 55-57)
    * every other text frame is decoded as JSON and dispatched to
      RemoteWs.Ws.Handler
    * `{:push, frame}` messages from other connection processes (broadcasts /
      targeted commands) are forwarded to this socket

  Device registry entries are owned by this process, so a disconnect cleans them
  up automatically — no explicit onClose needed.
  """
  @behaviour WebSock

  alias RemoteWs.Ws.Handler

  # Browsers throttle timers in background tabs, so the SDK's 10 s "ping" can
  # arrive once a minute and race the idle timeout. A server ping keeps the
  # socket alive on its own: pongs come from the browser's network stack, not
  # from JavaScript.
  @ping_every 30_000

  @impl true
  def init(_opts) do
    schedule_ping()
    {:ok, %{device_id: nil, did: nil}}
  end

  @impl true
  def handle_in({"ping", [opcode: :text]}, state) do
    {:push, {:text, "pong"}, state}
  end

  def handle_in({text, [opcode: :text]}, state) do
    case Jason.decode(text) do
      {:ok, msg} when is_map(msg) ->
        {frames, new_state} = Handler.handle(msg, state)
        push(frames, new_state)

      _ ->
        {:ok, state}
    end
  end

  # Ignore binary frames.
  def handle_in({_data, _opts}, state), do: {:ok, state}

  @impl true
  def handle_info(:ping, state) do
    schedule_ping()
    {:push, {:ping, ""}, state}
  end

  def handle_info({:push, frame}, state) do
    {:push, {:text, frame}, state}
  end

  def handle_info({:latest, table, key}, state) do
    {:push, {:text, RemoteWs.Ws.Latest.take(table, key)}, state}
  end

  def handle_info({kind, _, _} = result, state) when kind in [:track_fields, :queue_fields] do
    {:ok, Handler.enriched(result, state)}
  end

  def handle_info(_other, state), do: {:ok, state}

  @impl true
  def terminate(_reason, state) do
    # Announce departure to the user's other devices and, if this was the
    # primary, end the profile now-playing. The Registry entry is auto-removed
    # when the process dies.
    Handler.on_disconnect(state)
    :ok
  end

  defp schedule_ping, do: Process.send_after(self(), :ping, @ping_every)

  defp push([], state), do: {:ok, state}
  defp push(frames, state), do: {:push, Enum.map(frames, &{:text, &1}), state}
end
