import axios from "axios";
import { API_URL } from "../consts";
import type { RsvpStatus } from "../types/event";
import { storage } from "../storage";
import { client } from ".";
import type { ArtistEvent } from "../types/event";

export async function getArtistEvents(
  uri: string,
  limit: number,
  offset: number,
  signal: AbortSignal,
): Promise<ArtistEvent[]> {
  return listEvents({ artist: uri, limit, offset, includePast: false }, signal);
}

export async function putEventRsvp(uri: string, status: RsvpStatus) {
  const token = storage.getToken();
  if (!token) throw new Error("Sign in to RSVP.");
  const { data } = await axios.post<{ uri: string; status: RsvpStatus }>(
    `${API_URL}/xrpc/app.rocksky.event.putRsvp`,
    { uri, status },
    { headers: { Authorization: `Bearer ${token}` } },
  );
  return data;
}

export function rsvpRequiresSignIn(error: unknown) {
  return (
    axios.isAxiosError(error) &&
    (error.response?.status === 401 ||
      error.response?.status === 403 ||
      error.response?.data?.error === "AuthenticationRequired")
  );
}

function eventHeaders() {
  const token = storage.getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function listEvents(
  params: Record<string, unknown>,
  signal: AbortSignal,
) {
  const { data } = await client.get<{ events: ArtistEvent[] }>(
    "/xrpc/app.rocksky.event.getEvents",
    { params, headers: eventHeaders(), signal },
  );
  return data.events;
}

export async function getEvent(uri: string, signal: AbortSignal) {
  const { data } = await client.get<ArtistEvent>(
    "/xrpc/app.rocksky.event.getEvent",
    { params: { uri }, headers: eventHeaders(), signal },
  );
  return data;
}

export async function createEvent(body: string) {
  const token = storage.getToken();
  if (!token) throw Error("Sign in to publish events.");
  const { data } = await client.post<{ uri: string }>(
    "/xrpc/app.rocksky.event.createEvent",
    body,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
    },
  );
  return data.uri;
}

export async function deleteEvent(uri: string) {
  const token = storage.getToken();
  if (!token) throw Error("Sign in as the event organizer.");
  const { data } = await client.post<{ uri: string }>(
    "/xrpc/app.rocksky.event.deleteEvent",
    { uri },
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (data?.uri !== uri) throw Error("Could not confirm event removal.");
}
