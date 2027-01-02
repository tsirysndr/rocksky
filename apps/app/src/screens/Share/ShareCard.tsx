import AlbumArtPlaceholder from "../../components/AlbumArtPlaceholder";
import ShareIcon from "../../components/ShareIcon";
import Feather from "@expo/vector-icons/Feather";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import * as Clipboard from "expo-clipboard";
import { LinearGradient } from "expo-linear-gradient";
import * as Sharing from "expo-sharing";
import { useAtomValue } from "jotai";
import { useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { captureRef, releaseCapture } from "react-native-view-shot";
import { sharePost } from "../../../modules/rocksky-engine";
import { profileAtom } from "../../atoms/profile";
import { Text } from "../../components/Text";
import { useProfileByDidQuery } from "../../hooks/useProfile";
import { shareCardActor, shareCardIdentity } from "../../lib/shareCardIdentity";
import { composePostText, shareText, shareUrl } from "../../lib/shareLinks";
import type { RootStackParamList } from "../../Navigation";
import { storage } from "../../storage";
import { colors } from "../../theme";

const palettes = [
  {
    name: "Afterglow",
    colors: ["#f86486", "#7b35cb", "#170b32"] as const,
    accent: "#fff2a3",
  },
  {
    name: "Midnight",
    colors: ["#275b98", "#163653", "#061722"] as const,
    accent: "#8df5d6",
  },
  {
    name: "Ember",
    colors: ["#c65c30", "#6e2846", "#1d1028"] as const,
    accent: "#ffddac",
  },
  {
    name: "Aurora",
    colors: ["#6151b0", "#22565e", "#0d2235"] as const,
    accent: "#a9ffe4",
  },
  {
    name: "Forest",
    colors: ["#31725c", "#244932", "#101e1b"] as const,
    accent: "#e4f6a8",
  },
  {
    name: "Ocean",
    colors: ["#087b97", "#19466f", "#111d43"] as const,
    accent: "#b2f6ff",
  },
  {
    name: "Rose",
    colors: ["#b43a70", "#722956", "#29122f"] as const,
    accent: "#ffd5e7",
  },
  {
    name: "Sunset",
    colors: ["#ab5826", "#8b304d", "#3e204a"] as const,
    accent: "#ffedb2",
  },
  {
    name: "Monochrome",
    colors: ["#555967", "#292c35", "#101116"] as const,
    accent: "#ffffff",
  },
];
export default function ShareCard({
  route,
  navigation,
}: NativeStackScreenProps<RootStackParamList, "ShareCard">) {
  const item = route.params.item;
  const viewer = useAtomValue(profileAtom);
  const actor = shareCardActor(item, storage.getDid() || "");
  const profile = useProfileByDidQuery(actor);
  const identity = shareCardIdentity(
    actor,
    profile.data
      ? {
          ...profile.data,
          displayName: profile.data.displayName ?? "",
          avatar: profile.data.avatar ?? "",
        }
      : undefined,
    item.owner,
    viewer,
  );
  const showIdentityFooter = item.kind !== "profile";
  const avatarKey = JSON.stringify([actor, identity.avatar]);
  const [avatars, setAvatars] = useState<Record<string, "ready" | "failed">>(
    {},
  );
  const avatarFailed = avatars[avatarKey] === "failed";
  const avatarReady = !identity.avatar || !!avatars[avatarKey];
  const identityKey = JSON.stringify([
    actor,
    identity.displayName,
    identity.handle,
    identity.avatar,
    avatarFailed,
  ]);
  const [identityLayout, setIdentityLayout] = useState("");
  const link = item.uri ? shareUrl(item) : undefined;
  const { width } = useWindowDimensions();
  const card = useRef<View>(null);
  const [format, setFormat] = useState<"story" | "square">("story");
  const [paletteIndex, setPaletteIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [imageReady, setImageReady] = useState(!item.artwork);
  const [imageFailed, setImageFailed] = useState(false);
  const [laidOut, setLaidOut] = useState(false);
  const [rankingImages, setRankingImages] = useState<
    Record<string, "ready" | "failed">
  >({});
  const palette = palettes[paletteIndex];
  // Capture at 1080px; the on-screen layout scales uniformly to preserve type.
  const cardWidth = Math.min(width - 48, 360);
  const scale = cardWidth / 360;
  const height = format === "story" ? 640 : 360;
  const wrapped = item.kind === "wrapped";
  const chart = item.kind === "chart";
  const visibleRankings =
    item.rankings?.slice(0, format === "story" ? 2 : 1) ?? [];
  const rankingLimit = chart ? 5 : 3;
  const rankingImagesReady = visibleRankings.every((group) =>
    group.names.slice(0, rankingLimit).every((_, index) => {
      const uri = group.artworks?.[index];
      return !uri || !!rankingImages[uri];
    }),
  );
  const run = async (action: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    try {
      await action();
    } catch (error) {
      Alert.alert(
        "Couldn't share",
        error instanceof Error ? error.message : "Please try again.",
      );
    } finally {
      setBusy(false);
    }
  };
  const cardReady =
    imageReady &&
    rankingImagesReady &&
    laidOut &&
    (!showIdentityFooter ||
      (identity.ready && avatarReady && identityLayout === identityKey));
  const composeFallback = (app: "Bluesky" | "X" | "Facebook", text: string) =>
    Linking.openURL(
      app === "Bluesky"
        ? `https://bsky.app/intent/compose?text=${encodeURIComponent(text)}`
        : app === "X"
          ? `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`
          : `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(link || "https://rocksky.app")}`,
    );
  const exportCard = (target?: "Bluesky" | "X" | "Facebook") =>
    run(async () => {
      const text = composePostText(item, target === "X" ? 280 : 300);
      if (!cardReady)
        throw new Error("The card is still loading. Please try again.");
      let uri: string | undefined;
      try {
        uri = await captureRef(card, {
          format: "png",
          quality: 1,
          result: "tmpfile",
          width: 1080,
          height: format === "story" ? 1920 : 1080,
        });
        // Some receivers (notably Facebook) ignore captions on image shares.
        // Keep the complete draft available without losing its public link.
        await Clipboard.setStringAsync(text);
        if (Platform.OS === "android") {
          const opened = await sharePost({
            imageUri: uri,
            text,
            title: item.title,
            target,
          });
          if (!opened) {
            if (target) await composeFallback(target, text);
            else throw new Error("No app is available to compose this post.");
          }
        } else if (target) {
          if (target === "Bluesky") {
            try {
              await Linking.openURL(
                `bluesky://intent/compose?text=${encodeURIComponent(text)}`,
              );
            } catch {
              await composeFallback(target, text);
            }
          } else await composeFallback(target, text);
        } else {
          if (!(await Sharing.isAvailableAsync()))
            throw new Error("Image sharing is unavailable on this device.");
          await Sharing.shareAsync(uri, {
            mimeType: "image/png",
            UTI: "public.png",
            dialogTitle: `Share ${item.title}`,
          });
        }
      } finally {
        // Android has already copied the attachment to a retained share cache.
        if (uri) releaseCapture(uri);
      }
    });
  const shareLink = () =>
    run(() =>
      Share.share(
        Platform.OS === "ios" && link
          ? {
              message: `${item.title}${item.subtitle ? ` — ${item.subtitle}` : ""}`,
              url: link,
            }
          : { message: shareText(item), title: item.title },
      ),
    );
  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <TouchableOpacity
          accessibilityLabel="Close sharing"
          onPress={() => navigation.goBack()}
          hitSlop={12}
        >
          <Feather name="x" color={colors.text} size={24} />
        </TouchableOpacity>
        <Text style={styles.heading}>Make it yours</Text>
        <View style={{ width: 24 }} />
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.row}>
          {(["story", "square"] as const).map((value) => (
            <TouchableOpacity
              key={value}
              accessibilityRole="button"
              accessibilityState={{ selected: format === value }}
              onPress={() => {
                if (format !== value) {
                  setFormat(value);
                  setLaidOut(false);
                }
              }}
              disabled={busy}
              style={[styles.pill, format === value && styles.selected]}
            >
              <Text>{value === "story" ? "Story · 9:16" : "Post · 1:1"}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <View
          style={{
            width: cardWidth,
            height: height * scale,
            overflow: "hidden",
            borderRadius: 20,
          }}
        >
          <View
            style={{
              width: 360,
              height,
              transform: [{ scale }],
              transformOrigin: "top left",
            }}
          >
            <View
              ref={card}
              collapsable={false}
              onLayout={() => setLaidOut(true)}
              style={{ width: 360, height }}
            >
              <LinearGradient
                colors={palette.colors}
                style={{
                  flex: 1,
                  padding: format === "story" ? 28 : 24,
                  justifyContent: "space-between",
                }}
              >
                <View style={styles.orbit} />
                <View
                  style={[
                    styles.orbit,
                    { top: 240, left: -190, width: 420, height: 420 },
                  ]}
                />
                <View style={styles.brand}>
                  <Feather name="headphones" size={18} color="#fff" />
                  <Text style={styles.wordmark}>rocksky</Text>
                  <Text
                    style={[
                      styles.label,
                      { marginLeft: "auto", color: palette.accent },
                    ]}
                  >
                    {wrapped ? String(item.year) : item.kind.toUpperCase()}
                  </Text>
                </View>
                {wrapped || chart ? (
                  <View style={{ gap: format === "story" ? 20 : 6 }}>
                    <Text
                      style={[
                        styles.cardTitle,
                        {
                          fontSize: format === "story" ? 40 : wrapped ? 24 : 26,
                        },
                      ]}
                    >
                      {wrapped ? "Your year.\nOn repeat." : item.title}
                    </Text>
                    <View style={{ flexDirection: "row", gap: 20 }}>
                      {item.stats?.map((stat) => (
                        <View key={stat.label}>
                          <Text
                            style={{
                              color: palette.accent,
                              fontSize: format === "story" ? 32 : 24,
                              fontWeight: "800",
                            }}
                          >
                            {stat.value}
                          </Text>
                          <Text style={styles.cardSub}>{stat.label}</Text>
                        </View>
                      ))}
                    </View>
                    {visibleRankings.map((group) => (
                      <View key={group.label}>
                        <Text
                          style={[
                            styles.label,
                            { color: palette.accent, marginBottom: 6 },
                          ]}
                        >
                          {group.label.toUpperCase()}
                        </Text>
                        {group.names.slice(0, rankingLimit).map((name, i) => {
                          const artwork = group.artworks?.[i];
                          const size =
                            format === "story"
                              ? chart
                                ? 40
                                : 30
                              : chart
                                ? 28
                                : 24;
                          const circle = group.artworkShape === "circle";
                          return (
                            <View
                              key={`${i}-${name}`}
                              style={{
                                flexDirection: "row",
                                alignItems: "center",
                                gap: 9,
                                marginBottom: 4,
                              }}
                            >
                              <Text
                                style={{
                                  color: palette.accent,
                                  width: 19,
                                  fontSize: 11,
                                }}
                              >
                                {String(i + 1).padStart(2, "0")}
                              </Text>
                              <View
                                style={{
                                  width: size,
                                  height: size,
                                  borderRadius: circle ? size / 2 : 5,
                                  overflow: "hidden",
                                  backgroundColor: "#ffffff20",
                                  alignItems: "center",
                                  justifyContent: "center",
                                }}
                              >
                                {artwork &&
                                rankingImages[artwork] !== "failed" ? (
                                  <Image
                                    source={{ uri: artwork }}
                                    resizeMode="cover"
                                    style={{ width: size, height: size }}
                                    onLoad={() =>
                                      setRankingImages((current) => ({
                                        ...current,
                                        [artwork]: "ready",
                                      }))
                                    }
                                    onError={() =>
                                      setRankingImages((current) => ({
                                        ...current,
                                        [artwork]: "failed",
                                      }))
                                    }
                                  />
                                ) : circle ? (
                                  <Feather
                                    name="user"
                                    color="#ffffffbb"
                                    size={size * 0.5}
                                  />
                                ) : (
                                  <AlbumArtPlaceholder />
                                )}
                              </View>
                              <Text
                                numberOfLines={1}
                                style={{ flex: 1, color: "#fff", fontSize: 13 }}
                              >
                                {name}
                              </Text>
                            </View>
                          );
                        })}
                      </View>
                    ))}
                  </View>
                ) : (
                  <View style={{ gap: format === "story" ? 24 : 12 }}>
                    <View
                      style={{
                        width: format === "story" ? 304 : 112,
                        height: format === "story" ? 304 : 112,
                        alignSelf: "center",
                        borderRadius:
                          item.kind === "profile" || item.kind === "artist"
                            ? 152
                            : 12,
                        overflow: "hidden",
                        backgroundColor: "#ffffff18",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      {item.artwork && !imageFailed ? (
                        <Image
                          source={{ uri: item.artwork }}
                          style={{ width: "100%", height: "100%" }}
                          resizeMode="cover"
                          onLoad={() => setImageReady(true)}
                          onError={() => {
                            setImageFailed(true);
                            setImageReady(true);
                          }}
                        />
                      ) : item.kind === "profile" ? (
                        <Feather
                          name="user"
                          color="#fff"
                          size={72}
                        />
                      ) : (
                        <AlbumArtPlaceholder />
                      )}
                    </View>
                    <View>
                      <Text
                        style={[
                          styles.cardTitle,
                          { fontSize: format === "story" ? 30 : 21 },
                        ]}
                        numberOfLines={2}
                      >
                        {item.title}
                      </Text>
                      {!!item.subtitle && (
                        <Text style={styles.cardSub} numberOfLines={2}>
                          {item.subtitle}
                        </Text>
                      )}
                    </View>
                  </View>
                )}
                <View
                  key={identityKey}
                  onLayout={() => setIdentityLayout(identityKey)}
                  style={{ gap: 3 }}
                >
                  <View
                    style={{
                      height: 2,
                      backgroundColor: palette.accent,
                      width: 32,
                      marginBottom: 8,
                    }}
                  />
                  {showIdentityFooter && (
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 10,
                      }}
                    >
                      <View
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: 18,
                          overflow: "hidden",
                          alignItems: "center",
                          justifyContent: "center",
                          backgroundColor: "#ffffff18",
                          borderWidth: 1,
                          borderColor: "#ffffff70",
                        }}
                      >
                        {identity.avatar && !avatarFailed ? (
                          <Image
                            key={avatarKey}
                            testID="share-card-avatar"
                            accessibilityLabel={`${identity.displayName}'s profile picture`}
                            source={{ uri: identity.avatar }}
                            resizeMode="cover"
                            style={{ width: 36, height: 36, borderRadius: 18 }}
                            onLoad={() =>
                              setAvatars((previous) => ({
                                ...previous,
                                [avatarKey]: "ready",
                              }))
                            }
                            onError={() =>
                              setAvatars((previous) => ({
                                ...previous,
                                [avatarKey]: "failed",
                              }))
                            }
                          />
                        ) : (
                          <Feather
                            testID="share-card-avatar-placeholder"
                            name="user"
                            size={22}
                            color="#fff"
                          />
                        )}
                      </View>
                      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                        <Text
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.7}
                          style={{
                            color: "#fff",
                            fontSize: 14,
                            lineHeight: 18,
                            fontWeight: "700",
                          }}
                        >
                          {identity.displayName || "Loading profile…"}
                          {chart && item.period ? ` · ${item.period}` : ""}
                        </Text>
                        <Text
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.5}
                          style={{
                            color: "#ffffffe0",
                            fontSize: 11,
                            lineHeight: 14,
                          }}
                        >
                          {identity.handle}
                        </Text>
                      </View>
                    </View>
                  )}
                  <Text style={styles.label}>ROCKSKY.APP</Text>
                </View>
              </LinearGradient>
            </View>
          </View>
        </View>
        <View style={styles.row}>
          {palettes.map((p, i) => (
            <TouchableOpacity
              key={p.name}
              accessibilityRole="button"
              accessibilityLabel={`${p.name} theme`}
              accessibilityState={{ selected: paletteIndex === i }}
              disabled={busy}
              onPress={() => setPaletteIndex(i)}
              style={[
                styles.swatch,
                {
                  backgroundColor: p.colors[0],
                  borderColor: paletteIndex === i ? "white" : "transparent",
                },
              ]}
            />
          ))}
        </View>
        {showIdentityFooter && !identity.ready && (
          <View style={{ alignItems: "center", gap: 8 }}>
            <Text style={styles.note}>
              {!actor
                ? "Sign in to include your display name and handle on the card."
                : profile.isError
                  ? "Couldn't load the card owner's profile. Please retry."
                  : "Loading the display name and handle…"}
            </Text>
            {(!actor || profile.isError) && (
              <TouchableOpacity
                style={styles.pill}
                onPress={() =>
                  actor ? void profile.refetch() : navigation.navigate("SignIn")
                }
              >
                <Text>{actor ? "Retry profile" : "Sign in"}</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
        <TouchableOpacity
          accessibilityRole="button"
          disabled={busy || !cardReady}
          onPress={() => exportCard()}
          style={[
            styles.primary,
            (busy || !cardReady) && {
              opacity: 0.5,
            },
          ]}
        >
          {busy ? (
            <ActivityIndicator color="white" />
          ) : (
            <>
              <ShareIcon color="white" size={20} />
              <Text style={styles.buttonText}>Share card</Text>
            </>
          )}
        </TouchableOpacity>
        <Text style={styles.note}>
          Share a card with a caption and Rocksky link. The caption is also
          copied for apps that do not accept text with images.
        </Text>
        <View style={styles.row}>
          <TouchableOpacity
            disabled={busy}
            style={[styles.pill, { flexDirection: "row", alignItems: "center", gap: 8 }]}
            onPress={shareLink}
          >
            <ShareIcon color={colors.text} size={18} />
            <Text>{link ? "Share link…" : "Share text…"}</Text>
          </TouchableOpacity>
          {link && (
            <TouchableOpacity
              disabled={busy}
              style={styles.pill}
              onPress={() =>
                run(async () => {
                  if (link) await Clipboard.setStringAsync(link);
                  Alert.alert("Link copied");
                })
              }
            >
              <Text>Copy link</Text>
            </TouchableOpacity>
          )}
        </View>
        <View style={styles.row}>
          {(["Bluesky", "X", "Facebook"] as const).map((app) => (
            <TouchableOpacity
              key={app}
              disabled={busy || !cardReady}
              style={[styles.pill, !cardReady && { opacity: 0.5 }]}
              onPress={() => exportCard(app)}
            >
              <Text>{app}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 20,
  },
  heading: { color: colors.text, fontSize: 20, fontWeight: "700" },
  content: {
    alignItems: "center",
    gap: 20,
    paddingHorizontal: 20,
    paddingBottom: 40,
  },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 10,
  },
  pill: {
    borderRadius: 24,
    backgroundColor: colors.surface2,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  selected: { backgroundColor: colors.primary },
  swatch: { width: 36, height: 36, borderRadius: 18, borderWidth: 3 },
  primary: {
    flexDirection: "row",
    gap: 10,
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
    padding: 16,
    borderRadius: 18,
    backgroundColor: colors.primary,
  },
  buttonText: { color: "white", fontSize: 16, fontWeight: "700" },
  note: {
    color: colors.textMuted,
    textAlign: "center",
    fontSize: 12,
    lineHeight: 18,
    maxWidth: 350,
  },
  orbit: {
    position: "absolute",
    width: 350,
    height: 350,
    borderRadius: 200,
    borderWidth: 1,
    borderColor: "#ffffff1c",
    top: -150,
    right: -140,
  },
  brand: { flexDirection: "row", alignItems: "center", gap: 7 },
  wordmark: {
    color: "white",
    fontWeight: "700",
    fontSize: 18,
    letterSpacing: -0.5,
  },
  label: {
    color: "#ffffffb0",
    fontSize: 9,
    letterSpacing: 2,
    fontWeight: "700",
  },
  cardTitle: {
    color: "white",
    fontWeight: "800",
    letterSpacing: -0.7,
    lineHeight: undefined,
  },
  cardSub: { color: "#ffffffe0", fontSize: 14, marginTop: 6 },
});
