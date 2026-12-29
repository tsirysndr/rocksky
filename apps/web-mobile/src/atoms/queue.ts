import { atom } from "jotai";

export interface QueueTrack {
  uploadId: string;
  title: string;
  artist: string;
  albumArtist: string;
  album: string;
  albumArt: string | null;
  duration: number;
  sha256: string;
  songUri: string;
  streamUrl?: string;
  /** Musical key and tempo when the library knows them, for the DJ console. */
  key?: string | null;
  bpm?: number | null;
}

export const queueAtom = atom<QueueTrack[]>([]);
export const queueIndexAtom = atom<number>(0);
