import styled from "@emotion/styled";
import {
  IconHeart,
  IconHeartFilled,
  IconPlayerPause,
  IconPlayerSkipBack,
  IconPlayerSkipForward,
  IconSearch,
} from "@tabler/icons-react";
import type { CSSProperties } from "react";
import { TOKENS, type Theme } from "../../../../themes";

// A slice of the app rendered with the draft's variables set inline on the
// wrapper, so the rest of the page keeps the real theme. Every colour below
// goes through the same `var(--…)` the real components use. The rows show the
// signed-in listener's own recent scrobbles when they are available, so the
// covers are real album art rather than placeholders.

export type PreviewTrack = {
  title: string;
  artist: string;
  cover?: string;
  /// Milliseconds.
  duration: number;
  genre?: string | null;
  liked?: boolean;
};

const Frame = styled.div`
  border-radius: 14px;
  overflow: hidden;
  border: 1px solid var(--color-border);
  background: var(--color-background);
  color: var(--color-text);
  font-family: RockfordSansRegular;
  display: flex;
  flex-direction: column;
  min-height: 560px;
`;

const Bar = styled.div`
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 14px 18px;
  border-bottom: 1px solid var(--color-border);
`;

const Logo = styled.span`
  font-family: RockfordSansMedium;
  color: var(--color-primary);
  letter-spacing: 0.02em;
`;

const NavLink = styled.span<{ $active?: boolean }>`
  font-size: 0.85rem;
  color: ${({ $active }) =>
    $active ? "var(--color-text)" : "var(--color-text-muted)"};
`;

const Search = styled.div`
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 12px;
  height: 34px;
  min-width: 180px;
  border-radius: 10px;
  background: var(--color-input-background);
  color: var(--color-placeholder);
  font-size: 0.8rem;
`;

const Avatar = styled.span<{ $src?: string }>`
  width: 30px;
  height: 30px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--color-avatar-background);
  ${({ $src }) =>
    $src ? `background-image: url("${$src}"); background-size: cover;` : ""}
  color: var(--color-on-primary);
  font-size: 0.75rem;
  font-family: RockfordSansMedium;
  flex-shrink: 0;
`;

const Body = styled.div`
  padding: 18px;
  display: grid;
  gap: 18px;
  flex: 1;
`;

const Heading = styled.h3`
  margin: 0 0 10px;
  font-family: RockfordSansMedium;
  font-size: 1rem;
`;

const Row = styled.div<{ $hover?: boolean }>`
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 10px;
  border-radius: 10px;
  background: ${({ $hover }) =>
    $hover ? "var(--color-menu-hover)" : "transparent"};
`;

const Cover = styled.span<{ $color: string; $src?: string }>`
  width: 40px;
  height: 40px;
  border-radius: 6px;
  flex-shrink: 0;
  background: ${({ $src, $color }) =>
    $src
      ? `url("${$src}") center / cover no-repeat, var(--color-input-background)`
      : `linear-gradient(135deg, ${$color}, color-mix(in srgb, ${$color} 40%, var(--color-background)))`};
`;

const Meta = styled.div`
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
`;

