import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import {
  Alert,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { client } from "@/src/api";
import { Text } from "@/src/components/Text";
import { storage } from "@/src/storage";
import { colors } from "@/src/theme";
import {
  profileSchema,
  type Station,
  stationSchema,
} from "../../../../../packages/actor-profile/schema.mjs";

const endpoint = (did: string) => `/actor-profile/${encodeURIComponent(did)}`;
const radioKey = (did: string) => ["profile-radio", did];

export function useProfileRadio(did: string) {
  return useQuery({
    queryKey: radioKey(did),
    enabled: did.startsWith("did:"),
    queryFn: async ({ signal }) => {
      const response = await client.get(endpoint(did), { signal });
      return profileSchema.parse(response.data).liveRadio ?? null;
    },
  });
}

type Props = {
  did: string;
  owner: boolean;
  radio: ReturnType<typeof useProfileRadio>;
};

export default function ProfileRadio({ did, owner, radio }: Props) {
  const [editing, setEditing] = useState(false);
  const station = radio.data;
  if (station === undefined) {
    return owner && radio.isError ? (
      <TouchableOpacity
        onPress={() => void radio.refetch()}
        style={styles.pill}
      >
        <Text style={styles.muted}>Retry loading live radio</Text>
      </TouchableOpacity>
    ) : null;
  }
  if (!station && !owner) return null;
  return (
    <View style={styles.row}>
      {station && (
        <TouchableOpacity
          accessibilityRole="link"
          style={[styles.pill, styles.saved]}
          onPress={() =>
            Linking.openURL(station.url).catch(() =>
              Alert.alert("Couldn’t open live radio"),
            )
          }
        >
          <MaterialCommunityIcons
            name="broadcast"
            size={17}
            color={colors.primary}
          />
          <Text numberOfLines={1} style={styles.title}>
            {station.title ?? "Live radio"}
          </Text>
          <MaterialCommunityIcons
            name="arrow-top-right"
            size={15}
            color={colors.primary}
          />
        </TouchableOpacity>
      )}
      {owner && (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={station ? "Edit live radio" : "Add live radio"}
          style={station ? styles.edit : styles.pill}
          hitSlop={6}
          onPress={() => setEditing(true)}
        >
          <MaterialCommunityIcons
            name={station ? "pencil-outline" : "broadcast"}
            size={17}
            color={colors.textMuted}
          />
          {!station && <Text style={styles.muted}>Add live radio</Text>}
        </TouchableOpacity>
      )}
      {owner && editing && (
        <Editor did={did} station={station} close={() => setEditing(false)} />
      )}
    </View>
  );
}

function Editor({
  did,
  station,
  close,
}: {
  did: string;
  station: Station | null;
  close: () => void;
}) {
  const cache = useQueryClient();
  const [removing, setRemoving] = useState(false);
  const {
    control,
    handleSubmit,
    setError,
    formState: { isSubmitting, errors },
  } = useForm<Station>({
    resolver: zodResolver(stationSchema),
    defaultValues: { url: station?.url ?? "", title: station?.title ?? "" },
  });
  const busy = removing || isSubmitting;
  async function save(liveRadio: Station | null) {
    if (!liveRadio) setRemoving(true);
    try {
      const token = storage.getToken();
      if (!token)
        return setError("root", {
          message: "Sign in again to edit your profile.",
        });
      const response = await client.put(
        endpoint(did),
        { liveRadio },
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      const next = profileSchema.parse(response.data).liveRadio ?? null;
      const queryKey = radioKey(did);
      await cache.cancelQueries({ queryKey });
      cache.setQueryData(queryKey, next);
      close();
    } catch (error) {
      const message = isAxiosError(error)
        ? error.response?.data?.error
        : undefined;
      setError("root", {
        message:
          typeof message === "string"
            ? message
            : "Couldn’t update live radio. Please try again.",
      });
    } finally {
      setRemoving(false);
    }
  }
  return (
    <Modal
      transparent
      animationType="fade"
      onRequestClose={() => !busy && close()}
    >
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          contentContainerStyle={styles.center}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.dialog}>
            <Text style={{ fontSize: 20, fontWeight: "bold" }}>
              {station ? "Edit" : "Add"} live radio
            </Text>
            <Text style={styles.muted}>
              Use a public audio stream, HLS (.m3u8) or MPEG-DASH (.mpd) link.
              Your full URL and any title you provide will be public on your
              profile and PDS.
            </Text>
            {(["url", "title"] as const).map((name) => {
              const url = name === "url";
              const label = url ? "Stream URL" : "Station title (optional)";
              return (
                <View key={name} style={{ gap: 6 }}>
                  <Text>{label}</Text>
                  <Controller
                    control={control}
                    name={name}
                    render={({ field }) => (
                      <TextInput
                        accessibilityLabel={label}
                        value={field.value}
                        onChangeText={field.onChange}
                        onBlur={field.onBlur}
                        editable={!busy}
                        autoCapitalize={url ? "none" : "words"}
                        autoCorrect={false}
                        keyboardType={url ? "url" : "default"}
                        maxLength={url ? 2048 : 80}
                        placeholder={
                          url
                            ? "https://radio.example.com/live"
                            : "Midnight Radio"
                        }
                        placeholderTextColor={colors.textMuted}
                        style={styles.input}
                      />
                    )}
                  />
                  {errors[name] && (
                    <Text style={styles.error}>{errors[name].message}</Text>
                  )}
                </View>
              );
            })}
            {errors.root && (
              <Text style={styles.error}>{errors.root.message}</Text>
            )}
            <View style={styles.actions}>
              {station && (
                <TouchableOpacity
                  disabled={busy}
                  onPress={() => void save(null)}
                  style={{ marginRight: "auto", paddingVertical: 10 }}
                >
                  <Text style={styles.error}>Remove</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                disabled={busy}
                onPress={close}
                style={styles.action}
              >
                <Text>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={busy}
                onPress={handleSubmit(save)}
                style={[styles.action, { backgroundColor: colors.primary }]}
              >
                <Text style={{ color: "white", fontWeight: "600" }}>
                  {isSubmitting ? "Checking…" : "Save"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2, marginBottom: 30 },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    borderRadius: 30,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.border,
  },
  saved: {
    flexShrink: 1,
    borderWidth: 0,
    backgroundColor: `${colors.primary}22`,
  },
  title: {
    flexShrink: 1,
    color: colors.primary,
    fontSize: 13,
    fontWeight: "500",
  },
  edit: { padding: 8 },
  muted: { fontSize: 13, lineHeight: 18, color: colors.textMuted },
  backdrop: { flex: 1, backgroundColor: "#0009" },
  center: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  dialog: {
    width: "100%",
    maxWidth: 440,
    padding: 20,
    borderRadius: 16,
    backgroundColor: colors.surface,
    gap: 16,
  },
  input: {
    backgroundColor: colors.inputBackground,
    borderRadius: 10,
    padding: 12,
    color: colors.text,
    fontSize: 16,
  },
  error: { color: "#ff8080", fontSize: 13 },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    flexWrap: "wrap",
    gap: 10,
  },
  action: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 24,
    backgroundColor: colors.surface3,
  },
});
