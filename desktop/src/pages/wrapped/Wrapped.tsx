import {
  IconCalendar,
  IconCheck,
  IconClock,
  IconCopy,
  IconDownload,
  IconFlame,
  IconMicrophone2,
  IconMusic,
  IconSparkles,
  IconUser,
} from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import copy from "copy-to-clipboard";
import { useAtomValue } from "jotai";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  WRAPPED_PERIODS,
  type WrappedAlbum,
  type WrappedArtist,
  type WrappedPeriod,
  type WrappedTrack,
} from "../../api/wrapped";
import { profileAtom } from "../../atoms/profile";
import UserAvatar from "../../components/UserAvatar";
import { useWrappedQuery } from "../../hooks/useWrapped";
import Main from "../../layouts/Main";
import { downloadNodeAsPng, resolveImages } from "../../lib/shareImage";
import { wrappedAltText } from "./altText";
import { activityData, activityTitle, scopeLabel, titleLabel } from "./period";
import WrappedSelect from "./WrappedSelect";

const CURRENT_YEAR = new Date().getFullYear();
const YEARS = Array.from({ length: 5 }, (_, i) => ({
  id: CURRENT_YEAR - i,
  label: String(CURRENT_YEAR - i),
}));

const GENRE_COLORS = [
  "var(--color-primary)",
  "var(--color-purple)",
  "var(--color-blue)",
  "var(--color-warning)",
  "var(--color-success)",
  "var(--color-pink)",
  "var(--color-genre)",
];

function formatMinutes(mins: number): string {
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h >= 24) {
    const d = Math.floor(h / 24);
    const rh = h % 24;
    return `${d}d ${rh}h`;
  }
  return `${h}h ${m}m`;
}

