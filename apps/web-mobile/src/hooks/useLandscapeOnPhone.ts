// Full-screen features (Cover Flow, the DJ console) want a landscape phone.
// Browsers only rotate a page through the Screen Orientation API, which
// Android honours while the page is fullscreen and iOS does not implement
// at all. So on a phone this hook first asks for fullscreen + a landscape
// lock, and when that is refused it reports "simulated": the caller draws
// its screen rotated 90° with CSS while the device stays in portrait. If
// the device is physically turned to landscape, nothing is simulated.
// Tablets are left alone: their short side is wide enough as it is.

import { type RefObject, useEffect, useState } from "react";

/** Shortest viewport side, in CSS px, below which a touch device is a phone. */
export const PHONE_MAX_SHORT_SIDE = 600;

export type LandscapeMode = "none" | "locked" | "simulated";

export function isPhoneScreen(shortSide: number, coarsePointer: boolean): boolean {
  return coarsePointer && shortSide > 0 && shortSide < PHONE_MAX_SHORT_SIDE;
}

/** What to do once the lock attempt has settled. */
export function landscapeModeAfterLock(
  locked: boolean,
  devicePortrait: boolean,
): LandscapeMode {
  if (locked) return "locked";
  return devicePortrait ? "simulated" : "none";
}

export function phoneScreen(): boolean {
  if (typeof window === "undefined") return false;
  const shortSide = Math.min(window.screen.width, window.screen.height);
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  return isPhoneScreen(shortSide, coarse);
}

type LockableOrientation = ScreenOrientation & {
  lock?: (orientation: string) => Promise<void>;
  unlock?: () => void;
};

async function lockLandscape(target: HTMLElement | null): Promise<boolean> {
  const orientation = window.screen.orientation as LockableOrientation | undefined;
  if (!orientation || typeof orientation.lock !== "function") return false;
  try {
    const element = target ?? document.documentElement;
    if (!document.fullscreenElement && element.requestFullscreen) {
      await element.requestFullscreen({ navigationUI: "hide" });
    }
    await orientation.lock("landscape");
    return true;
  } catch {
    return false;
  }
}

function releaseLandscape() {
  const orientation = window.screen.orientation as LockableOrientation | undefined;
  try {
    orientation?.unlock?.();
  } catch {
    // Nothing to release.
  }
  if (document.fullscreenElement && document.exitFullscreen) {
    void document.exitFullscreen().catch(() => undefined);
  }
}

/**
 * While `active`, holds a phone in landscape: for real when the browser
 * allows it (`"locked"`), otherwise by telling the caller to rotate its
 * own screen (`"simulated"`). Everything is undone when `active` drops.
 */
export function useLandscapeOnPhone(
  active: boolean,
  target?: RefObject<HTMLElement | null>,
): LandscapeMode {
  const [mode, setMode] = useState<LandscapeMode>("none");
  useEffect(() => {
    if (!active || !phoneScreen()) {
      setMode("none");
      return;
    }
    let cancelled = false;
    const portrait = window.matchMedia("(orientation: portrait)");
    const follow = () => setMode(landscapeModeAfterLock(false, portrait.matches));
    void lockLandscape(target?.current ?? null).then((locked) => {
      if (cancelled) return;
      if (locked) {
        setMode("locked");
      } else {
        follow();
        portrait.addEventListener("change", follow);
      }
    });
    return () => {
      cancelled = true;
      portrait.removeEventListener("change", follow);
      releaseLandscape();
      setMode("none");
    };
  }, [active, target]);
  return mode;
}
