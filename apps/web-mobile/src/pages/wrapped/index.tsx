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
import copy from "copy-to-clipboard";
import { useAtomValue } from "jotai";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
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
		month: "short",
		day: "numeric",
		year: "numeric",
	});
}

/** at://did:plc:.../app.rocksky.song/3xyz → /did:plc:.../song/3xyz */
function toLocalRoute(uri?: string | null): string | null {
	if (!uri) return null;
	const tail = uri.split("at://")[1]?.replace("app.rocksky.", "");
	return tail ? `/${tail}` : null;
}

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

function n(num: number): string {
	return num.toLocaleString("en-US");
}

// ─── Share Card (PNG capture target) ─────────────────────────────────────────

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
				color: "color-mix(in srgb, var(--color-text) 35%, transparent)",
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

	return (
		<div
			ref={cardRef}
			style={{
				width: SHARE_CARD_WIDTH,
				height: SHARE_CARD_HEIGHT,
				background: "var(--color-background)",
				fontFamily: "'Space Grotesk', sans-serif",
				position: "relative",
				overflow: "hidden",
				flexShrink: 0,
			}}
		>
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
								color: "color-mix(in srgb, var(--color-text) 45%, transparent)",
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
						{avatar && !avatar.endsWith("/@jpeg") && (
							<img
								src={r(avatar)}
								style={{
									width: 40,
									height: 40,
									borderRadius: "50%",
									objectFit: "cover",
								}}
							/>
						)}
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
									color:
										"color-mix(in srgb, var(--color-text) 45%, transparent)",
									fontSize: 12,
									margin: 0,
								}}
							>
								@{handle}
							</p>
						</div>
					</div>
				</div>

				<div style={{ textAlign: "center" }}>
					<p
						style={{
							color: "color-mix(in srgb, var(--color-text) 35%, transparent)",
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
						{n(totalScrobbles)}
					</p>
					<p
						style={{
							color: "color-mix(in srgb, var(--color-text) 45%, transparent)",
							fontSize: 14,
							margin: "6px 0 0",
							fontFamily: "'Syne', sans-serif",
						}}
					>
						{formatMinutes(totalListeningTimeMinutes)} of music
					</p>
				</div>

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
											color:
												"color-mix(in srgb, var(--color-text) 40%, transparent)",
											fontSize: 12,
											flexShrink: 0,
										}}
									>
										{n(a.playCount)} plays
									</span>
								</div>
							))}
						</div>
					</div>
				)}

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
												color:
													"color-mix(in srgb, var(--color-text) 50%, transparent)",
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
											color:
												"color-mix(in srgb, var(--color-text) 35%, transparent)",
											fontSize: 12,
											flexShrink: 0,
										}}
									>
										{n(t.playCount)} plays
									</span>
								</div>
							))}
						</div>
					</div>
				)}

				<p
					style={{
						color: "color-mix(in srgb, var(--color-text) 25%, transparent)",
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

// ─── Helpers ──────────────────────────────────────────────────────────────────

function SectionLabel({ children }: { children: React.ReactNode }) {
	return (
		<p
			className="text-[10px] tracking-[0.22em] uppercase font-bold mb-3 m-0"
			style={{
				color: "color-mix(in srgb, var(--color-text) 40%, transparent)",
				fontFamily: "'Syne', sans-serif",
			}}
		>
			{children}
		</p>
	);
}

function Card({
	children,
	className = "",
}: {
	children: React.ReactNode;
	className?: string;
}) {
	return (
		<div
			className={`rounded-2xl p-4 ${className}`}
			style={{
				background: "color-mix(in srgb, var(--color-text) 5%, transparent)",
				border:
					"1px solid color-mix(in srgb, var(--color-text) 8%, transparent)",
			}}
		>
			{children}
		</div>
	);
}

function StatPill({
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
			className="rounded-2xl p-4 flex flex-col gap-2"
			style={{
				background: "color-mix(in srgb, var(--color-text) 5%, transparent)",
				border:
					"1px solid color-mix(in srgb, var(--color-text) 8%, transparent)",
			}}
		>
			<div
				className="w-8 h-8 rounded-xl flex items-center justify-center"
				style={{ background: `${accent}22` }}
			>
				<span style={{ color: accent }}>{icon}</span>
			</div>
			<p
				className="text-xl font-black leading-tight m-0"
				style={{
					color: "var(--color-text)",
					fontFamily: "'Space Grotesk', sans-serif",
				}}
			>
				{value}
			</p>
			<p
				className="text-xs m-0"
				style={{
					color: "color-mix(in srgb, var(--color-text) 45%, transparent)",
					fontFamily: "'Syne', sans-serif",
				}}
			>
				{label}
			</p>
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
		<Main>
			{/* Off-screen card for html-to-image capture */}
			{profile && data && (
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
			)}

			<div className="px-4 pt-4 pb-28">
				{/* Header */}
				<div className="mb-6">
					<p
						className="text-xs tracking-[0.22em] uppercase font-bold m-0 mb-1"
						style={{
							color: "color-mix(in srgb, var(--color-text) 40%, transparent)",
							fontFamily: "'Syne', sans-serif",
						}}
					>
						Rocksky
					</p>
					<h1
						className="text-4xl font-black leading-none m-0"
						style={{
							background:
								"linear-gradient(90deg, var(--color-primary) 0%, var(--color-purple) 50%, var(--color-blue) 100%)",
							WebkitBackgroundClip: "text",
							WebkitTextFillColor: "transparent",
							fontFamily: "'Space Grotesk', sans-serif",
						}}
					>
						Wrapped {title}
					</h1>
				</div>

				<div className="flex gap-2 flex-wrap mb-6">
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

				{!profile && (
					<Card>
						<p
							className="text-center m-0"
							style={{
								color: "color-mix(in srgb, var(--color-text) 50%, transparent)",
								fontFamily: "'Syne', sans-serif",
							}}
						>
							Sign in to see your Wrapped
						</p>
					</Card>
				)}

				{profile && isLoading && (
					<div className="space-y-4 animate-pulse">
						{/* Hero stats */}
						<div
							className="rounded-3xl h-32"
							style={{
								background:
									"color-mix(in srgb, var(--color-text) 5%, transparent)",
							}}
						/>
						{/* Top Artists */}
						<div className="space-y-2">
							<div
								className="h-3 w-28 rounded-full"
								style={{
									background:
										"color-mix(in srgb, var(--color-text) 8%, transparent)",
								}}
							/>
							<div
								className="rounded-2xl h-20"
								style={{
									background:
										"color-mix(in srgb, var(--color-text) 5%, transparent)",
								}}
							/>
							{[...Array(3)].map((_, i) => (
								<div
									key={i}
									className="rounded-xl h-12"
									style={{
										background:
											"color-mix(in srgb, var(--color-text) 4%, transparent)",
									}}
								/>
							))}
						</div>
						{/* Top Tracks */}
						<div className="space-y-2">
							<div
								className="h-3 w-28 rounded-full"
								style={{
									background:
										"color-mix(in srgb, var(--color-text) 8%, transparent)",
								}}
							/>
							<div
								className="rounded-2xl h-20"
								style={{
									background:
										"color-mix(in srgb, var(--color-text) 5%, transparent)",
								}}
							/>
							{[...Array(3)].map((_, i) => (
								<div
									key={i}
									className="rounded-xl h-12"
									style={{
										background:
											"color-mix(in srgb, var(--color-text) 4%, transparent)",
									}}
								/>
							))}
						</div>
						{/* Top Albums (3-col) */}
						<div className="space-y-2">
							<div
								className="h-3 w-28 rounded-full"
								style={{
									background:
										"color-mix(in srgb, var(--color-text) 8%, transparent)",
								}}
							/>
							<div className="grid grid-cols-3 gap-2">
								{[...Array(3)].map((_, i) => (
									<div
										key={i}
										className="rounded-xl aspect-square"
										style={{
											background:
												"color-mix(in srgb, var(--color-text) 4%, transparent)",
										}}
									/>
								))}
							</div>
						</div>
					</div>
				)}

				{profile && data && (
					<div className="space-y-4">
						{/* Hero stats */}
						<div
							className="rounded-3xl p-5 relative overflow-hidden"
							style={{
								background:
									"linear-gradient(135deg, color-mix(in srgb, var(--color-background) 78%, var(--color-purple)) 0%, color-mix(in srgb, var(--color-background) 90%, var(--color-purple)) 60%, var(--color-background) 100%)",
								border:
									"1px solid color-mix(in srgb, var(--color-text) 8%, transparent)",
							}}
						>
							<div
								style={{
									position: "absolute",
									top: -60,
									right: -60,
									width: 240,
									height: 240,
									borderRadius: "50%",
									background:
										"radial-gradient(circle, color-mix(in srgb, var(--color-purple) 25%, transparent) 0%, transparent 70%)",
									pointerEvents: "none",
								}}
							/>
							<div
								style={{
									position: "absolute",
									bottom: -40,
									left: -40,
									width: 200,
									height: 200,
									borderRadius: "50%",
									background:
										"radial-gradient(circle, color-mix(in srgb, var(--color-primary) 20%, transparent) 0%, transparent 70%)",
									pointerEvents: "none",
								}}
							/>

							<div className="relative z-10 text-center mb-5">
								<SectionLabel>Total scrobbles</SectionLabel>
								<p
									className="font-black leading-none m-0 mb-1"
									style={{
										fontSize: "clamp(48px, 18vw, 80px)",
										background:
											"linear-gradient(90deg, var(--color-primary) 0%, var(--color-purple) 55%, var(--color-blue) 100%)",
										WebkitBackgroundClip: "text",
										WebkitTextFillColor: "transparent",
										fontFamily: "'Space Grotesk', sans-serif",
									}}
								>
									{n(data.totalScrobbles)}
								</p>
								<p
									className="m-0 text-sm"
									style={{
										color:
											"color-mix(in srgb, var(--color-text) 50%, transparent)",
										fontFamily: "'Syne', sans-serif",
									}}
								>
									{formatMinutes(data.totalListeningTimeMinutes)} of music in{" "}
									{scope}
								</p>
							</div>

							<div className="relative z-10 grid grid-cols-2 gap-3">
								<StatPill
									icon={<IconMicrophone2 size={16} />}
									label="New artists"
									value={n(data.newArtistsCount)}
									accent="var(--color-purple)"
								/>
								<StatPill
									icon={<IconFlame size={16} />}
									label="Longest streak"
									value={`${data.longestStreak}d`}
									accent="var(--color-primary)"
								/>
								{data.mostActiveHour !== undefined && (
									<StatPill
										icon={<IconClock size={16} />}
										label="Peak hour"
										value={formatHour(data.mostActiveHour)}
										accent="var(--color-blue)"
									/>
								)}
								{data.mostActiveDay && (
									<StatPill
										icon={<IconCalendar size={16} />}
										label="Best day"
										value={`${n(data.mostActiveDay.count)} plays`}
										accent="var(--color-warning)"
									/>
								)}
							</div>
						</div>

						{/* Top Artists */}
						{data.topArtists.length > 0 && (
							<div>
								<SectionLabel>Top Artists</SectionLabel>

								{/* #1 hero */}
								<MaybeLink uri={data.topArtists[0].uri}>
									<div
										className="rounded-2xl p-4 mb-2 relative overflow-hidden flex items-center gap-4"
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
										<div className="relative z-10 flex items-center gap-4 flex-1 min-w-0">
											<div
												className="w-16 h-16 rounded-full overflow-hidden shrink-0"
												style={{
													background:
														"color-mix(in srgb, var(--color-text) 10%, transparent)",
												}}
											>
												{data.topArtists[0].picture ? (
													<img
														src={data.topArtists[0].picture}
														alt={data.topArtists[0].name}
														className="w-full h-full object-cover"
													/>
												) : (
													<div className="w-full h-full flex items-center justify-center">
														<IconUser
															size={28}
															color="color-mix(in srgb, var(--color-text) 40%, transparent)"
														/>
													</div>
												)}
											</div>
											<div className="min-w-0">
												<span
													className="text-[10px] font-bold tracking-widest uppercase"
													style={{
														color: "var(--color-purple)",
														fontFamily: "'Syne', sans-serif",
													}}
												>
													#1 Artist
												</span>
												<p
													className="text-xl font-black text-[var(--color-text)] truncate m-0"
													style={{ fontFamily: "'Space Grotesk', sans-serif" }}
												>
													{data.topArtists[0].name}
												</p>
												<p
													className="text-sm m-0"
													style={{
														color:
															"color-mix(in srgb, var(--color-text) 50%, transparent)",
													}}
												>
													{n(data.topArtists[0].playCount)} plays
												</p>
											</div>
										</div>
									</div>
								</MaybeLink>

								<div className="space-y-1.5">
									{data.topArtists.slice(1).map((artist, i) => (
										<MaybeLink key={artist.id} uri={artist.uri}>
											<div
												className="rounded-xl px-3 py-2.5 flex items-center gap-3"
												style={{
													background:
														"color-mix(in srgb, var(--color-text) 4%, transparent)",
													border:
														"1px solid color-mix(in srgb, var(--color-text) 7%, transparent)",
												}}
											>
												<span
													className="font-black text-sm w-5 text-right shrink-0"
													style={{
														color:
															"color-mix(in srgb, var(--color-text) 25%, transparent)",
													}}
												>
													{i + 2}
												</span>
												<div
													className="w-10 h-10 rounded-full overflow-hidden shrink-0"
													style={{
														background:
															"color-mix(in srgb, var(--color-text) 8%, transparent)",
													}}
												>
													{artist.picture ? (
														<img
															src={artist.picture}
															alt={artist.name}
															className="w-full h-full object-cover"
														/>
													) : (
														<div className="w-full h-full flex items-center justify-center">
															<IconUser
																size={18}
																color="color-mix(in srgb, var(--color-text) 30%, transparent)"
															/>
														</div>
													)}
												</div>
												<p
													className="text-[var(--color-text)] font-semibold flex-1 truncate text-sm m-0"
													style={{ fontFamily: "'Space Grotesk', sans-serif" }}
												>
													{artist.name}
												</p>
												<p
													className="text-xs shrink-0 m-0"
													style={{
														color:
															"color-mix(in srgb, var(--color-text) 40%, transparent)",
													}}
												>
													{n(artist.playCount)}
												</p>
											</div>
										</MaybeLink>
									))}
								</div>
							</div>
						)}

						{/* Top Tracks */}
						{data.topTracks.length > 0 && (
							<div>
								<SectionLabel>Top Tracks</SectionLabel>

								{/* #1 hero */}
								<MaybeLink uri={data.topTracks[0].uri}>
									<div
										className="rounded-2xl p-4 mb-2 relative overflow-hidden flex items-center gap-4"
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
										<div className="relative z-10 flex items-center gap-4 flex-1 min-w-0">
											<div
												className="w-16 h-16 rounded-xl overflow-hidden shrink-0"
												style={{
													background:
														"color-mix(in srgb, var(--color-text) 10%, transparent)",
												}}
											>
												{data.topTracks[0].albumArt ? (
													<img
														src={data.topTracks[0].albumArt}
														alt={data.topTracks[0].title}
														className="w-full h-full object-cover"
													/>
												) : (
													<div className="w-full h-full flex items-center justify-center">
														<IconMusic
															size={28}
															color="color-mix(in srgb, var(--color-text) 40%, transparent)"
														/>
													</div>
												)}
											</div>
											<div className="min-w-0">
												<span
													className="text-[10px] font-bold tracking-widest uppercase"
													style={{
														color: "var(--color-primary)",
														fontFamily: "'Syne', sans-serif",
													}}
												>
													#1 Track
												</span>
												<p
													className="text-xl font-black text-[var(--color-text)] truncate m-0"
													style={{ fontFamily: "'Space Grotesk', sans-serif" }}
												>
													{data.topTracks[0].title}
												</p>
												<p
													className="text-sm m-0"
													style={{
														color:
															"color-mix(in srgb, var(--color-text) 50%, transparent)",
													}}
												>
													{data.topTracks[0].artist} ·{" "}
													{n(data.topTracks[0].playCount)} plays
												</p>
											</div>
										</div>
									</div>
								</MaybeLink>

								<div className="space-y-1.5">
									{data.topTracks.slice(1).map((track, i) => (
										<MaybeLink key={track.id} uri={track.uri}>
											<div
												className="rounded-xl px-3 py-2.5 flex items-center gap-3"
												style={{
													background:
														"color-mix(in srgb, var(--color-text) 4%, transparent)",
													border:
														"1px solid color-mix(in srgb, var(--color-text) 7%, transparent)",
												}}
											>
												<span
													className="font-black text-sm w-5 text-right shrink-0"
													style={{
														color:
															"color-mix(in srgb, var(--color-text) 25%, transparent)",
													}}
												>
													{i + 2}
												</span>
												<div
													className="w-10 h-10 rounded-lg overflow-hidden shrink-0"
													style={{
														background:
															"color-mix(in srgb, var(--color-text) 8%, transparent)",
													}}
												>
													{track.albumArt ? (
														<img
															src={track.albumArt}
															alt={track.title}
															className="w-full h-full object-cover"
														/>
													) : (
														<div className="w-full h-full flex items-center justify-center">
															<IconMusic
																size={18}
																color="color-mix(in srgb, var(--color-text) 30%, transparent)"
															/>
														</div>
													)}
												</div>
												<div className="flex-1 min-w-0">
													<p
														className="text-[var(--color-text)] font-semibold text-sm truncate m-0"
														style={{
															fontFamily: "'Space Grotesk', sans-serif",
														}}
													>
														{track.title}
													</p>
													<p
														className="text-xs truncate m-0"
														style={{
															color:
																"color-mix(in srgb, var(--color-text) 45%, transparent)",
														}}
													>
														{track.artist}
													</p>
												</div>
												<p
													className="text-xs shrink-0 m-0"
													style={{
														color:
															"color-mix(in srgb, var(--color-text) 40%, transparent)",
													}}
												>
													{n(track.playCount)}
												</p>
											</div>
										</MaybeLink>
									))}
								</div>
							</div>
						)}

						{/* Top Albums */}
						{data.topAlbums.length > 0 && (
							<div>
								<SectionLabel>Top Albums</SectionLabel>
								<div className="grid grid-cols-3 gap-2">
									{data.topAlbums.slice(0, 6).map((album, i) => (
										<MaybeLink key={album.id} uri={album.uri}>
											<div
												className="rounded-xl overflow-hidden"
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
														className="w-full aspect-square object-cover"
													/>
												) : (
													<div
														className="w-full aspect-square flex items-center justify-center"
														style={{
															background:
																"color-mix(in srgb, var(--color-text) 5%, transparent)",
														}}
													>
														<IconMusic
															size={24}
															color="color-mix(in srgb, var(--color-text) 20%, transparent)"
														/>
													</div>
												)}
												<div className="p-2">
													<span
														className="text-[10px] font-bold"
														style={{
															color:
																i === 0
																	? "var(--color-primary)"
																	: "color-mix(in srgb, var(--color-text) 30%, transparent)",
														}}
													>
														#{i + 1}
													</span>
													<p
														className="text-[var(--color-text)] text-xs font-semibold truncate m-0"
														style={{
															fontFamily: "'Space Grotesk', sans-serif",
														}}
													>
														{album.title}
													</p>
													<p
														className="text-[10px] truncate m-0"
														style={{
															color:
																"color-mix(in srgb, var(--color-text) 40%, transparent)",
														}}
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

						{/* Monthly Activity */}
						{hasActivity && (
							<Card>
								<SectionLabel>{activityTitle(period, year)}</SectionLabel>
								<ResponsiveContainer width="100%" height={150}>
									<BarChart
										data={chartData}
										barSize={chartData.length > 14 ? undefined : 14}
									>
										<XAxis
											dataKey="label"
											tick={{
												fill: "color-mix(in srgb, var(--color-text) 40%, transparent)",
												fontSize: 9,
												fontFamily: "'Syne', sans-serif",
											}}
											axisLine={false}
											tickLine={false}
											interval="preserveStartEnd"
											minTickGap={8}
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
												fontSize: 12,
											}}
											itemStyle={{ color: "var(--color-text)" }}
											labelStyle={{
												color:
													"color-mix(in srgb, var(--color-text) 60%, transparent)",
											}}
											formatter={(v: number) => [`${n(v)} plays`, ""]}
										/>
										<Bar dataKey="count" radius={[4, 4, 0, 0]}>
											{chartData.map((entry, index) => (
												<Cell
													key={index}
													fill={
														entry.count === maxCount
															? "url(#barGradientMobile)"
															: "color-mix(in srgb, var(--color-purple) 35%, transparent)"
													}
												/>
											))}
										</Bar>
										<defs>
											<linearGradient
												id="barGradientMobile"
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
							</Card>
						)}

						{/* Top Genres */}
						{data.topGenres.length > 0 && (
							<div>
								<SectionLabel>Top Genres</SectionLabel>
								<div className="flex flex-wrap gap-2">
									{data.topGenres.map((g, i) => (
										<div
											key={g.genre}
											className="rounded-full px-3 py-1.5 flex items-center gap-1.5"
											style={{
												background: `${GENRE_COLORS[i % GENRE_COLORS.length]}22`,
												border: `1px solid ${GENRE_COLORS[i % GENRE_COLORS.length]}55`,
											}}
										>
											<span
												className="font-bold text-sm"
												style={{
													color: GENRE_COLORS[i % GENRE_COLORS.length],
													fontFamily: "'Space Grotesk', sans-serif",
												}}
											>
												{g.genre}
											</span>
											<span
												className="text-xs"
												style={{
													color:
														"color-mix(in srgb, var(--color-text) 35%, transparent)",
												}}
											>
												{n(g.count)}
											</span>
										</div>
									))}
								</div>
							</div>
						)}

						{/* First & Last scrobble */}
						{(data.firstScrobble || data.lastScrobble) && (
							<div className="grid grid-cols-1 gap-3">
								{data.firstScrobble && (
									<MaybeLink uri={data.firstScrobble.trackUri}>
										<Card>
											<div className="flex items-center gap-2 mb-2">
												<IconSparkles size={13} color="var(--color-warning)" />
												<SectionLabel>First scrobble of {scope}</SectionLabel>
											</div>
											<p
												className="text-[var(--color-text)] font-bold truncate m-0"
												style={{ fontFamily: "'Space Grotesk', sans-serif" }}
											>
												{data.firstScrobble.trackTitle}
											</p>
											<p
												className="text-sm truncate m-0 mt-0.5"
												style={{
													color:
														"color-mix(in srgb, var(--color-text) 45%, transparent)",
												}}
											>
												{data.firstScrobble.artistName}
											</p>
											<p
												className="text-xs mt-1.5 m-0"
												style={{
													color:
														"color-mix(in srgb, var(--color-text) 30%, transparent)",
													fontFamily: "'Syne', sans-serif",
												}}
											>
												{formatDate(data.firstScrobble.timestamp)}
											</p>
										</Card>
									</MaybeLink>
								)}
								{data.lastScrobble && (
									<MaybeLink uri={data.lastScrobble.trackUri}>
										<Card>
											<div className="flex items-center gap-2 mb-2">
												<IconSparkles size={13} color="var(--color-purple)" />
												<SectionLabel>Last scrobble of {scope}</SectionLabel>
											</div>
											<p
												className="text-[var(--color-text)] font-bold truncate m-0"
												style={{ fontFamily: "'Space Grotesk', sans-serif" }}
											>
												{data.lastScrobble.trackTitle}
											</p>
											<p
												className="text-sm truncate m-0 mt-0.5"
												style={{
													color:
														"color-mix(in srgb, var(--color-text) 45%, transparent)",
												}}
											>
												{data.lastScrobble.artistName}
											</p>
											<p
												className="text-xs mt-1.5 m-0"
												style={{
													color:
														"color-mix(in srgb, var(--color-text) 30%, transparent)",
													fontFamily: "'Syne', sans-serif",
												}}
											>
												{formatDate(data.lastScrobble.timestamp)}
											</p>
										</Card>
									</MaybeLink>
								)}
							</div>
						)}

						{/* Share Card */}
						<Card>
							<SectionLabel>Share your Wrapped</SectionLabel>
							<p
								className="text-sm mb-4 m-0"
								style={{
									color:
										"color-mix(in srgb, var(--color-text) 45%, transparent)",
									fontFamily: "'Syne', sans-serif",
								}}
							>
								Download your Wrapped card and share it anywhere.
							</p>

							{/* Preview */}
							<div
								className="overflow-hidden rounded-xl mb-4 mx-auto"
								style={{
									width: SHARE_CARD_WIDTH * 0.5,
									maxWidth: "100%",
									height: SHARE_CARD_HEIGHT * 0.5,
								}}
							>
								<div
									style={{
										transform: "scale(0.5)",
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

							<div className="flex gap-2">
								<button
									onClick={handleDownload}
									disabled={downloading}
									className="flex-1 flex items-center justify-center gap-2 py-3 rounded-full font-bold text-[var(--color-on-primary)] border-none cursor-pointer"
									style={{
										background:
											"linear-gradient(135deg, var(--color-primary), var(--color-purple))",
										opacity: downloading ? 0.6 : 1,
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
									className="flex-1 flex items-center justify-center gap-2 py-3 rounded-full font-bold text-[var(--color-text)] cursor-pointer"
									style={{
										background:
											"color-mix(in srgb, var(--color-text) 8%, transparent)",
										border:
											"1px solid color-mix(in srgb, var(--color-text) 14%, transparent)",
										fontFamily: "'Space Grotesk', sans-serif",
										fontSize: 15,
									}}
								>
									{copied ? <IconCheck size={18} /> : <IconCopy size={18} />}
									{copied ? "Copied!" : "Copy Alt Text"}
								</button>
							</div>
						</Card>
					</div>
				)}
			</div>
		</Main>
	);
}
