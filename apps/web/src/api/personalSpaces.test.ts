import { afterEach, expect, it, vi } from "vitest";
import { privateRequest } from "./personalSpaces";

vi.mock("../consts", () => ({ API_URL: "https://api.example" }));
afterEach(() => vi.unstubAllGlobals());

it("binds a draft to the displayed account and never calls the public playlist endpoint", async () => {
  vi.stubGlobal("localStorage", { getItem: () => "current-token" });
  const send = vi
    .fn()
    .mockResolvedValue(
      Response.json({ error: "Account changed." }, { status: 409 }),
    );
  vi.stubGlobal("fetch", send);
  const draft = { name: "My songs", songs: [] };
  await expect(
    privateRequest("did:plc:alice", "playlists", "POST", draft),
  ).rejects.toThrow("Account changed.");
  expect(send).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledWith(
    "https://api.example/personal-spaces/playlists",
    {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      headers: {
        "x-rocksky-account": "did:plc:alice",
        authorization: "Bearer current-token",
        "content-type": "application/json",
      },
      body: JSON.stringify(draft),
    },
  );
});

it("does not attempt anonymous access to history", async () => {
  vi.stubGlobal("localStorage", { getItem: () => null });
  const send = vi.fn();
  vi.stubGlobal("fetch", send);
  await expect(privateRequest("did:plc:alice", "history")).rejects.toThrow(
    "Sign in",
  );
  expect(send).not.toHaveBeenCalled();
});
