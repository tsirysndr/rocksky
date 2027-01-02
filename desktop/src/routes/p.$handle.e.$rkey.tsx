import "../../../apps/web/src/components/OnTour.css";
import EventLink from "../../../apps/web/src/components/EventLink";
import { createFileRoute, useCanGoBack } from "@tanstack/react-router";
import Main from "../layouts/Main";
import { rocksky } from "../lib/rocksky";
import EventDetail from "../../../apps/shared/browser/events/EventDetail";
import EventRsvpButton from "../../../apps/web/src/components/EventRsvpButton";
export const Route = createFileRoute("/p/$handle/e/$rkey")({
  component: Detail,
});
function Detail() {
  const { handle, rkey } = Route.useParams();
  const canGoBack = useCanGoBack();
  return (
    <Main>
      <EventDetail
        handle={handle}
        rkey={rkey}
        canGoBack={canGoBack}
        Link={EventLink}
        get={(...args) => rocksky().get(...args)}
        Rsvp={EventRsvpButton}
      />
    </Main>
  );
}
