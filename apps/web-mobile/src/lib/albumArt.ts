// The album art placeholder: Tabler's music icon, inlined so a plain <img>
// can show it. The backend coerces missing art to a Last.fm star image; that
// hash is swapped for this glyph as soon as it loads (see below).
const LASTFM_PLACEHOLDER_HASH = "2a96cbd8b46e442fc41c2b86b821562f";

const PLACEHOLDER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -8 40 40" fill="none" stroke="#9a94a6" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 17a3 3 0 1 0 6 0a3 3 0 0 0 -6 0"/><path d="M13 17a3 3 0 1 0 6 0a3 3 0 0 0 -6 0"/><path d="M9 17v-13h10v13"/><path d="M9 8h10"/></svg>`;

export const PLACEHOLDER_ALBUM_ART = `data:image/svg+xml;utf8,${encodeURIComponent(PLACEHOLDER_SVG)}`;

export const isPlaceholderAlbumArt = (src: string | null | undefined) =>
  !src || src === PLACEHOLDER_ALBUM_ART || src.includes(LASTFM_PLACEHOLDER_HASH);

const isLastFmImage = (src: string) => {
  try {
    return new URL(src, location.href).hostname.includes("lastfm");
  } catch {
    return false;
  }
};

/**
 * Swaps any Last.fm image that fails to load for the placeholder, app-wide.
 *
 * Last.fm's CDN 404s on art it no longer serves (dead hashes, and hosts like
 * `lastfm-img.freetls.fastly.net` that come in with old scrobbles), which
 * otherwise renders as a broken-image icon. Art reaches the DOM through far too
 * many `<img>` tags — plus ones we don't author, inside baseui/HeroUI — to fix
 * one call site at a time, so we listen once on the capture phase: `error`
 * doesn't bubble, but it does capture.
 *
 * Scoped to Last.fm hosts on purpose: a broken avatar or uploaded cover must not
 * turn into a Last.fm star.
 */
export function installAlbumArtFallback() {
  const swap = (img: HTMLImageElement) => {
    img.removeAttribute("srcset");
    img.src = PLACEHOLDER_ALBUM_ART;
  };
  document.addEventListener(
    "error",
    (event) => {
      const img = event.target;
      if (!(img instanceof HTMLImageElement)) return;
      if (img.src === PLACEHOLDER_ALBUM_ART || !isLastFmImage(img.src)) return;
      swap(img);
    },
    true,
  );
  // The Last.fm star loads fine; it is still not album art.
  document.addEventListener(
    "load",
    (event) => {
      const img = event.target;
      if (!(img instanceof HTMLImageElement)) return;
      if (img.src.includes(LASTFM_PLACEHOLDER_HASH)) swap(img);
    },
    true,
  );
}
