import { API_URL } from "../consts";

export type Song = { uri: string; title: string; artist: string };
export type Playlist = { name: string; description: string; songs: Song[] };
export type Listen = {
  title: string;
  artist: string;
  album: string;
  playedAt: string;
};
export type Page<T> = { items: { rkey: string; value: T }[]; cursor?: string };

export async function privateRequest<T>(
  did: string,
  path: string,
  method = "GET",
  input?: unknown,
): Promise<T> {
  const token = localStorage.getItem("token");
  if (!token) throw new Error("Sign in to access your personal Spaces.");
  const response = await fetch(API_URL + "/personal-spaces/" + path, {
    method,
    cache: "no-store",
    redirect: "error",
    headers: {
      "x-rocksky-account": did,
      authorization: "Bearer " + token,
      ...(input ? { "content-type": "application/json" } : {}),
    },
    body: input ? JSON.stringify(input) : undefined,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result)
    throw new Error(result?.error || "Personal Spaces are unavailable.");
  return result;
}
