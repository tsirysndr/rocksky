import { API_URL } from "../consts";
import "../components/OnTour.css";
import EventLink from "../../../apps/shared/browser/events/EventLink";
import { createFileRoute, useCanGoBack } from "@tanstack/react-router";
import Main from "../layouts/Main";
import { rocksky } from "../lib/rocksky";
import EventDetail from "../../../apps/shared/browser/events/EventDetail";
import EventRsvpButton from "../components/EventRsvpButton";
export const Route = createFileRoute("/p/$handle/e/$rkey")({
  component: Detail,
});
function Detail() {
  const navigate = Route.useNavigate();
  const { handle, rkey } = Route.useParams();
  const canGoBack = useCanGoBack();
  return (
    <Main>
      <EventDetail
        apiUrl={API_URL}
        onRemoved={() => void navigate({ to: "/events", replace: true })}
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
