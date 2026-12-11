// This cookie selects a public HTML shell. It is never an authentication credential.
export const SESSION_HINT = "rocksky_session_hint";
// Set by the desktop shell on phones whose browser sends a desktop user agent.
export const MOBILE_HINT = "rocksky_mobile";
export const ATPASSPORT_CALLBACK_PATH = "/atpassport/callback";

export function hasSessionHint(cookie: string): boolean {
  return cookie.split(";").some((part) => part.trim() === `${SESSION_HINT}=1`);
}

export function hasMobileHint(cookie: string): boolean {
  return cookie.split(";").some((part) => part.trim() === `${MOBILE_HINT}=1`);
}

export function isAppHandoff(url: URL): boolean {
  return (
    url.searchParams.has("did") ||
    url.searchParams.has("cli") ||
    url.searchParams.get("session") === "expired" ||
    url.searchParams.get("__rocksky_app") === "1"
  );
}
