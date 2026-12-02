defmodule RemoteWs.Ws.Latest do
  @moduledoc """
  One pending value and one mailbox notification per key. The receiver owns
  the table. Taking the value atomically opens the slot for the next sender.
  """
  def new, do: :ets.new(:pending_frames, [:set, :public])

  def put(pid, table, key, value) do
    if :ets.update_element(table, key, {2, value}) do
      :ok
    else
      if :ets.insert_new(table, {key, value}) do
        send(pid, {:latest, table, key})
      else
        put(pid, table, key, value)
      end
    end
  rescue
    # A controller can disconnect between registry lookup and delivery.
    ArgumentError -> :ok
  end

  def take(table, key) do
    [{^key, value}] = :ets.take(table, key)
    value
  end
end
