import { useState, type FormEvent } from "react";
import LoginHandleInput from "../../../shared/browser/LoginHandleInput";
import { storeSessionToken } from "../../../shared/browser-session";
import { handleError } from "../../../shared/handle-lookup";
import { passwordSignIn } from "../../../shared/password-sign-in";
import { authUrl } from "../../../shared/sign-in-url";
import { API_URL } from "../consts";

export default function SignIn() {
  const [handle, setHandle] = useState("");
  const [password, setPassword] = useState("");
  const [usePassword, setUsePassword] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const gateway = new URL(`${API_URL.replace(/\/$/, "")}/login`, location.href);
  const disabled =
    pending || !!handleError(handle) || (usePassword && !password.trim());

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (disabled) return;
    if (!usePassword) {
      location.assign(authUrl(gateway.href, handle));
      return;
    }
    setPending(true);
    setError("");
    try {
      storeSessionToken(await passwordSignIn(API_URL, handle, password));
      location.replace("/");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Couldn’t sign in. Please try again.",
      );
      setPending(false);
    }
  }

  return (
    <main className="mx-auto max-w-sm px-5 py-12 text-[var(--color-text)]">
      <h1>Sign in to Rocksky</h1>
      <form
        onSubmit={submit}
        className="flex flex-col gap-4"
        aria-busy={pending}
      >
        <div>
          <p>Atmosphere handle</p>
          <LoginHandleInput value={handle} onChange={setHandle} />
        </div>
        {usePassword && (
          <label>
            Password
            <input
              className="block w-full box-border p-3"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        <button
          type="submit"
          disabled={disabled}
          className="w-full py-3 rounded-xl font-semibold text-sm border-none cursor-pointer mb-5"
          style={{ backgroundColor: "var(--color-primary)", color: "var(--color-on-primary)" }}
        >
          Sign In
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            setUsePassword(!usePassword);
            setPassword("");
            setError("");
          }}
        >
          {usePassword ? "Use OAuth login" : "Use password login"}
        </button>
      </form>
      <p>
        <a href={authUrl(gateway.href)}>Create an account</a>
      </p>
    </main>
  );
}
