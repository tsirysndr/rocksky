import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import {
  createPlaylistModalOpenAtom,
  editingPlaylistAtom,
} from "../../atoms/createPlaylist";
import CreatePlaylistModal from "./CreatePlaylistModal";

it.each(["New", "Edit"])(
  "offers optional privacy in the %s playlist form",
  (mode) => {
    const store = createStore();
    store.set(createPlaylistModalOpenAtom, true);
    if (mode === "Edit") {
      store.set(editingPlaylistAtom, {
        name: "Mix",
        uri: "at://did:plc:alice/app.rocksky.playlist/one",
      });
    }
    const markup = renderToStaticMarkup(
      <Provider store={store}>
        <QueryClientProvider client={new QueryClient()}>
          <CreatePlaylistModal />
        </QueryClientProvider>
      </Provider>,
    );
    expect(markup).toContain(mode + " playlist");
    expect(markup).toContain("Private · Only you");
    expect(markup).toContain('type="checkbox"');
    expect(markup).not.toContain('checked=""');
    expect(markup).toContain("Published publicly on your PDS.");
    expect(markup).not.toContain("/library");
  },
);
