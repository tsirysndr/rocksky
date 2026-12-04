export { handleError, normalizeHandle } from "../../shared/handle-lookup";

// Start OAuth at the API directly, skipping the web app's /loading page.
// The API still owns authorization and the existing callback/session flow.
export function authGateway(apiUrl?: string, override?: string): string {
  return (
    override ||
    `${(apiUrl || "https://api.rocksky.app").replace(/\/$/, "")}/login`
  );
}

export { authUrl } from "../../shared/sign-in-url";

export { passwordSignIn } from "../../shared/password-sign-in";