const Title = styled.span`
  font-size: 0.9rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

const Muted = styled.span`
  font-size: 0.78rem;
  color: var(--color-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

const Genre = styled.span`
  font-size: 0.7rem;
  padding: 2px 8px;
  border-radius: 999px;
  color: var(--color-genre);
  border: 1px solid color-mix(in srgb, var(--color-genre) 40%, transparent);
  white-space: nowrap;
`;

const Buttons = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
`;

const Button = styled.span<{ $kind: "primary" | "default" | "danger" }>`
  font-family: RockfordSansMedium;
  font-size: 0.8rem;
  padding: 8px 16px;
  border-radius: 10px;
  background: ${({ $kind }) =>
    $kind === "primary"
      ? "var(--color-primary)"
      : $kind === "danger"
        ? "var(--color-danger)"
        : "var(--color-default-button)"};
  color: ${({ $kind }) =>
    $kind === "default" ? "var(--color-text)" : "var(--color-on-primary)"};
`;

const Badge = styled.span<{ $color: string }>`
  font-size: 0.72rem;
  padding: 3px 9px;
  border-radius: 999px;
  color: ${({ $color }) => $color};
  background: color-mix(in srgb, ${({ $color }) => $color} 14%, transparent);
`;

const Input = styled.div`
  display: flex;
  align-items: center;
  height: 38px;
  padding: 0 12px;
  border-radius: 10px;
  background: var(--color-input-background);
  color: var(--color-placeholder);
  font-size: 0.85rem;
`;

const Skeleton = styled.span<{ $w: string }>`
  display: block;
  height: 10px;
  width: ${({ $w }) => $w};
  border-radius: 5px;
  background: linear-gradient(
    90deg,
    var(--color-skeleton-background),
    var(--color-skeleton-foreground),
    var(--color-skeleton-background)
  );
`;

const Chart = styled.div`
  display: flex;
  align-items: flex-end;
  gap: 6px;
  height: 56px;
`;

const Column = styled.span<{ $h: number; $accent?: boolean }>`
  flex: 1;
  height: ${({ $h }) => $h}%;
  border-radius: 4px 4px 0 0;
  background: ${({ $accent }) =>
    $accent ? "var(--color-primary)" : "var(--color-bar)"};
`;

const Player = styled.div`
  margin-top: auto;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 12px 16px;
  border-top: 1px solid var(--color-border);
  background: color-mix(in srgb, var(--color-background) 80%, transparent);
`;

const Round = styled.span<{ $primary?: boolean }>`
  width: 34px;
  height: 34px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  background: ${({ $primary }) =>
    $primary ? "var(--color-play-button)" : "transparent"};
  color: ${({ $primary }) =>
    $primary ? "var(--color-button-text)" : "var(--color-text)"};
`;

const Progress = styled.div`
  flex: 1;
  min-width: 60px;
  height: 4px;
  border-radius: 2px;
  background: color-mix(in srgb, var(--color-text) 22%, transparent);
  position: relative;
  &::after {
    content: "";
    position: absolute;
    inset: 0 62% 0 0;
    border-radius: 2px;
    background: var(--color-primary);
  }
`;

const Toggle = styled.span<{ $on: boolean }>`
  width: 38px;
  height: 22px;
  border-radius: 11px;
  position: relative;
  background: ${({ $on }) =>
    $on ? "var(--color-primary)" : "var(--color-toggle-track)"};
  &::after {
    content: "";
    position: absolute;
    top: 3px;
    left: ${({ $on }) => ($on ? "19px" : "3px")};
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: var(--color-on-primary);
  }
`;

const FALLBACK: PreviewTrack[] = [
  {
    title: "Wreckage",
    artist: "Gorgon City, Julia Church",
    duration: 232_000,
    genre: "house",
    liked: true,
  },
  {
    title: "A Lot Like Heaven",
    artist: "Gorgon City, Julia Church",
    duration: 211_000,
    genre: "house",
  },
  {
    title: "Remember The Days",
    artist: "Gorgon City, Selah Sol",
    duration: 224_000,
    genre: "house",
  },
];

const PLACEHOLDER_COLORS = [
  "var(--color-primary)",
  "var(--color-purple)",
  "var(--color-blue)",
];

function formatTime(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export function Preview({
  theme,
  tracks,
  avatar,
  initials = "ts",
}: {
  theme: Theme;
  tracks?: PreviewTrack[];
  avatar?: string;
  initials?: string;
}) {
  const vars: Record<string, string> = {};
  for (const token of TOKENS) vars[token] = theme.colors[token];
  const rows = tracks && tracks.length > 0 ? tracks.slice(0, 3) : FALLBACK;
  const playing = rows[0];
  return (
    <Frame
      className={theme.base === "dark" ? "dark" : undefined}
      style={{ ...(vars as CSSProperties), colorScheme: theme.base }}
      aria-label="Theme preview"
    >
      <Bar>
        <Logo>rocksky</Logo>
        <NavLink $active>Home</NavLink>
        <NavLink>Library</NavLink>
        <NavLink>Charts</NavLink>
        <Search>
          <IconSearch size={14} /> Search…
        </Search>
        <Avatar $src={avatar}>{avatar ? "" : initials}</Avatar>
      </Bar>
      <Body>
        <div>
          <Heading>Recent scrobbles</Heading>
          {rows.map((track, index) => (
            <Row key={`${track.title}-${index}`} $hover={index === 1}>
              <Cover
                $color={PLACEHOLDER_COLORS[index % PLACEHOLDER_COLORS.length]}
                $src={track.cover}
              />
              <Meta>
                <Title>{track.title}</Title>
                <Muted>{track.artist}</Muted>
              </Meta>
              {track.genre && <Genre>{track.genre}</Genre>}
              <Muted>{formatTime(track.duration)}</Muted>
              {track.liked ? (
                <IconHeartFilled size={16} color="var(--color-pink)" />
              ) : (
                <IconHeart size={16} color="var(--color-text-muted)" />
              )}
            </Row>
          ))}
        </div>
        <div>
          <Heading>Controls</Heading>
          <Buttons>
            <Button $kind="primary">Follow</Button>
            <Button $kind="default">Share</Button>
            <Button $kind="danger">Delete</Button>
            <Toggle $on />
            <Toggle $on={false} />
          </Buttons>
        </div>
        <div style={{ display: "grid", gap: 10 }}>
          <Input>Search your library…</Input>
          <Buttons>
            <Badge $color="var(--color-success)">3 uploaded</Badge>
            <Badge $color="var(--color-warning)">1 pending</Badge>
            <Badge $color="var(--color-danger)">1 rejected</Badge>
            <Badge $color="var(--color-blue)">FLAC</Badge>
          </Buttons>
          <div style={{ display: "grid", gap: 6 }}>
            <Skeleton $w="70%" />
            <Skeleton $w="45%" />
          </div>
          <Chart>
            {[30, 55, 40, 75, 60, 90, 50].map((h, i) => (
              <Column key={`${h}-${i}`} $h={h} $accent={i === 5} />
            ))}
          </Chart>
        </div>
      </Body>
      <Player>
        <Cover $color="var(--color-primary)" $src={playing.cover} />
        <Meta>
          <Title>{playing.title}</Title>
          <Muted>{playing.artist}</Muted>
        </Meta>
        <Round>
          <IconPlayerSkipBack size={16} />
        </Round>
        <Round $primary>
          <IconPlayerPause size={16} />
        </Round>
        <Round>
          <IconPlayerSkipForward size={16} />
        </Round>
        <Progress />
        <Muted>{formatTime(playing.duration * 0.38)}</Muted>
      </Player>
    </Frame>
  );
}
