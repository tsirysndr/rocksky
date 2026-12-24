import { createFileRoute } from "@tanstack/react-router";
import ThemeEditor from "../pages/settings/appearance/editor";

// `appearance_` keeps this route out of the Appearance page's tree, so the
// editor renders on its own instead of inside it.
export const Route = createFileRoute("/settings/appearance_/editor")({
  component: ThemeEditor,
  validateSearch: (search: Record<string, unknown>): { from?: string } => ({
    from: typeof search.from === "string" ? search.from : undefined,
  }),
});
