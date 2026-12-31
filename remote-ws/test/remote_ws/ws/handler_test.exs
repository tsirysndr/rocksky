defmodule RemoteWs.Ws.HandlerTest do
  use RemoteWs.Test.Case
  alias RemoteWs.Ws.Handler

  defp new_did, do: "did:plc:#{System.unique_integer([:positive])}"
  defp state, do: %{device_id: nil, did: nil}

  defp register_player(token) do
    {_, session} =
      Handler.handle(
        %{"type" => "register", "clientName" => "Rocksky CLI", "token" => token},
        state()
      )

    session
  end

  test "register replies 'registered' and announces to other devices" do
    did = new_did()
    token = Token.sign(%{"did" => did})
    other = FakeDevice.start(did, "other", "Other", self())

    {frames, new_state} =
      Handler.handle(
        %{"type" => "register", "clientName" => "Rocksky CLI", "token" => token},
        state()
      )

    # Reply, then a device snapshot for the newly-connected client.
    assert [reply, snapshot] = frames
    decoded = Jason.decode!(reply)
    assert decoded["status"] == "registered"
    assert is_binary(decoded["deviceId"])
    assert new_state.did == did
    assert new_state.device_id == decoded["deviceId"]

    snap = Jason.decode!(snapshot)
    assert snap["type"] == "devices"
    # No player has streamed yet, so the list is empty (controllers are excluded).
    assert snap["devices"] == []

    assert_receive {:pushed, ^other, frame}
    ann = Jason.decode!(frame)
    assert ann["type"] == "device_registered"
    assert ann["clientName"] == "Rocksky CLI"
  end

  test "target URL rejection reaches controllers without changing playback status" do
    did = new_did()
    token = Token.sign(%{"did" => did})
    st = register_player(token)
    controller = FakeDevice.start(did, "controller", "Controller", self())
    RedisMemory.put("primary_device:#{did}", "target")
    RedisMemory.put("nowplaying:#{did}:status", "1")
    data = %{"type" => "command_error", "action" => "enqueue", "message" => "Host/IP unreachable"}
    Handler.handle(%{"type" => "message", "token" => token, "data" => data}, st)
    assert_receive {:pushed, ^controller, frame}
    assert Jason.decode!(frame)["device_id"] == st.device_id
    assert Jason.decode!(frame)["data"] == data
    assert RedisMemory.get("nowplaying:#{did}:status") == "1"
  end

  test "dotted-action signalling skips mobile clients but still reaches the others" do
    did = new_did()
    token = Token.sign(%{"did" => did})
    st = register_player(token)
    web = FakeDevice.start(did, "web", "rocksky-web", self())
    mobile = FakeDevice.start(did, "mobile", "rocksky-mobile", self())

    signal = %{
      "type" => "command_error",
      "action" => "dj.signal",
      "message" => "",
      "payload" => %{"kind" => "present"}
    }

    Handler.handle(%{"type" => "message", "token" => token, "data" => signal}, st)
    assert_receive {:pushed, ^web, frame}
    assert Jason.decode!(frame)["data"] == signal
    refute_receive {:pushed, ^mobile, _}, 100

    error = %{
      "type" => "command_error",
      "action" => "enqueue",
      "message" => "Host/IP unreachable"
    }

    Handler.handle(%{"type" => "message", "token" => token, "data" => error}, st)
    assert_receive {:pushed, ^web, _}
    assert_receive {:pushed, ^mobile, frame}
    assert Jason.decode!(frame)["data"] == error
  end

  test "command with target routes to one device; no target broadcasts to all" do
    did = new_did()
    token = Token.sign(%{"did" => did})
    a = FakeDevice.start(did, "a", "A", self())
    b = FakeDevice.start(did, "b", "B", self())
    st = %{device_id: "sender", did: did}

    Handler.handle(
      %{"type" => "command", "action" => "pause", "target" => "a", "token" => token},
      st
    )

    assert_receive {:pushed, ^a, frame}
    assert Jason.decode!(frame) == %{"type" => "command", "action" => "pause"}
    refute_receive {:pushed, ^b, _}, 100

    Handler.handle(%{"type" => "command", "action" => "next", "token" => token}, st)
    assert_receive {:pushed, ^a, f1}
    assert_receive {:pushed, ^b, f2}
    assert Jason.decode!(f1)["action"] == "next"
    assert Jason.decode!(f2)["action"] == "next"
  end

  test "missing, malformed and other-user targets never fall back to broadcast" do
    did = new_did()
    token = Token.sign(%{"did" => did})
    a = FakeDevice.start(did, "a", "A", self())
    b = FakeDevice.start(did, "b", "B", self())
    foreign = FakeDevice.start(new_did(), "foreign", "Foreign", self())

    for target <- ["disconnected", "foreign", "", " ", nil, 123, %{}],
        action <- ["play", "pause", "next", "previous", "seek"] do
      Handler.handle(
        %{"type" => "command", "action" => action, "target" => target, "token" => token},
        state()
      )
    end

    refute_receive {:pushed, ^a, _}, 100
    refute_receive {:pushed, ^b, _}, 100
    refute_receive {:pushed, ^foreign, _}, 100
  end

  test "seek command carries its position in args" do
    did = new_did()
    token = Token.sign(%{"did" => did})
    a = FakeDevice.start(did, "a", "A", self())
    st = %{device_id: "sender", did: did}

    Handler.handle(
      %{
        "type" => "command",
        "action" => "seek",
        "args" => %{"position" => 12_345},
        "token" => token
      },
      st
    )

    assert_receive {:pushed, ^a, frame}

    assert Jason.decode!(frame) == %{
             "type" => "command",
             "action" => "seek",
             "args" => %{"position" => 12_345}
           }
  end

  test "device track message broadcasts enriched data with device_name" do
    did = new_did()
    token = Token.sign(%{"did" => did})
    sha = sha_of("t", "a", "al")

    StoreStub.put_track(sha, %{
      album_art: "art",
      uri: "s",
      album_uri: "al",
      artist_uri: "ar",
      duration: 1000
    })

    st = register_player(token)
    cli = FakeDevice.start(did, "listener", "Controller", self())
    # Pre-mark cli primary so this test only observes the message broadcast (not
    # the primary_changed that auto-adoption would also push).
    RedisMemory.put("primary_device:#{did}", st.device_id)

    data = %{
      "type" => "track",
      "title" => "t",
      "artist" => "a",
      "album" => "al",
      "is_playing" => true
    }

    {[], st} =
      Handler.handle(
        %{"type" => "message", "data" => data, "device_id" => "cli", "token" => token},
        st
      )

    assert_receive {:pushed, ^cli, frame}
    env = Jason.decode!(frame)
    assert env["type"] == "message"
    assert env["device_id"] == st.device_id
    assert env["device_name"] == "Rocksky CLI"
    assert env["data"]["title"] == "t"
    assert_receive {:track_fields, _, _} = fields
    Handler.enriched(fields, st)
    assert_receive {:pushed, ^cli, enriched}
    env = Jason.decode!(enriched)
    assert env["data"]["album_art"] == "art"
    assert env["data"]["is_playing"] == true
    assert env["data"]["liked"] == false
  end

  test "a stray reply does not kill the worker, and a dead worker is replaced" do
    did = new_did()
    token = Token.sign(%{"did" => did})
    st = register_player(token)

    data = %{
      "type" => "track",
      "title" => "t",
      "artist" => "a",
      "album" => "al",
      "is_playing" => true
    }

    msg = %{"type" => "message", "data" => data, "device_id" => "cli", "token" => token}
    {[], st} = Handler.handle(msg, st)
    {pid, _} = st.worker

    # A Redis call that timed out delivers its reply after the fact.
    send(pid, {make_ref(), {:ok, ["late reply"]}})
    :sys.get_state(pid)
    assert Process.alive?(pid)

    # The worker is linked to the socket; its crash must not take this test down.
    Process.flag(:trap_exit, true)
    Process.exit(pid, :kill)
    assert_receive {:EXIT, ^pid, :killed}

    {[], st} = Handler.handle(msg, st)
    {replacement, _} = st.worker
    assert replacement != pid
    assert Process.alive?(replacement)
  end

  test "a track message is tagged with the CONNECTION's device_id, not the payload's" do
    did = new_did()
    token = Token.sign(%{"did" => did})
    st = register_player(token)
    cli = FakeDevice.start(did, "listener", "Controller", self())
    RedisMemory.put("primary_device:#{did}", st.device_id)

    # The payload lies about its device_id — the server must ignore it and use the
    # connection's registered id, so commands from the miniplayer route correctly.
    data = %{"type" => "track", "title" => "t", "artist" => "a", "album" => "al"}

    Handler.handle(
      %{"type" => "message", "data" => data, "device_id" => "spoofed", "token" => token},
      st
    )

    assert_receive {:pushed, ^cli, frame}
    assert Jason.decode!(frame)["device_id"] == st.device_id
  end

  test "a queue message is cached per-device and broadcast, without touching the profile" do
    did = new_did()
    token = Token.sign(%{"did" => did})
    st = register_player(token)
    cli = FakeDevice.start(did, "listener", "Controller", self())

    # Item "a" is in the DB (gets canonical album art); item "z" is not.
    sha_a = sha_of("a", "x", "al")

    StoreStub.put_track(sha_a, %{
      album_art: "https://cdn/a.jpg",
      uri: "s",
      album_uri: "au",
      artist_uri: "ar",
      duration: 1000
    })

    data = %{
      "type" => "queue",
      "index" => 1,
      "queue" => [
        %{"title" => "a", "artist" => "x", "album" => "al", "album_art" => nil},
        %{"title" => "z", "artist" => "y", "album" => "bl"}
      ]
    }

    {[], st} =
      Handler.handle(
        %{"type" => "message", "data" => data, "token" => token},
        st
      )

    assert_receive {:pushed, ^cli, frame}
    env = Jason.decode!(frame)
    assert env["type"] == "message"
    assert env["device_id"] == st.device_id
    assert env["data"]["type"] == "queue"
    assert env["data"]["index"] == 1
    assert_receive {:queue_fields, _, _} = fields
    Handler.enriched(fields, st)
    assert_receive {:pushed, ^cli, frame}
    env = Jason.decode!(frame)
    # Album art enriched from the DB for the known track.
    assert Enum.at(env["data"]["queue"], 0)["album_art"] == "https://cdn/a.jpg"
    # Cached for the snapshot; profile now-playing untouched.
    assert RemoteWs.NowPlaying.device_queue(did, st.device_id)["index"] == 1
    refute RedisMemory.exists("nowplaying:#{did}")
  end

  test "an index-only queue change is sent once, already enriched" do
    did = new_did()
    token = Token.sign(%{"did" => did})
    sha_a = sha_of("a", "x", "al")
    StoreStub.put_track(sha_a, %{album_art: "https://cdn/a.jpg", uri: "s", album_uri: "au"})
    st = register_player(token)
    cli = FakeDevice.start(did, "listener", "Controller", self())
    items = [%{"title" => "a", "artist" => "x", "album" => "al"}]

    send_queue = fn st, index ->
      msg = %{"type" => "queue", "index" => index, "queue" => items}
      {[], st} = Handler.handle(%{"type" => "message", "data" => msg, "token" => token}, st)
      st
    end

    st = send_queue.(st, 0)
    assert_receive {:pushed, ^cli, _raw}
    assert_receive {:queue_fields, _, _} = fields
    st = Handler.enriched(fields, st)
    assert_receive {:pushed, ^cli, _enriched}

    st = send_queue.(st, 1)
    assert_receive {:pushed, ^cli, frame}
    data = Jason.decode!(frame)["data"]
    assert data["index"] == 1
    assert hd(data["queue"])["album_art"] == "https://cdn/a.jpg"
    assert_receive {:queue_fields, _, _} = fields
    Handler.enriched(fields, st)
    refute_receive {:pushed, ^cli, _}, 50
    Handler.on_disconnect(st)
  end

  test "legacy progress coalesces while the receiver is busy and stale enrichment is ignored" do
    token = Token.sign(%{"did" => new_did()})
    st = register_player(token)

    send_track = fn st, title, pos ->
      {[], st} =
        Handler.handle(
          %{
            "type" => "message",
            "token" => token,
            "data" => %{"type" => "track", "title" => title, "elapsed" => pos}
          },
          st
        )

      st
    end

    st = Enum.reduce(1..100, st, fn pos, st -> send_track.(st, "First", pos) end)
    assert_receive {:latest, table, key}
    assert Jason.decode!(RemoteWs.Ws.Latest.take(table, key))["data"]["elapsed"] == 100
    refute_receive {:latest, _, _}, 0
    first = st.epoch
    st = send_track.(st, "Next", 0)
    assert Handler.enriched({:track_fields, first, %{"album_art" => "old"}}, st) == st
    Handler.on_disconnect(st)
  end

  test "an invalid token is ignored (no reply, no broadcast)" do
    did = new_did()
    _dev = FakeDevice.start(did, "a", "A", self())

    {frames, _st} =
      Handler.handle(%{"type" => "register", "clientName" => "x", "token" => "garbage"}, state())

    assert frames == []
    refute_receive {:pushed, _, _}, 100
  end

  test "set_primary broadcasts primary_changed to all the user's devices" do
    did = new_did()
    token = Token.sign(%{"did" => did})
    a = FakeDevice.start(did, "a", "A", self())
    b = FakeDevice.start(did, "b", "B", self())

    Handler.handle(
      %{"type" => "set_primary", "device_id" => "b", "token" => token},
      %{device_id: "a", did: did}
    )

    assert_receive {:pushed, ^a, frame}
    assert Jason.decode!(frame) == %{"type" => "primary_changed", "device_id" => "b"}
    assert_receive {:pushed, ^b, _}
  end

  test "on_disconnect announces device_unregistered to the other devices" do
    did = new_did()
    a = FakeDevice.start(did, "a", "A", self())

    Handler.on_disconnect(%{did: did, device_id: "gone"})

    assert_receive {:pushed, ^a, frame}
    assert Jason.decode!(frame) == %{"type" => "device_unregistered", "device_id" => "gone"}
  end
end