function formatHour(h: number): string {
  if (h === 0) return "12 AM";
  if (h < 12) return `${h} AM`;
  if (h === 12) return "12 PM";
  return `${h - 12} PM`;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

/** Turn an ATProto URI into a local Rocksky route, or null if none.
 *  at://did:plc:.../app.rocksky.song/3xyz → /did:plc:.../song/3xyz
 *  Routes are resolved by the TanStack router's existing /$did/song/$rkey etc.
 */
function toLocalRoute(uri?: string | null): string | null {
  if (!uri) return null;
  const tail = uri.split("at://")[1]?.replace("app.rocksky.", "");
  return tail ? `/${tail}` : null;
}

/** Conditional Link wrapper — renders children inside <Link> when the URI
 *  resolves to a local route, otherwise just renders the children as-is.
 *  Stops the ShareCard's html-to-image capture from breaking on Link DOM. */
function MaybeLink({
  uri,
  children,
  className,
  style,
}: {
  uri?: string | null;
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}) {
  const href = toLocalRoute(uri);
  if (!href) return <>{children}</>;
  return (
    <Link
      to={href}
      className={className}
      style={{ textDecoration: "none", color: "inherit", ...style }}
    >
      {children}
    </Link>
  );
}

function numberWithCommas(n: number): string {
  return n.toLocaleString("en-US");
}

// ─── Sub-components ──────────────────────────────────────────────────────────

function ArtistAvatar({
  artist,
  size = 64,
}: {
  artist: WrappedArtist;
  size?: number;
}) {
  if (artist.picture) {
    return (
      <img
        src={artist.picture}
        alt={artist.name}
        style={{ width: size, height: size }}
        className="rounded-full object-cover flex-shrink-0"
      />
    );
  }
  return (
    <div
      style={{ width: size, height: size }}
      className="rounded-full bg-white/10 flex items-center justify-center flex-shrink-0"
    >
      <IconUser size={size * 0.4} color="var(--color-text-muted)" />
    </div>
  );
}

function AlbumArt({
  src,
  size = 56,
  alt = "",
}: {
  src?: string;
  size?: number;
  alt?: string;
}) {
  if (src) {
    return (
      <img
        src={src}
        alt={alt}
        style={{ width: size, height: size }}
        className="rounded-lg object-cover flex-shrink-0"
      />
    );
  }
  return (
    <div
      style={{ width: size, height: size }}
      className="rounded-lg bg-white/10 flex items-center justify-center flex-shrink-0"
    >
      <IconMusic size={size * 0.4} color="var(--color-text-muted)" />
    </div>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p
      className="text-xs tracking-[0.25em] uppercase mb-3 font-bold"
      style={{
        color: "var(--color-text-muted)",
        fontFamily: "'Syne', sans-serif",
      }}
    >
      {children}
    </p>
  );
}

function StatCard({
  icon,
  label,
  value,
  accent,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  accent: string;
}) {
  return (
    <div
      className="rounded-2xl p-5 flex flex-col gap-3"
      style={{
        background: "color-mix(in srgb, var(--color-text) 5%, transparent)",
        border:
          "1px solid color-mix(in srgb, var(--color-text) 8%, transparent)",
      }}
    >
      <div
        className="w-10 h-20 rounded-xl flex items-center justify-center"
        style={{ background: `${accent}22` }}
      >
        <span style={{ color: accent }} className="mt-[4px]">
          {icon}
        </span>
      </div>
      <div>
        <p
          className="text-2xl font-black leading-tight ms-[10px] mb-[5px]"
          style={{
            fontFamily: "'Space Grotesk', sans-serif",
            color: "var(--color-text)",
          }}
        >
          {value}
        </p>
        <p
          className="text-sm ms-[10px] mt-[0px]"
          style={{
            color: "var(--color-text-muted)",
            fontFamily: "'Syne', sans-serif",
          }}
        >
          {label}
        </p>
      </div>
    </div>
  );
}

// ─── Share card (captured as PNG) ────────────────────────────────────────────

const SHARE_CARD_WIDTH = 600;
const SHARE_CARD_HEIGHT = 900;
const RANK_COLORS = [
  "var(--color-primary)",
  "var(--color-purple)",
  "var(--color-blue)",
  "var(--color-pink)",
  "var(--color-genre)",
];

function CardLabel({ children }: { children: React.ReactNode }) {
  return (
    <p
      style={{
        color: "var(--color-text-muted)",
        fontSize: 11,
        letterSpacing: "0.18em",
        textTransform: "uppercase",
        margin: "0 0 10px",
        fontFamily: "'Syne', sans-serif",
      }}
    >
      {children}
    </p>
  );
}

function ShareCard({
  cardRef,
  title,
  handle,
  displayName,
  avatar,
  totalScrobbles,
  totalListeningTimeMinutes,
  topArtists,
  topAlbums,
  topTracks,
  resolvedImages,
}: {
  cardRef?: React.RefObject<HTMLDivElement>;
  title: string;
  handle: string;
  displayName: string;
  avatar?: string;
  totalScrobbles: number;
  totalListeningTimeMinutes: number;
  topArtists: WrappedArtist[];
  topAlbums: WrappedAlbum[];
  topTracks: WrappedTrack[];
  resolvedImages?: Record<string, string>;
}) {
  const r = (url?: string) =>
    url && resolvedImages?.[url] ? resolvedImages[url] : url;

  const cardBg = "var(--color-background)";

  return (
    <div
      ref={cardRef}
      style={{
        width: SHARE_CARD_WIDTH,
        height: SHARE_CARD_HEIGHT,
        background: cardBg,
        fontFamily: "'Space Grotesk', sans-serif",
        position: "relative",
        overflow: "hidden",
        flexShrink: 0,
      }}
    >
      {/* Glow blobs */}

      <div
        style={{
          position: "relative",
          padding: 40,
          height: "100%",
          boxSizing: "border-box",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
        }}
      >
        {/* Header */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
          }}
        >
          <div>
            <p
              style={{
                color: "var(--color-text-muted)",
                fontSize: 11,
                letterSpacing: "0.2em",
                textTransform: "uppercase",
                margin: 0,
                fontFamily: "'Syne', sans-serif",
                whiteSpace: "nowrap",
              }}
            >
              Rocksky Wrapped
            </p>
            <p
              style={{
                color: "var(--color-text)",
                fontSize: 34,
                fontWeight: 900,
                margin: 0,
                lineHeight: 1.1,
              }}
            >
              {title}
            </p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <UserAvatar src={avatar ? r(avatar) : undefined} size={40} />
            <div>
              <p
                style={{
                  color: "var(--color-text)",
                  fontSize: 14,
                  fontWeight: 700,
                  margin: 0,
                }}
              >
                {displayName}
              </p>
              <p
                style={{
                  color: "var(--color-text-muted)",
                  fontSize: 12,
                  margin: 0,
                }}
              >
                @{handle}
              </p>
            </div>
          </div>
        </div>

        {/* Big stat */}
        <div style={{ textAlign: "center" }}>
          <p
            style={{
              color: "var(--color-text-muted)",
              fontSize: 13,
              letterSpacing: "0.18em",
              textTransform: "uppercase",
              margin: "0 0 4px",
              fontFamily: "'Syne', sans-serif",
            }}
          >
            Total Scrobbles
          </p>
          <p
            style={{
              fontSize: 64,
              fontWeight: 900,
              margin: 0,
              lineHeight: 1,
              color: "var(--color-text)",
            }}
          >
            {numberWithCommas(totalScrobbles)}
          </p>
          <p
            style={{
              color: "var(--color-text-muted)",
              fontSize: 14,
              margin: "6px 0 0",
              fontFamily: "'Syne', sans-serif",
            }}
          >
            {formatMinutes(totalListeningTimeMinutes)} of music
          </p>
        </div>

        {/* Top artists */}
        {topArtists.length > 0 && (
          <div>
            <CardLabel>Top Artists</CardLabel>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {topArtists.slice(0, 5).map((a, i) => (
                <div
                  key={a.id}
                  style={{ display: "flex", alignItems: "center", gap: 10 }}
                >
                  <span
                    style={{
                      color: RANK_COLORS[i],
                      fontSize: 13,
                      fontWeight: 700,
                      width: 16,
                      textAlign: "right",
                      flexShrink: 0,
                    }}
                  >
                    {i + 1}
                  </span>
                  {a.picture ? (
                    <img
                      src={r(a.picture)}
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: "50%",
                        objectFit: "cover",
                        flexShrink: 0,
                      }}
                    />
                  ) : (
                    <div
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: "50%",
                        background:
                          "color-mix(in srgb, var(--color-text) 10%, transparent)",
                        flexShrink: 0,
                      }}
                    />
                  )}
                  <span
                    style={{
                      color: "var(--color-text)",
                      fontSize: 14,
                      fontWeight: 600,
                      flex: 1,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {a.name}
                  </span>
                  <span
                    style={{
                      color: "var(--color-text-muted)",
                      fontSize: 12,
                      flexShrink: 0,
                    }}
                  >
                    {numberWithCommas(a.playCount)} plays
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Top albums */}
        {topAlbums.length > 0 && (
          <div>
            <CardLabel>Top Albums</CardLabel>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(6, 1fr)",
                gap: 8,
              }}
            >
              {topAlbums.slice(0, 6).map((a) => (
                <div key={a.id} style={{ minWidth: 0 }}>
                  {a.albumArt ? (
                    <img
                      src={r(a.albumArt)}
                      style={{
                        width: "100%",
                        aspectRatio: "1 / 1",
                        borderRadius: 8,
                        objectFit: "cover",
                        display: "block",
                      }}
                    />
                  ) : (
                    <div
                      style={{
                        width: "100%",
                        aspectRatio: "1 / 1",
                        borderRadius: 8,
                        background:
                          "color-mix(in srgb, var(--color-text) 10%, transparent)",
                      }}
                    />
                  )}
                  <p
                    style={{
                      color: "var(--color-text)",
                      fontSize: 10,
                      fontWeight: 600,
                      margin: "4px 0 0",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {a.title}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Top tracks */}
        {topTracks.length > 0 && (
          <div>
            <CardLabel>Top Tracks</CardLabel>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {topTracks.slice(0, 5).map((t, i) => (
                <div
                  key={t.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "8px 12px",
                    background:
                      "color-mix(in srgb, var(--color-text) 6%, transparent)",
                    borderRadius: 12,
                    border:
                      "1px solid color-mix(in srgb, var(--color-text) 8%, transparent)",
                  }}
                >
                  <span
                    style={{
                      color: RANK_COLORS[i],
                      fontSize: 13,
                      fontWeight: 700,
                      width: 16,
                      textAlign: "right",
                      flexShrink: 0,
                    }}
                  >
                    {i + 1}
                  </span>
                  {t.albumArt ? (
                    <img
                      src={r(t.albumArt)}
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: 6,
                        objectFit: "cover",
                        flexShrink: 0,
                      }}
                    />
                  ) : (
                    <div
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: 6,
                        background:
                          "color-mix(in srgb, var(--color-text) 10%, transparent)",
                        flexShrink: 0,
                      }}
                    />
                  )}
                  <div style={{ flex: 1, overflow: "hidden" }}>
                    <p
                      style={{
                        color: "var(--color-text)",
                        fontSize: 13,
                        fontWeight: 700,
                        margin: 0,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {t.title}
                    </p>
                    <p
                      style={{
                        color: "var(--color-text-muted)",
                        fontSize: 12,
                        margin: 0,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {t.artist}
                    </p>
                  </div>
                  <span
                    style={{
                      color: "var(--color-text-muted)",
                      fontSize: 12,
                      flexShrink: 0,
                    }}
                  >
                    {numberWithCommas(t.playCount)} plays
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Footer */}
        <p
          style={{
            color: "var(--color-text-muted)",
            fontSize: 11,
            margin: 0,
            textAlign: "center",
            letterSpacing: "0.1em",
            fontFamily: "'Syne', sans-serif",
          }}
        >
          rocksky.app
        </p>
      </div>
    </div>
  );
}

// ─── Skeleton ─────────────────────────────────────────────────────────────────

function WrappedSkeleton() {
  // Layout-matching skeleton: hero, top-artists block, top-tracks block,
  // top-albums grid. Each "card" pulses against the surface color.
  return (
    <div className="animate-pulse space-y-6">
      {/* Hero stats card */}
      <div
        className="rounded-3xl h-44 sm:h-52"
        style={{
          background: "color-mix(in srgb, var(--color-text) 5%, transparent)",
        }}
      />
      {/* Top Artists: section label + #1 hero + 4 rows */}
      <div className="space-y-3">
        <div
          className="h-3 w-32 rounded-full"
          style={{
            background: "color-mix(in srgb, var(--color-text) 8%, transparent)",
          }}
        />
        <div
          className="rounded-3xl h-24"
          style={{
            background: "color-mix(in srgb, var(--color-text) 5%, transparent)",
          }}
        />
        {[...Array(4)].map((_, i) => (
          <div
            key={i}
            className="rounded-2xl h-14"
            style={{
              background:
                "color-mix(in srgb, var(--color-text) 4%, transparent)",
            }}
          />
        ))}
      </div>
      {/* Top Tracks: same shape */}
      <div className="space-y-3">
        <div
          className="h-3 w-28 rounded-full"
          style={{
            background: "color-mix(in srgb, var(--color-text) 8%, transparent)",
          }}
        />
        <div
          className="rounded-3xl h-24"
          style={{
            background: "color-mix(in srgb, var(--color-text) 5%, transparent)",
          }}
        />
        {[...Array(4)].map((_, i) => (
          <div
            key={i}
            className="rounded-2xl h-14"
            style={{
              background:
                "color-mix(in srgb, var(--color-text) 4%, transparent)",
            }}
          />
        ))}
      </div>
      {/* Top Albums grid */}
      <div className="space-y-3">
        <div
          className="h-3 w-28 rounded-full"
          style={{
            background: "color-mix(in srgb, var(--color-text) 8%, transparent)",
          }}
        />
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
          {[...Array(6)].map((_, i) => (
            <div
              key={i}
              className="rounded-2xl aspect-square"
              style={{
                background:
                  "color-mix(in srgb, var(--color-text) 4%, transparent)",
              }}
            />
          ))}
        </div>
      </div>
      {/* Monthly chart placeholder */}
      <div
        className="rounded-3xl h-48"
        style={{
          background: "color-mix(in srgb, var(--color-text) 4%, transparent)",
        }}
      />
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function WrappedPage() {
  const profile = useAtomValue(profileAtom);
  const [year, setYear] = useState(CURRENT_YEAR);
  const [period, setPeriod] = useState<WrappedPeriod>("year");
  const [downloading, setDownloading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [resolvedImages, setResolvedImages] = useState<Record<string, string>>(
    {},
  );
  const shareCardRef = useRef<HTMLDivElement>(
    null,
  ) as React.RefObject<HTMLDivElement>;

  const { data, isLoading } = useWrappedQuery(profile?.did, year, period);
  const scope = scopeLabel(period, year);
  const title = titleLabel(period, year);

  // Inject Google Fonts
  useEffect(() => {
    const id = "wrapped-fonts";
    if (document.getElementById(id)) return;
    const link = document.createElement("link");
    link.id = id;
    link.rel = "stylesheet";
    link.href =
      "https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700;800;900&family=Syne:wght@400;600;700;800&display=swap";
    document.head.appendChild(link);
  }, []);

  // Pre-fetch all ShareCard images as base64 so the off-screen card has no external URLs
  useEffect(() => {
    if (!data && !profile?.avatar) return;
    let cancelled = false;
    resolveImages([
      profile?.avatar,
      ...(data?.topArtists.slice(0, 5).map((a) => a.picture) ?? []),
      ...(data?.topAlbums.slice(0, 6).map((a) => a.albumArt) ?? []),
      ...(data?.topTracks.slice(0, 5).map((t) => t.albumArt) ?? []),
    ]).then((map) => {
      if (!cancelled) setResolvedImages(map);
    });
    return () => {
      cancelled = true;
    };
  }, [data, profile?.avatar]);

  const handleDownload = async () => {
    if (!shareCardRef.current) return;
    setDownloading(true);
    try {
      await downloadNodeAsPng(
        shareCardRef.current,
        `rocksky-wrapped-${period === "year" ? year : period}.png`,
      );
    } catch (e) {
      console.error(e);
    } finally {
      setDownloading(false);
    }
  };

  // Drop the "Copied!" confirmation after a moment.
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  const handleCopyAltText = () => {
    if (!data || !profile) return;
    const alt = wrappedAltText({
      title,
      handle: profile.handle,
      displayName: profile.displayName || profile.handle,
      totalScrobbles: data.totalScrobbles,
      totalListeningTimeMinutes: data.totalListeningTimeMinutes,
      topArtists: data.topArtists,
      topAlbums: data.topAlbums,
      topTracks: data.topTracks,
    });
    if (copy(alt)) setCopied(true);
  };

  const chartData = useMemo(() => activityData(data, period), [data, period]);
  const maxCount = Math.max(...chartData.map((d) => d.count), 1);
  const hasActivity = chartData.some((d) => d.count > 0);

  return (
    <Main withRightPane={false}>
      {/* Font keyframes / globals */}
      <style>{`
        @keyframes wrapped-fade-in {
          from { opacity: 0; transform: translateY(20px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        .wrapped-section {
          animation: wrapped-fade-in 0.5s ease both;
        }
        .wrapped-section:nth-child(1) { animation-delay: 0.05s; }
        .wrapped-section:nth-child(2) { animation-delay: 0.10s; }
        .wrapped-section:nth-child(3) { animation-delay: 0.15s; }
        .wrapped-section:nth-child(4) { animation-delay: 0.20s; }
        .wrapped-section:nth-child(5) { animation-delay: 0.25s; }
        .wrapped-section:nth-child(6) { animation-delay: 0.30s; }
        .wrapped-section:nth-child(7) { animation-delay: 0.35s; }
        .wrapped-section:nth-child(8) { animation-delay: 0.40s; }
        .wrapped-section:nth-child(9) { animation-delay: 0.45s; }
      `}</style>

      <div
        className="mt-[60px] mb-[120px] mx-auto px-4 sm:px-6"
        style={{ maxWidth: 900, fontFamily: "'Space Grotesk', sans-serif" }}
      >
        {/* ── Page header ── */}
        <div className="wrapped-section flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-10">
          <div>
            <p
              className="text-xs tracking-[0.25em] uppercase mb-2 font-bold"
              style={{
                color: "var(--color-text-muted)",
                fontFamily: "'Syne', sans-serif",
              }}
            >
              Rocksky
            </p>
            <h1
              className="text-5xl sm:text-6xl font-black leading-none"
              style={{
                background:
                  "linear-gradient(90deg, var(--color-primary) 0%, var(--color-purple) 50%, var(--color-blue) 100%)",
                WebkitBackgroundClip: "text",
                WebkitTextFillColor: "transparent",
              }}
            >
              Wrapped {title}
            </h1>
          </div>

          <div className="flex gap-2 flex-wrap mb-[20px]">
            <WrappedSelect
              ariaLabel="Wrapped period"
              value={period}
              options={WRAPPED_PERIODS}
              onChange={setPeriod}
            />
            {period === "year" && (
              <WrappedSelect
                ariaLabel="Wrapped year"
                value={year}
                options={YEARS}
                onChange={setYear}
              />
            )}
          </div>
        </div>

        {!profile && (
          <div
            className="wrapped-section rounded-2xl p-10 text-center"
            style={{
              background:
                "color-mix(in srgb, var(--color-text) 4%, transparent)",
              border:
                "1px solid color-mix(in srgb, var(--color-text) 8%, transparent)",
            }}
          >
            <p
              className="text-lg"
              style={{
                color: "var(--color-text-muted)",
                fontFamily: "'Syne', sans-serif",
              }}
            >
              Sign in to see your Wrapped
            </p>
          </div>
        )}

        {profile && isLoading && <WrappedSkeleton />}

        {profile && data && (
          <>
            {/* ── Hero stats ── */}
            <div
              className="wrapped-section rounded-3xl p-8 sm:p-10 mb-6 relative overflow-hidden"
              style={{
                background:
                  "linear-gradient(135deg, color-mix(in srgb, var(--color-background) 78%, var(--color-purple)) 0%, color-mix(in srgb, var(--color-background) 90%, var(--color-purple)) 60%, var(--color-background) 100%)",
                border:
                  "1px solid color-mix(in srgb, var(--color-text) 8%, transparent)",
              }}
            >
              {/* Glow blobs */}
              <div
                style={{
                  position: "absolute",
                  top: -80,
                  right: -80,
                  width: 320,
                  height: 320,
                  borderRadius: "50%",
                  background:
                    "radial-gradient(circle, color-mix(in srgb, var(--color-purple) 25%, transparent) 0%, transparent 70%)",
                  pointerEvents: "none",
                }}
              />
              <div
                style={{
                  position: "absolute",
                  bottom: -60,
                  left: -60,
                  width: 280,
                  height: 280,
                  borderRadius: "50%",
                  background:
                    "radial-gradient(circle, color-mix(in srgb, var(--color-primary) 20%, transparent) 0%, transparent 70%)",
                  pointerEvents: "none",
                }}
              />

              <div className="relative z-10 flex flex-col sm:flex-row sm:items-center gap-8">
                <div className="flex-1 text-center sm:text-left">
                  <SectionLabel>Total scrobbles</SectionLabel>
                  <p
                    className="font-black leading-none mb-2"
                    style={{
                      fontSize: "clamp(52px, 10vw, 88px)",
                      background:
                        "linear-gradient(90deg, var(--color-primary) 0%, var(--color-purple) 55%, var(--color-blue) 100%)",
                      WebkitBackgroundClip: "text",
                      WebkitTextFillColor: "transparent",
                    }}
                  >
                    {numberWithCommas(data.totalScrobbles)}
                  </p>
                  <p
                    style={{
                      color: "var(--color-text-muted)",
                      fontFamily: "'Syne', sans-serif",
                      fontSize: 15,
                    }}
                  >
                    {formatMinutes(data.totalListeningTimeMinutes)} of music in{" "}
                    {scope}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:min-w-[280px]">
                  <StatCard
                    icon={<IconMicrophone2 size={18} />}
                    label="New artists"
                    value={numberWithCommas(data.newArtistsCount)}
                    accent="var(--color-purple)"
                  />
                  <StatCard
                    icon={<IconFlame size={18} />}
                    label="Longest streak"
                    value={`${data.longestStreak}d`}
                    accent="var(--color-primary)"
                  />
                  {data.mostActiveHour !== undefined && (
                    <StatCard
                      icon={<IconClock size={18} />}
                      label="Peak hour"
                      value={formatHour(data.mostActiveHour)}
                      accent="var(--color-blue)"
                    />
                  )}
                  {data.mostActiveDay && (
                    <StatCard
                      icon={<IconCalendar size={18} />}
                      label="Best day"
                      value={
                        numberWithCommas(data.mostActiveDay.count) + " plays"
                      }
                      accent="var(--color-warning)"
                    />
                  )}
                </div>
              </div>
            </div>

            {/* ── Top Artists ── */}
            {data.topArtists.length > 0 && (
              <div className="wrapped-section mt-[50px] mb-6">
                <SectionLabel>Top Artists</SectionLabel>

                {/* #1 artist hero */}
                <MaybeLink uri={data.topArtists[0].uri}>
                  <div
                    className="rounded-3xl p-[16px] mb-3 relative overflow-hidden flex items-center gap-6"
                    style={{
                      background:
                        "linear-gradient(135deg, color-mix(in srgb, var(--color-purple) 20%, transparent) 0%, color-mix(in srgb, var(--color-primary) 10%, transparent) 100%)",
                      border:
                        "1px solid color-mix(in srgb, var(--color-purple) 25%, transparent)",
                    }}
                  >
                    {data.topArtists[0].picture && (
                      <div
                        style={{
                          position: "absolute",
                          inset: 0,
                          overflow: "hidden",
                          borderRadius: "inherit",
                          pointerEvents: "none",
                        }}
                      >
                        <img
                          src={data.topArtists[0].picture}
                          alt=""
                          style={{
                            width: "100%",
                            height: "100%",
                            objectFit: "cover",
                            opacity: 0.07,
                            filter: "blur(8px)",
                            transform: "scale(1.1)",
                          }}
                        />
                      </div>
                    )}
                    <div className="relative z-10 flex items-center gap-5 flex-1 min-w-0">
                      <ArtistAvatar artist={data.topArtists[0]} size={80} />
                      <div className="min-w-0 ms-[14px]">
                        <span
                          className="text-xs font-bold tracking-widest uppercase"
                          style={{
                            color: "var(--color-purple)",
                            fontFamily: "'Syne', sans-serif",
                          }}
                        >
                          #1 Artist
                        </span>
                        <p
                          className="text-3xl font-black text-[var(--color-text)] truncate m-[0px]"
                          style={{ fontFamily: "'Space Grotesk', sans-serif" }}
                        >
                          {data.topArtists[0].name}
                        </p>
                        <p
                          className="m-[0px]"
                          style={{
                            color: "var(--color-text-muted)",
                            fontFamily: "'Syne', sans-serif",
                            fontSize: 14,
                          }}
                        >
                          {numberWithCommas(data.topArtists[0].playCount)} plays
                        </p>
                      </div>
                    </div>
                  </div>
                </MaybeLink>

                {/* Remaining artists */}
                <div className="space-y-2">
                  {data.topArtists.slice(1).map((artist, i) => (
                    <MaybeLink key={artist.id} uri={artist.uri}>
                      <div
                        className="rounded-2xl px-[10px] py-[8px] flex items-center gap-4"
                        style={{
                          background:
                            "color-mix(in srgb, var(--color-text) 4%, transparent)",
                          border:
                            "1px solid color-mix(in srgb, var(--color-text) 7%, transparent)",
                        }}
                      >
                        <span
                          className="font-black text-base w-5 text-right flex-shrink-0 me-[8px]"
                          style={{ color: "var(--color-text-muted)" }}
                        >
                          {i + 2}
                        </span>
                        <ArtistAvatar artist={artist} size={44} />
                        <p
                          className="text-[var(--color-text)] font-semibold flex-1 truncate ms-[10px]"
                          style={{ fontFamily: "'Space Grotesk', sans-serif" }}
                        >
                          {artist.name}
                        </p>
                        <p
                          style={{
                            color: "var(--color-text-muted)",
                            fontSize: 13,
                            flexShrink: 0,
                            fontFamily: "'Syne', sans-serif",
                          }}
                        >
                          {numberWithCommas(artist.playCount)} plays
                        </p>
                      </div>
                    </MaybeLink>
                  ))}
                </div>
              </div>
            )}

            {/* ── Top Tracks ── */}
            {data.topTracks.length > 0 && (
              <div className="wrapped-section mt-[50px] mb-6">
                <SectionLabel>Top Tracks</SectionLabel>

                {/* #1 track hero */}
                <MaybeLink uri={data.topTracks[0].uri}>
                  <div
                    className="rounded-3xl p-[15px] mb-3 relative overflow-hidden flex items-center gap-5"
                    style={{
                      background:
                        "linear-gradient(135deg, color-mix(in srgb, var(--color-primary) 18%, transparent) 0%, color-mix(in srgb, var(--color-purple) 10%, transparent) 100%)",
                      border:
                        "1px solid color-mix(in srgb, var(--color-primary) 25%, transparent)",
                    }}
                  >
                    {data.topTracks[0].albumArt && (
                      <div
                        style={{
                          position: "absolute",
                          inset: 0,
                          overflow: "hidden",
                          borderRadius: "inherit",
                          pointerEvents: "none",
                        }}
                      >
                        <img
                          src={data.topTracks[0].albumArt}
                          alt=""
                          style={{
                            width: "100%",
                            height: "100%",
                            objectFit: "cover",
                            opacity: 0.07,
                            filter: "blur(10px)",
                            transform: "scale(1.1)",
                          }}
                        />
                      </div>
                    )}
                    <div className="relative z-10 flex items-center gap-5 flex-1 min-w-0">
                      <AlbumArt
                        src={data.topTracks[0].albumArt}
                        size={80}
                        alt={data.topTracks[0].title}
                      />
                      <div className="min-w-0 ms-[15px]">
                        <span
                          className="text-xs font-bold tracking-widest uppercase"
                          style={{
                            color: "var(--color-primary)",
                            fontFamily: "'Syne', sans-serif",
                          }}
                        >
                          #1 Track
                        </span>
                        <p
                          className="text-2xl font-black text-[var(--color-text)] truncate mt-0.5 m-[0px]"
                          style={{ fontFamily: "'Space Grotesk', sans-serif" }}
                        >
                          {data.topTracks[0].title}
                        </p>
                        <p
                          className="m-[0px]"
                          style={{
                            color: "var(--color-text-muted)",
                            fontSize: 14,
                            fontFamily: "'Syne', sans-serif",
                          }}
                        >
                          {data.topTracks[0].artist} ·{" "}
                          {numberWithCommas(data.topTracks[0].playCount)} plays
                        </p>
                      </div>
                    </div>
                  </div>
                </MaybeLink>

                <div className="space-y-2">
                  {data.topTracks.slice(1).map((track, i) => (
                    <MaybeLink key={track.id} uri={track.uri}>
                      <div
                        className="rounded-2xl px-[10px] py-[10px] flex items-center gap-4"
                        style={{
                          background:
                            "color-mix(in srgb, var(--color-text) 4%, transparent)",
                          border:
                            "1px solid color-mix(in srgb, var(--color-text) 7%, transparent)",
                        }}
                      >
                        <span
                          className="font-black text-base w-5 text-right flex-shrink-0 me-[10px]"
                          style={{ color: "var(--color-text-muted)" }}
                        >
                          {i + 2}
                        </span>
                        <AlbumArt
                          src={track.albumArt}
                          size={44}
                          alt={track.title}
                        />
                        <div className="flex-1 min-w-0 ms-[10px]">
                          <p
                            className="text-[var(--color-text)] font-semibold truncate m-[0px]"
                            style={{
                              fontFamily: "'Space Grotesk', sans-serif",
                            }}
                          >
                            {track.title}
                          </p>
                          <p
                            className="text-sm truncate m-[0px]"
                            style={{ color: "var(--color-text-muted)" }}
                          >
                            {track.artist}
                          </p>
                        </div>
                        <p
                          style={{
                            color: "var(--color-text-muted)",
                            fontSize: 13,
                            flexShrink: 0,
                            fontFamily: "'Syne', sans-serif",
                          }}
                        >
                          {numberWithCommas(track.playCount)} plays
                        </p>
                      </div>
                    </MaybeLink>
                  ))}
                </div>
              </div>
            )}

            {/* ── Top Albums ── */}
            {data.topAlbums.length > 0 && (
              <div className="wrapped-section mt-[50px] mb-6">
                <SectionLabel>Top Albums</SectionLabel>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
                  {data.topAlbums.slice(0, 6).map((album, i) => (
                    <MaybeLink key={album.id} uri={album.uri}>
                      <div
                        className="rounded-2xl overflow-hidden group cursor-pointer"
                        style={{
                          background:
                            "color-mix(in srgb, var(--color-text) 4%, transparent)",
                          border:
                            "1px solid color-mix(in srgb, var(--color-text) 7%, transparent)",
                        }}
                      >
                        {album.albumArt ? (
                          <img
                            src={album.albumArt}
                            alt={album.title}
                            className="w-full aspect-square object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        ) : (
                          <div className="w-full aspect-square bg-white/5 flex items-center justify-center">
                            <IconMusic
                              size={32}
                              color="var(--color-text-muted)"
                            />
                          </div>
                        )}
                        <div className="p-[10px]">
                          <span
                            className="text-xs font-bold"
                            style={{
                              color:
                                i === 0
                                  ? "var(--color-primary)"
                                  : "var(--color-text-muted)",
                            }}
                          >
                            #{i + 1}
                          </span>
                          <p
                            className="text-[var(--color-text)] text-sm font-semibold truncate m-[0px] mt-0.5"
                            style={{
                              fontFamily: "'Space Grotesk', sans-serif",
                            }}
                          >
                            {album.title}
                          </p>
                          <p
                            className="text-xs truncate m-[0px]"
                            style={{ color: "var(--color-text-muted)" }}
                          >
                            {album.artist}
                          </p>
                        </div>
                      </div>
                    </MaybeLink>
                  ))}
                </div>
              </div>
            )}

            {/* ── Activity ── */}
            {hasActivity && (
              <div
                className="wrapped-section rounded-3xl p-[15px] sm:p-8 mt-[50px] mb-6"
                style={{
                  background:
                    "color-mix(in srgb, var(--color-text) 4%, transparent)",
                  border:
                    "1px solid color-mix(in srgb, var(--color-text) 7%, transparent)",
                }}
              >
                <SectionLabel>{activityTitle(period, year)}</SectionLabel>
                <ResponsiveContainer width="100%" height={180}>
                  <BarChart
                    data={chartData}
                    barSize={chartData.length > 31 ? undefined : 18}
                  >
                    <XAxis
                      dataKey="label"
                      tick={{
                        fill: "var(--color-text-muted)",
                        fontSize: 11,
                        fontFamily: "'Syne', sans-serif",
                      }}
                      axisLine={false}
                      tickLine={false}
                      interval="preserveStartEnd"
                      minTickGap={12}
                    />
                    <YAxis hide />
                    <Tooltip
                      cursor={{
                        fill: "color-mix(in srgb, var(--color-text) 5%, transparent)",
                      }}
                      contentStyle={{
                        background: "var(--color-input-background)",
                        border:
                          "1px solid color-mix(in srgb, var(--color-purple) 40%, transparent)",
                        borderRadius: 10,
                        color: "var(--color-text)",
                        fontFamily: "'Space Grotesk', sans-serif",
                        fontSize: 13,
                      }}
                      itemStyle={{ color: "var(--color-text)" }}
                      labelStyle={{
                        color: "var(--color-text-muted)",
                        fontFamily: "'Syne', sans-serif",
                      }}
                      formatter={(v: number) => [
                        `${numberWithCommas(v)} plays`,
                        "",
                      ]}
                    />
                    <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                      {chartData.map((entry, index) => (
                        <Cell
                          key={index}
                          fill={
                            entry.count === maxCount
                              ? "url(#barGradient)"
                              : "color-mix(in srgb, var(--color-purple) 35%, transparent)"
                          }
                        />
                      ))}
                    </Bar>
                    <defs>
                      <linearGradient
                        id="barGradient"
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                      >
                        <stop
                          offset="0%"
                          style={{ stopColor: "var(--color-primary)" }}
                        />
                        <stop
                          offset="100%"
                          style={{ stopColor: "var(--color-purple)" }}
                        />
                      </linearGradient>
                    </defs>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}

            {/* ── Top Genres ── */}
            {data.topGenres.length > 0 && (
              <div className="wrapped-section mt-[50px] mb-[20px]">
                <SectionLabel>Top Genres</SectionLabel>
                <div className="flex flex-wrap gap-3">
                  {data.topGenres.map((g, i) => (
                    <div
                      key={g.genre}
                      className="rounded-full px-[10px] py-2.5 flex items-center gap-2 me-[10px] pb-[3px]"
                      style={{
                        background: `${GENRE_COLORS[i % GENRE_COLORS.length]}22`,
                        border: `1px solid ${GENRE_COLORS[i % GENRE_COLORS.length]}55`,
                      }}
                    >
                      <span
                        className="font-bold me-[3px]"
                        style={{
                          color: GENRE_COLORS[i % GENRE_COLORS.length],
                          fontSize: 14,
                          fontFamily: "'Space Grotesk', sans-serif",
                        }}
                      >
                        {g.genre}
                      </span>
                      <span
                        style={{
                          color: "var(--color-text-muted)",
                          fontSize: 12,
                          fontFamily: "'Syne', sans-serif",
                        }}
                      >
                        {numberWithCommas(g.count)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ── First & Last scrobble ── */}
            {(data.firstScrobble || data.lastScrobble) && (
              <div className="wrapped-section grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6">
                {data.firstScrobble && (
                  <MaybeLink uri={data.firstScrobble.trackUri}>
                    <div
                      className="rounded-2xl p-[15px]"
                      style={{
                        background:
                          "color-mix(in srgb, var(--color-text) 4%, transparent)",
                        border:
                          "1px solid color-mix(in srgb, var(--color-text) 7%, transparent)",
                      }}
                    >
                      <div className="flex items-center gap-2 mb-3">
                        <div className="mr-[5px]">
                          <IconSparkles
                            size={14}
                            color="var(--color-warning)"
                          />
                        </div>
                        <SectionLabel>First scrobble of {scope}</SectionLabel>
                      </div>
                      <p
                        className="text-[var(--color-text)] font-bold truncate"
                        style={{
                          fontFamily: "'Space Grotesk', sans-serif",
                          margin: 0,
                        }}
                      >
                        {data.firstScrobble.trackTitle}
                      </p>
                      <p
                        className="text-sm truncate mt-0.5"
                        style={{
                          color: "var(--color-text-muted)",
                          margin: 0,
                          marginTop: 5,
                        }}
                      >
                        {data.firstScrobble.artistName}
                      </p>
                      <p
                        className="text-xs mt-2"
                        style={{
                          color: "var(--color-text-muted)",
                          fontFamily: "'Syne', sans-serif",
                          margin: 0,
                          marginTop: 5,
                        }}
                      >
                        {formatDate(data.firstScrobble.timestamp)}
                      </p>
                    </div>
                  </MaybeLink>
                )}
                {data.lastScrobble && (
                  <MaybeLink uri={data.lastScrobble.trackUri}>
                    <div
                      className="rounded-2xl p-[15px]"
                      style={{
                        background:
                          "color-mix(in srgb, var(--color-text) 4%, transparent)",
                        border:
                          "1px solid color-mix(in srgb, var(--color-text) 7%, transparent)",
                      }}
                    >
                      <div className="flex items-center gap-2 mb-3">
                        <div className="mr-[5px]">
                          <IconSparkles size={14} color="var(--color-purple)" />
                        </div>
                        <SectionLabel>Last scrobble of {scope}</SectionLabel>
                      </div>
                      <p
                        className="text-[var(--color-text)] font-bold truncate"
                        style={{
                          fontFamily: "'Space Grotesk', sans-serif",
                          margin: 0,
                        }}
                      >
                        {data.lastScrobble.trackTitle}
                      </p>
                      <p
                        className="text-sm truncate m-[0px]"
                        style={{
                          color: "var(--color-text-muted)",
                          margin: 0,
                          marginTop: 5,
                        }}
                      >
                        {data.lastScrobble.artistName}
                      </p>
                      <p
                        className="text-xs mt-2"
                        style={{
                          color: "var(--color-text-muted)",
                          fontFamily: "'Syne', sans-serif",
                          margin: 0,
                          marginTop: 5,
                        }}
                      >
                        {formatDate(data.lastScrobble.timestamp)}
                      </p>
                    </div>
                  </MaybeLink>
                )}
              </div>
            )}

            {/* ── Share card ── */}
            <div
              className="wrapped-section rounded-3xl p-[18px] sm:p-8"
              style={{
                background:
                  "color-mix(in srgb, var(--color-text) 4%, transparent)",
                border:
                  "1px solid color-mix(in srgb, var(--color-text) 7%, transparent)",
              }}
            >
              <SectionLabel>Share your Wrapped</SectionLabel>
              <p
                className="text-sm mb-6"
                style={{
                  color: "var(--color-text-muted)",
                  fontFamily: "'Syne', sans-serif",
                }}
              >
                Download your Wrapped card and share it anywhere.
              </p>

              <div className="flex flex-col items-center gap-6">
                {/* Card preview — visual only, no ref, inside CSS scale */}
                <div
                  className="overflow-hidden rounded-2xl"
                  style={{
                    width: SHARE_CARD_WIDTH * 0.6,
                    maxWidth: "100%",
                    height: SHARE_CARD_HEIGHT * 0.6,
                  }}
                >
                  <div
                    style={{
                      transform: "scale(0.6)",
                      transformOrigin: "top left",
                      width: SHARE_CARD_WIDTH,
                      height: SHARE_CARD_HEIGHT,
                    }}
                  >
                    <ShareCard
                      title={title}
                      handle={profile.handle}
                      displayName={profile.displayName || profile.handle}
                      avatar={profile.avatar}
                      totalScrobbles={data.totalScrobbles}
                      totalListeningTimeMinutes={data.totalListeningTimeMinutes}
                      topArtists={data.topArtists}
                      topAlbums={data.topAlbums}
                      topTracks={data.topTracks}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    onClick={handleDownload}
                    disabled={downloading}
                    className="flex items-center gap-2 px-6 py-3 rounded-full font-bold text-[var(--color-on-primary)] transition-opacity"
                    style={{
                      background:
                        "linear-gradient(135deg, var(--color-primary), var(--color-purple))",
                      opacity: downloading ? 0.6 : 1,
                      cursor: downloading ? "not-allowed" : "pointer",
                      border: "none",
                      fontFamily: "'Space Grotesk', sans-serif",
                      fontSize: 15,
                    }}
                  >
                    <IconDownload size={18} />
                    {downloading ? "Generating…" : "Download Card"}
                  </button>

                  <button
                    onClick={handleCopyAltText}
                    title="Copy the alt text describing this card"
                    className="flex items-center gap-2 px-6 py-3 rounded-full font-bold text-[var(--color-text)] transition-opacity hover:opacity-80"
                    style={{
                      background: "var(--color-default-button)",
                      border: "1px solid var(--color-border)",
                      cursor: "pointer",
                      fontFamily: "'Space Grotesk', sans-serif",
                      fontSize: 15,
                    }}
                  >
                    {copied ? <IconCheck size={18} /> : <IconCopy size={18} />}
                    {copied ? "Copied!" : "Copy Alt Text"}
                  </button>
                </div>
              </div>
            </div>

            {/* Off-screen full-size card — used only for html-to-image capture */}
            <div
              style={{
                position: "fixed",
                left: "-9999px",
                top: 0,
                pointerEvents: "none",
                zIndex: -1,
              }}
            >
              <ShareCard
                cardRef={shareCardRef}
                title={title}
                handle={profile.handle}
                displayName={profile.displayName || profile.handle}
                avatar={profile.avatar}
                totalScrobbles={data.totalScrobbles}
                totalListeningTimeMinutes={data.totalListeningTimeMinutes}
                topArtists={data.topArtists}
                topAlbums={data.topAlbums}
                topTracks={data.topTracks}
                resolvedImages={resolvedImages}
              />
            </div>
          </>
        )}
      </div>
    </Main>
  );
}
