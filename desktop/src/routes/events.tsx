import { API_URL } from "../consts";
import EventLink from "../../../apps/shared/browser/events/EventLink";
import { createFileRoute, useCanGoBack } from "@tanstack/react-router";
import { useAtomValue } from "jotai";
import Main from "../layouts/Main";
import { profileAtom } from "../atoms/profile";
import { rocksky } from "../lib/rocksky";
import EventDirectory from "../../../apps/shared/browser/events/EventDirectory";
import { parseFilters } from "../../../apps/shared/browser/events/event";
export const Route = createFileRoute("/events")({
  component: Events,
  validateSearch: parseFilters,
});
function Events() {
  const profile = useAtomValue(profileAtom);
  const signedIn = !!localStorage.getItem("token");
  const filters = Route.useSearch();
  const navigate = Route.useNavigate();
  const canGoBack = useCanGoBack();
  return (
    <Main>
      <EventDirectory
        apiUrl={API_URL}
        signedIn={signedIn}
        viewer={signedIn ? profile : null}
        canGoBack={canGoBack}
        Link={EventLink}
        get={(...args) => rocksky().get(...args)}
        filters={filters}
        change={(search, replace) =>
          void navigate({ search, replace, resetScroll: false })
        }
      />
    </Main>
  );
}
