import { API_URL } from "../consts";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { useAtomValue } from "jotai";
import Main from "../layouts/Main";
import { profileAtom } from "../atoms/profile";
import { rocksky } from "../lib/rocksky";
import EventRsvpButton from "../components/EventRsvpButton";
import EventDetail from "../../../shared/browser/events/EventDetail";
import EventDirectory from "../../../shared/browser/events/EventDirectory";
import {
  parseFilters,
  type DirectoryLinkProps,
} from "../../../shared/browser/events/event";
function EventLink(props: DirectoryLinkProps) {
  return <Link {...props} />;
}
export function Events() {
  const profile = useAtomValue(profileAtom);
  const signedIn = !!localStorage.getItem("token");
  const [params, setParams] = useSearchParams();
  return (
    <Main>
      <EventDirectory
        apiUrl={API_URL}
        signedIn={signedIn}
        viewer={signedIn ? profile : null}
        canGoBack={window.history.state?.idx > 0}
        Link={EventLink}
        get={(...args) => rocksky().get(...args)}
        filters={parseFilters(Object.fromEntries(params))}
        change={(search, replace) =>
          setParams(parseFilters(search), { replace })
        }
      />
    </Main>
  );
}
export function Detail() {
  const navigate = useNavigate();
  const { handle, rkey } = useParams();
  return (
    <Main>
      <EventDetail
        apiUrl={API_URL}
        onRemoved={() => navigate("/events", { replace: true })}
        handle={handle!}
        rkey={rkey!}
        canGoBack={window.history.state?.idx > 0}
        Link={EventLink}
        get={(...args) => rocksky().get(...args)}
        Rsvp={EventRsvpButton}
      />
    </Main>
  );
}
