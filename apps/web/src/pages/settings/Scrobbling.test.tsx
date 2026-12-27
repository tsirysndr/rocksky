import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { getDefaultStore } from "jotai";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { profileAtom } from "../../atoms/profile";
import PrivatePlaylists from "../profile/playlists/PrivatePlaylists";
import Scrobbling from "./Scrobbling";

vi.mock("../../layouts/Main", () => ({ default: "main" }));
vi.mock("../../hooks/useSearch", () => ({ useCatalogSearch: vi.fn() }));

const store = getDefaultStore();
afterEach(() => store.set(profileAtom, null));

it("keeps the account-wide history switch and queries out of playlists", () => {
  const did = "did:plc:alice";
  store.set(profileAtom, {
    did,
    handle: "alice.example",
    displayName: "Alice",
    avatar: "",
    spotifyConnected: false,
  });
  const client = new QueryClient();
  const render = (view: React.ReactNode) =>
    renderToStaticMarkup(
      <QueryClientProvider client={client}>{view}</QueryClientProvider>,
    );

  const playlists = render(<PrivatePlaylists did={did} term="" />);
  expect(playlists).not.toContain('role="switch"');
  expect(
    client
      .getQueryCache()
      .getAll()
      .map((query) => query.queryKey),
  ).toEqual([["personal-space", did, "playlists"]]);
  client.clear();

  client.setQueryData(["private-history", did], { enabled: true });
  const settings = render(<Scrobbling />);
  expect(settings).toContain('aria-label="Private scrobbling"');
  expect(settings).toContain('aria-checked="true"');
  expect(settings).toContain("Private listening history");
  expect(
    client.getQueryState(["personal-space", did, "playlists"]),
  ).toBeUndefined();
  client.clear();
});
