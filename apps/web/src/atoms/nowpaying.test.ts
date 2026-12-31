import { createStore } from "jotai";
import { expect, test } from "vitest";
import { activeDeviceIdAtom, devicesAtom } from "./devices";
import { nowPlayingAtom, playingLibraryTrackIdAtom } from "./nowpaying";
import { playerAtom } from "./player";
import { queueAtom, queueIndexAtom } from "./queue";

const current = {
  title: "Track",
  artist: "Artist",
  duration: 1000,
  progress: 0,
  sha256: "",
  songUri: "",
  artistUri: "",
  albumUri: "",
  isPlaying: true,
  liked: false,
};
const track = {
  ...current,
  album: "",
  albumArtist: "",
  albumArt: null,
  uploadId: "upload",
};

test("only a playing library entry supplies a similar tracks seed", () => {
  const store = createStore();
  const seed = () => store.get(playingLibraryTrackIdAtom);
  store.set(queueAtom, [track, { ...track, libraryTrackId: "song" }]);
  store.set(playerAtom, "rockbox");
  expect(seed()).toBeNull();
  store.set(nowPlayingAtom, current);
  expect(seed()).toBeNull();
  store.set(queueIndexAtom, 1);
  expect(seed()).toBe("song");
  store.set(nowPlayingAtom, { ...current, isPlaying: false });
  expect(seed()).toBeNull();
  store.set(nowPlayingAtom, current);
  store.set(playerAtom, "cast");
  expect(seed()).toBe("song");
  store.set(playerAtom, "spotify");
  expect(seed()).toBeNull();
  store.set(playerAtom, "dj");
  expect(seed()).toBeNull();
  store.set(nowPlayingAtom, { ...current, libraryTrackId: "lead" });
  expect(seed()).toBe("lead");
  store.set(playerAtom, "device");
  expect(seed()).toBeNull();
  store.set(activeDeviceIdAtom, "remote");
  store.set(devicesAtom, {
    remote: {
      name: "Remote",
      deviceId: "remote",
      nowPlaying: current,
      queueIndex: 0,
      queue: [{ ...track, libraryTrackId: "remote-song" }],
    },
  });
  expect(seed()).toBe("remote-song");
});
