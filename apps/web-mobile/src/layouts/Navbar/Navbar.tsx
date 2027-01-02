import { clearSessionToken } from "../../../../shared/browser-session";
import { IconUser } from "@tabler/icons-react";
import { Avatar } from "baseui/avatar";
import { useAtomValue, useSetAtom } from "jotai";
import { useState } from "react";
import { Link } from "react-router-dom";
import { profileAtom } from "../../atoms/profile";
import { redirectToSignIn } from "../../../../shared/browser-session";

function Navbar() {
  const setProfile = useSetAtom(profileAtom);
  const profile = useAtomValue(profileAtom);
  const jwt = localStorage.getItem("token");
  const [menuOpen, setMenuOpen] = useState(false);

  const onLogout = () => {
    setProfile(null);
    clearSessionToken();
    localStorage.removeItem("did");
    window.location.href = "/";
  };

  return (
    <>
      <header
        className="relative shrink-0 z-40 flex items-center px-4 h-14"
        style={{
          backgroundColor: "var(--color-surface)",
          borderBottom: "1px solid var(--color-border)",
        }}
      >
        <Link to="/" className="flex items-center gap-1.5 no-underline">
          <span
            className="text-xl font-bold"
            style={{ color: "var(--color-text)" }}
          >
            Rocksky
          </span>
        </Link>

        <div className="flex-1" />

        <Link to="/events" className="mr-3 no-underline font-bold" style={{ color: "var(--color-text)" }}>
          Events
        </Link>

        {profile && jwt ? (
          <button
            aria-label="Open profile menu"
            onClick={() => setMenuOpen(true)}
            className="border-none bg-transparent cursor-pointer p-1"
          >
            {!profile.avatar?.endsWith("/@jpeg") ? (
              <Avatar
                src={profile.avatar}
                name={profile.displayName}
                size="32px"
              />
            ) : (
              <div
                className="w-8 h-8 rounded-full flex items-center justify-center"
                style={{ backgroundColor: "var(--color-avatar-background)" }}
              >
                <IconUser size={16} color="var(--color-on-avatar)" />
              </div>
            )}
          </button>
        ) : (
          <button
            onClick={() => redirectToSignIn()}
            className="text-sm font-semibold px-4 py-1.5 rounded-full border-none cursor-pointer"
            style={{ backgroundColor: "var(--color-primary)", color: "var(--color-on-primary)" }}
          >
            Sign in
          </button>
        )}
      </header>

      {menuOpen && (
        <div
          className="fixed inset-0 z-50 flex flex-col justify-end"
          onClick={() => setMenuOpen(false)}
        >
          <div className="absolute inset-0 bg-black/60" />
          <div
            className="relative max-h-[90dvh] overflow-y-auto rounded-t-2xl p-6 pb-10"
            style={{ backgroundColor: "var(--color-surface)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="w-10 h-1 rounded-full mx-auto mb-6"
              style={{ backgroundColor: "var(--color-border)" }}
            />

            <div className="flex items-center gap-3 mb-6">
              {!profile?.avatar?.endsWith("/@jpeg") ? (
                <Avatar
                  src={profile?.avatar}
                  name={profile?.displayName}
                  size="56px"
                />
              ) : (
                <div
                  className="w-14 h-14 rounded-full flex items-center justify-center"
                  style={{ backgroundColor: "var(--color-avatar-background)" }}
                >
                  <IconUser size={28} color="var(--color-on-avatar)" />
                </div>
              )}
              <div className="min-w-0">
                <p
                  className="font-bold text-base m-0 truncate"
                  style={{ color: "var(--color-text)" }}
                >
                  {profile?.displayName}
                </p>
                <a
                  href={`https://bsky.app/profile/${profile?.handle}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm no-underline"
                  style={{
                    color: "var(--color-primary)",
                    fontFamily: "var(--font-mono)",
                  }}
                >
                  @{profile?.handle}
                </a>
              </div>
            </div>

            <div className="flex flex-col">
              {profile && (
                <Link
                  to={`/profile/${profile.handle}`}
                  className="py-3.5 px-2 no-underline font-medium text-base block"
                  style={{ color: "var(--color-text)" }}
                  onClick={() => setMenuOpen(false)}
                >
                  My Profile
                </Link>
              )}
              <Link
                to="/explore"
                className="py-3.5 px-2 no-underline font-medium text-base block"
                style={{ color: "var(--color-text)" }}
                onClick={() => setMenuOpen(false)}
              >
                Explore
              </Link>
              {/* Recommendations is temporarily hidden from the menu. */}
              {false && (
                <Link
                  to="/recommendations"
                  className="py-3.5 px-2 no-underline font-medium text-base block"
                  style={{ color: "var(--color-text)" }}
                  onClick={() => setMenuOpen(false)}
                >
                  Recommendations
                </Link>
              )}
              <Link
                to="/analytics"
                className="py-3.5 px-2 no-underline font-medium text-base block"
                style={{ color: "var(--color-text)" }}
                onClick={() => setMenuOpen(false)}
              >
                Analytics
              </Link>
              <Link
                to="/wrapped"
                className="py-3.5 px-2 no-underline font-medium text-base block"
                style={{ color: "var(--color-text)" }}
                onClick={() => setMenuOpen(false)}
              >
                Wrapped
              </Link>
              <Link
                to="/apikeys"
                className="py-3.5 px-2 no-underline font-medium text-base block"
                style={{ color: "var(--color-text)" }}
                onClick={() => setMenuOpen(false)}
              >
                API Keys
              </Link>
              <Link
                to="/access-tokens"
                className="py-3.5 px-2 no-underline font-medium text-base block"
                style={{ color: "var(--color-text)" }}
                onClick={() => setMenuOpen(false)}
              >
                Access Tokens
              </Link>
              <Link
                to="/mirrors"
                className="py-3.5 px-2 no-underline font-medium text-base block"
                style={{ color: "var(--color-text)" }}
                onClick={() => setMenuOpen(false)}
              >
                Mirror sources
              </Link>
              {profile?.did === "did:plc:7vdlgi2bflelz7mmuxoqjfcr" && (
                <Link
                  to="/storage"
                  className="py-3.5 px-2 no-underline font-medium text-base block"
                  style={{ color: "var(--color-text)" }}
                  onClick={() => setMenuOpen(false)}
                >
                  Storage
                </Link>
              )}
              <Link
                to="/settings/appearance"
                className="py-3.5 px-2 no-underline font-medium text-base block"
                style={{ color: "var(--color-text)" }}
                onClick={() => setMenuOpen(false)}
              >
                Appearance
              </Link>
              <button
                onClick={onLogout}
                className="py-3.5 px-2 border-none bg-transparent cursor-pointer text-base font-medium text-left w-full"
                style={{ color: "var(--color-primary)" }}
              >
                Sign out
              </button>
            </div>
          </div>
        </div>
      )}

    </>
  );
}

export default Navbar;
