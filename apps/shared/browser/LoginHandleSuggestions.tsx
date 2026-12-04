import type { HandleSuggestion } from "../handle-lookup";
import "./LoginHandleSuggestions.css";

type Props = {
  id: string;
  actors: HandleSuggestion[];
  activeSuggestion: number;
  chooseHandle: (actor: HandleSuggestion) => void;
  loading: boolean;
  failed: boolean;
  retry: () => void;
};

export default function LoginHandleSuggestions({
  id,
  actors,
  activeSuggestion,
  chooseHandle,
  loading,
  failed,
  retry,
}: Props) {
  return (
    <div className="login-suggestions">
      <ul id={id} role="listbox" aria-label="Suggested accounts">
        {actors.map((actor, index) => (
          <li
            key={actor.did}
            id={`${id}-option-${index}`}
            role="option"
            aria-selected={activeSuggestion === index}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => chooseHandle(actor)}
          >
            {actor.avatar ? (
              <img
                src={actor.avatar}
                alt=""
                loading="lazy"
                referrerPolicy="no-referrer"
              />
            ) : (
              <span className="login-suggestion-avatar" aria-hidden="true">
                @
              </span>
            )}
            <span className="login-suggestion-text">
              {actor.displayName && <strong>{actor.displayName}</strong>}
              <span>@{actor.handle}</span>
            </span>
          </li>
        ))}
      </ul>
      <div role="status" className="login-suggestion-status">
        {loading ? (
          "Finding accounts…"
        ) : failed ? (
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={retry}
          >
            Suggestions unavailable. Retry or enter your full handle.
          </button>
        ) : actors.length === 0 ? (
          "No suggestions found. You can still enter your full handle."
        ) : null}
      </div>
    </div>
  );
}
