import PosterPlaceholder from "./PosterPlaceholder";
import Feather from "@expo/vector-icons/Feather";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { Image } from "expo-image";
import { useAtomValue } from "jotai";
import { useState, type ReactNode } from "react";
import {
  Alert,
  Linking,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { authTokenAtom } from "../../atoms/auth";
import { profileAtom } from "../../atoms/profile";
import { Text } from "../../components/Text";
import type { RootStackParamList } from "../../Navigation";
import { storage } from "../../storage";
import { colors as c } from "../../theme";
import { canCreate, posters, type ArtistEvent } from "../../types/event";

export const useEventsNavigation = () =>
  useNavigation<NativeStackNavigationProp<RootStackParamList>>();
export function useViewer() {
  const token = useAtomValue(authTokenAtom);
  const profile = useAtomValue(profileAtom);
  const did = token ? storage.getDid() : null;
  return {
    did,
    handle: profile?.handle,
    organizer: !!did && did === profile?.did && canCreate(profile),
  };
}

export function Header({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  const nav = useEventsNavigation();
  return (
    <View style={[s.row, { paddingHorizontal: 14, minHeight: 56 }]}>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="Go back"
        hitSlop={10}
        onPress={() => (nav.canGoBack() ? nav.goBack() : nav.navigate("Home"))}
      >
        <Feather name="arrow-left" size={24} color={c.text} />
      </TouchableOpacity>
      <Text style={[s.title, { flex: 1 }]} numberOfLines={1}>
        {title}
      </Text>
      {children}
    </View>
  );
}
export function Button({
  title,
  onPress,
  primary,
  disabled,
}: {
  title: string;
  onPress: () => void;
  primary?: boolean;
  disabled?: boolean;
}) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      disabled={disabled}
      style={[s.chip, primary && s.active, disabled && { opacity: 0.5 }]}
      onPress={onPress}
    >
      <Text style={s.buttonText}>{title}</Text>
    </TouchableOpacity>
  );
}
export function Chips({
  mono,
  items,
  value,
  onChange,
}: {
  mono?: boolean;
  items: readonly string[];
  value: string;
  onChange: (item: string) => void;
}) {
  return (
    <ScrollView
      horizontal
      keyboardShouldPersistTaps="handled"
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 8 }}
    >
      {items.map((item) => (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityState={{ selected: value === item }}
          key={item}
          onPress={() => onChange(item)}
          style={[s.chip, value === item && s.active]}
        >
          <Text mono={mono} style={s.buttonText}>
            {item.replace(/-/g, " ")}
          </Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
}
export function Poster({
  event,
  style,
  full = false,
}: {
  event: ArtistEvent;
  style: StyleProp<ViewStyle>;
  full?: boolean;
}) {
  const sources = posters(event, full);
  const [failed, setFailed] = useState<string[]>([]);
  const src = sources.find((url) => !failed.includes(url));
  return (
    <View
      style={[
        {
          overflow: "hidden",
          backgroundColor: c.surface2,
          justifyContent: "center",
          alignItems: "center",
          borderRadius: 12,
        },
        style,
      ]}
    >
      {src ? (
        <Image
          key={src}
          style={StyleSheet.absoluteFill}
          source={{ uri: src }}
          contentFit={full ? "contain" : "cover"}
          onError={() => setFailed((prev) => [...prev, src])}
        />
      ) : (
        <PosterPlaceholder />
      )}
    </View>
  );
}
export function openLink(url: string) {
  if (/^https?:\/\//i.test(url))
    void Linking.openURL(url).catch(() => Alert.alert("Unable to open link"));
}
export const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.background },
  body: { paddingHorizontal: 16, paddingBottom: 132, gap: 14 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  wrap: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  title: { fontSize: 23, fontWeight: "700" },
  heading: { fontSize: 19, fontWeight: "700", marginTop: 10 },
  strong: { fontSize: 16, fontWeight: "600" },
  muted: { fontSize: 14, color: c.textMuted, lineHeight: 20 },
  link: { color: c.primary, fontWeight: "600" },
  input: {
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 46,
    backgroundColor: c.inputBackground,
    color: c.text,
    fontSize: 16,
  },
  chip: {
    backgroundColor: c.surface2,
    paddingHorizontal: 14,
    minHeight: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 24,
  },
  active: { backgroundColor: c.primary },
  buttonText: { fontWeight: "600", fontSize: 14, color: "#fff" },
  card: { borderRadius: 16, padding: 14, gap: 10, backgroundColor: c.surface },
});
