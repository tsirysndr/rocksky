import { normalizeHandle } from "./handle-lookup";

export async function passwordSignIn(
  apiUrl: string,
  handle: string,
  password: string,
): Promise<string> {
  let response: Response;
  try {
    response = await fetch(`${apiUrl.replace(/\/$/, "")}/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ handle: normalizeHandle(handle), password }),
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
    });
  } catch {
    throw new Error(
      "Couldn’t reach Rocksky. Check your connection and try again.",
    );
  }
  if (!response.ok) {
    throw new Error(
      response.status === 429
        ? "Too many sign-in attempts. Please wait and try again."
        : "Couldn’t sign in. Check your handle and password and try again.",
    );
  }
  const body = (await response.text()).trim();
  const token = body.startsWith("jwt:") ? body.slice(4).trim() : "";
  if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) {
    throw new Error("Sign-in did not return a session. Please try again.");
  }
  return token;
}
