import {
  hasMobileHint,
  hasSessionHint,
  isAppHandoff,
  MOBILE_HINT,
  SESSION_HINT,
} from "./homepage-routing";

const SIGN_IN_PATH = "/#sign-in";

export function redirectToSignIn({ replace = false } = {}): void {
  // At the app root a fragment change alone would keep the app shell loaded.
  const sameDocument = location.pathname === "/" && !location.search;
  writeHint(false);
  if (replace) location.replace(SIGN_IN_PATH);
  else location.assign(SIGN_IN_PATH);
  if (sameDocument) location.reload();
}

function validToken(token: unknown): token is string {
  return (
    typeof token === "string" &&
    !!token.trim() &&
    token !== "undefined" &&
    token !== "null"
  );
}

function writeHint(signedIn: boolean): void {
  document.cookie = `${SESSION_HINT}=${signedIn ? "1" : ""}; Path=/; SameSite=Lax; Max-Age=${signedIn ? 2592000 : 0}${location.protocol === "https:" ? "; Secure" : ""}`;
}

export function storeSessionToken(token: unknown): void {
  if (!validToken(token))
    throw new Error("Sign-in did not return a session token");
  localStorage.setItem("token", token);
  writeHint(true);
}

export function clearSessionToken(): void {
  localStorage.removeItem("token");
  writeHint(false);
}

/** Returns true when a full navigation is replacing this page. */
export function syncHomepageSession(surface: "app" | "landing"): boolean {
  try {
    const hadHint = hasSessionHint(document.cookie);
    const signedIn = validToken(localStorage.getItem("token"));
    const url = new URL(location.href);
    if (url.pathname + url.search + url.hash === SIGN_IN_PATH) {
      // Fragments are invisible to the homepage proxy. Retry with the guest
      // shell when a session hint selected the app for an explicit sign-in.
      if (surface === "app" && hadHint) {
        writeHint(false);
        if (!hasSessionHint(document.cookie)) {
          location.reload();
          return true;
        }
      }
      if (surface === "landing") writeHint(signedIn);
      return false;
    }
    writeHint(signedIn);
    if (url.hostname !== "rocksky.app" || url.pathname !== "/") return false;
    if (surface === "landing" && signedIn) {
      // Existing localStorage sessions predate the cookie. The explicit shell
      // bypass also allows these sessions to work when cookies are disabled.
      url.searchParams.set("__rocksky_app", "1");
      location.replace(url.href);
      return true;
    }
    if (surface === "app" && hadHint && !signedIn && !isAppHandoff(url)) {
      // Only reload after clearing a stale hint, so deploying the app before
      // the proxy cannot create a reload loop for signed-out visitors.
      if (!hasSessionHint(document.cookie)) {
        location.replace(url.href);
        return true;
      }
    }
  } catch {
    // Restricted storage must not prevent the public page from rendering.
  }
  return false;
}

/**
 * Some Android browsers request desktop sites by default, so the proxy cannot
 * see the device. Returns true when a reload into the mobile shell is pending.
 */
export function switchToMobileShell(): boolean {
  try {
    if (location.hostname !== "rocksky.app" || hasMobileHint(document.cookie))
      return false;
    const phone =
      matchMedia("(pointer: coarse)").matches &&
      Math.min(screen.width, screen.height) < 600;
    if (!phone) return false;
    document.cookie = `${MOBILE_HINT}=1; Path=/; SameSite=Lax; Max-Age=31536000; Secure`;
    // Without cookies the proxy would serve this shell again on every reload.
    if (!hasMobileHint(document.cookie)) return false;
    location.reload();
    return true;
  } catch {
    return false;
  }
}
