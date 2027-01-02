import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import dayjs from "dayjs";
import * as DocumentPicker from "expo-document-picker";
import { Image } from "expo-image";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import { useEffect, useRef, useState } from "react";
import {
  Controller,
  useFieldArray,
  useForm,
  type Control,
  type FieldPath,
} from "react-hook-form";
import {
  Alert,
  ScrollView,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  artistUri,
  billing,
  eventKinds,
  eventPayload,
  eventSchema,
  eventStatuses,
  type EventFormValues as Form,
} from "../../../../shared/eventForm";
import { createEvent } from "../../api/events";
import { search } from "../../api/search";
import { Text } from "../../components/Text";
import { colors as c } from "../../theme";
import {
  Button,
  Chips,
  Header,
  s,
  useEventsNavigation,
  useViewer,
} from "./common";
import DateField from "./DateField";

function ArtistName({
  control,
  index,
}: {
  control: Control<Form>;
  index: number;
}) {
  const [input, setInput] = useState("");
  const [term, setTerm] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setTerm(input.trim()), 220);
    return () => clearTimeout(t);
  }, [input]);
  const matches = useQuery({
    queryKey: ["eventArtists", term],
    queryFn: () => search(term),
    enabled: term.length >= 2 && input.trim() === term,
    retry: false,
    staleTime: 30000,
  });
  return (
    <Controller
      control={control}
      name={`artists.${index}.name`}
      render={({ field, fieldState }) => (
        <Controller
          control={control}
          name={`artists.${index}.uri`}
          render={({ field: uri }) => (
            <>
              <TextInput
                style={s.input}
                accessibilityLabel="Artist name"
                placeholder="Search or enter artist name"
                placeholderTextColor={c.textMuted}
                value={field.value}
                onChangeText={(v) => {
                  setInput(v);
                  field.onChange(v);
                  uri.onChange("");
                }}
              />
              {fieldState.error && (
                <Text style={s.link}>{fieldState.error.message}</Text>
              )}
              {!!uri.value && <Text style={s.muted}>✓ Linked to Rocksky</Text>}
              {term.length >= 2 &&
                input.trim() === term &&
                matches.data?.hits
                  .filter(
                    (h) => h._federation?.indexUid === "artists" && h.name,
                  )
                  .slice(0, 5)
                  .map((h) => (
                    <TouchableOpacity
                      key={h.id}
                      style={[s.row, { minHeight: 44 }]}
                      onPress={() => {
                        field.onChange(h.name);
                        uri.onChange(
                          artistUri.safeParse(h.uri).success ? h.uri : "",
                        );
                        setInput("");
                      }}
                    >
                      {h.picture && (
                        <Image
                          source={{ uri: h.picture }}
                          style={{ width: 34, height: 34, borderRadius: 17 }}
                        />
                      )}
                      <Text>{h.name}</Text>
                    </TouchableOpacity>
                  ))}
            </>
          )}
        />
      )}
    />
  );
}
export default function CreateEvent() {
  const nav = useEventsNavigation();
  const { organizer, handle, did } = useViewer();
  const client = useQueryClient();
  const scroll = useRef<ScrollView>(null);
  const author = useRef(did);
  const [review, setReview] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const { control, handleSubmit, watch, setValue, unregister } = useForm<Form>({
    resolver: zodResolver(eventSchema),
    defaultValues: {
      name: "",
      kind: "concert",
      status: "scheduled",
      mode: "inperson",
      startsAt: "",
      artists: [{ name: "", role: "headliner" }],
    },
  });
  const { fields, append, remove, move } = useFieldArray({
    control,
    name: "artists",
  });
  const [mode, start, poster, imageUrl] = watch([
    "mode",
    "startsAt",
    "poster",
    "imageUrl",
  ]);
  const image = poster ? "data:image/jpeg;base64," + poster : imageUrl;
  const top = () => scroll.current?.scrollTo({ y: 0, animated: false });
  async function chooseImage() {
    setBusy(true);
    try {
      const selection = await DocumentPicker.getDocumentAsync({
        type: ["image/jpeg", "image/png", "image/webp"],
        copyToCacheDirectory: true,
      });
      if (selection.canceled) return;
      const asset = selection.assets[0];
      if ((asset.size ?? 0) > 12 * 1024 * 1024)
        throw Error("Select an image up to 12 MB.");
      const original = await Image.loadAsync(asset.uri);
      for (const size of [1280, 960, 720, 480]) {
        const scale = Math.min(
          1,
          size / Math.max(original.width, original.height),
        );
        const result = await manipulateAsync(
          asset.uri,
          [
            {
              resize: {
                width: Math.max(1, Math.round(original.width * scale)),
                height: Math.max(1, Math.round(original.height * scale)),
              },
            },
          ],
          { format: SaveFormat.JPEG, compress: 0.8, base64: true },
        );
        if (result.base64 && result.base64.length <= 76000) {
          setValue("poster", result.base64);
          setValue("imageUrl", "");
          return;
        }
      }
      throw Error("Choose a smaller poster.");
    } catch (e) {
      Alert.alert(
        "Unable to use poster",
        e instanceof Error ? e.message : "Choose another image.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function publish() {
    if (!organizer || author.current !== did || !review || sending.current)
      return;
    sending.current = true;
    setBusy(true);
    try {
      const uri = await createEvent(eventPayload(review));
      void client.invalidateQueries({ queryKey: ["artistEvents"] });
      nav.replace("EventDetails", { uri });
    } catch (e) {
      Alert.alert(
        "Publication failed",
        axios.isAxiosError(e)
          ? (e.response?.data?.message ?? "Check your events before retrying.")
          : "Check your connection before retrying.",
      );
      sending.current = false;
      setBusy(false);
    }
  }
  function field(
    name: FieldPath<Form>,
    label: string,
    choices?: readonly string[],
  ) {
    return (
      <Controller
        key={name}
        name={name}
        control={control}
        render={({ field: f, fieldState }) => {
          const value = typeof f.value === "string" ? f.value : "";
          return (
            <View style={{ gap: 6 }}>
              <Text style={s.strong}>{label}</Text>
              {choices ? (
                <Chips
                  items={choices}
                  value={value}
                  onChange={(v) => {
                    f.onChange(v);
                    if (name === "mode" && v === "virtual")
                      unregister([
                        "venue",
                        "locality",
                        "street",
                        "postalCode",
                        "region",
                        "country",
                        "latitude",
                        "longitude",
                      ]);
                    if (name === "mode" && v === "inperson")
                      unregister("streamUrl");
                  }}
                />
              ) : name.endsWith("startsAt") || name === "endsAt" ? (
                <DateField
                  label={label}
                  value={value}
                  initial={name === "startsAt" ? undefined : start}
                  onChange={f.onChange}
                />
              ) : (
                <TextInput
                  ref={f.ref}
                  accessibilityLabel={label}
                  style={[
                    s.input,
                    name === "description" && {
                      height: 105,
                      textAlignVertical: "top",
                    },
                  ]}
                  multiline={name === "description"}
                  keyboardType={/Url$|website/.test(name) ? "url" : "default"}
                  autoCapitalize={
                    name === "country"
                      ? "characters"
                      : /Url$|website/.test(name)
                        ? "none"
                        : "sentences"
                  }
                  value={value}
                  onBlur={f.onBlur}
                  onChangeText={f.onChange}
                />
              )}
              {fieldState.error && (
                <Text style={s.link}>{fieldState.error.message}</Text>
              )}
            </View>
          );
        }}
      />
    );
  }
  return (
    <SafeAreaView style={s.screen} edges={["top", "left", "right"]}>
      <Header title={review ? "Review event" : "Create event"} />
      {!organizer || author.current !== did ? (
        <Text style={s.body}>
          Event publishing is restricted to approved organizers.
        </Text>
      ) : (
        <ScrollView
          ref={scroll}
          contentContainerStyle={s.body}
          keyboardShouldPersistTaps="handled"
          pointerEvents={busy ? "none" : "auto"}
        >
          <Text style={s.muted}>
            Publishing as @{handle} · All times are local
          </Text>
          {image && /^(https?:\/\/|data:image\/jpeg;)/i.test(image) && (
            <Image
              source={{ uri: image }}
              contentFit="contain"
              style={{ height: 190, borderRadius: 14 }}
            />
          )}
          {review ? (
            <View style={s.card}>
              <Text style={s.title}>{review.name}</Text>
              <Text style={s.link}>
                {[review.kind, review.genre, review.status]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
              <Text>
                {dayjs(review.startsAt).format("ddd, MMM D YYYY · HH:mm")}
                {review.endsAt &&
                  " – " + dayjs(review.endsAt).format("MMM D, HH:mm")}
              </Text>
              <Text>
                {[
                  review.venue,
                  review.street,
                  review.locality,
                  review.region,
                  review.postalCode,
                  review.country,
                  review.streamUrl,
                ]
                  .filter(Boolean)
                  .join(", ")}
              </Text>
              {!!review.description && <Text>{review.description}</Text>}
              <Text style={s.heading}>Lineup</Text>
              {review.artists.map((a, i) => (
                <Text key={i}>
                  {[
                    a.name,
                    a.role,
                    a.stage,
                    a.startsAt && dayjs(a.startsAt).format("HH:mm"),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
              ))}
              <Text>
                {[review.ticketsUrl, review.website, review.ticketmaster]
                  .filter(Boolean)
                  .join("\n")}
              </Text>
              <Text style={s.muted}>
                This event will be published publicly on your account.
              </Text>
              <Button
                title={busy ? "Publishing…" : "Publish event"}
                disabled={busy}
                primary
                onPress={publish}
              />
              <Button
                title="Edit"
                onPress={() => {
                  setReview(null);
                  top();
                }}
              />
            </View>
          ) : (
            <>
              {field("name", "Event name *")}
              {field("kind", "Event type", eventKinds)}
              {field("genre", "Genre")}
              {field("description", "Description")}
              <Text style={s.heading}>Date and time</Text>
              <Text style={s.muted}>
                Times are in {Intl.DateTimeFormat().resolvedOptions().timeZone}.
              </Text>
              {field("startsAt", "Starts *")}
              {field("endsAt", "Ends")}
              {field("status", "Status", eventStatuses)}
              {field("mode", "Attendance", ["inperson", "virtual", "hybrid"])}
              <Text style={s.heading}>Location</Text>
              {mode !== "virtual" && (
                <>
                  {field("venue", "Venue *")}
                  {field("street", "Street")}
                  {field("locality", "City *")}
                  {field("region", "State or region")}
                  {field("country", "Country code (US, GB, FR…) *")}
                  {field("postalCode", "Postal code")}
                  {field("latitude", "Latitude")}
                  {field("longitude", "Longitude")}
                </>
              )}
              {mode !== "inperson" && field("streamUrl", "Stream URL *")}
              <Text style={s.heading}>Lineup</Text>
              {fields.map((a, i) => (
                <View key={a.id} style={s.card}>
                  <Text style={s.strong}>Artist {i + 1} *</Text>
                  <ArtistName control={control} index={i} />
                  {field(`artists.${i}.role`, "Role", billing)}
                  {field(`artists.${i}.stage`, "Stage")}
                  {field(`artists.${i}.startsAt`, "Set time")}
                  {fields.length > 1 && (
                    <View style={s.wrap}>
                      {i > 0 && (
                        <Button
                          title="Move up"
                          onPress={() => move(i, i - 1)}
                        />
                      )}
                      {i < fields.length - 1 && (
                        <Button
                          title="Move down"
                          onPress={() => move(i, i + 1)}
                        />
                      )}
                      <Button title="Remove" onPress={() => remove(i)} />
                    </View>
                  )}
                </View>
              ))}
              {fields.length < 50 && (
                <Button
                  title="Add artist"
                  onPress={() => append({ name: "", role: "support" })}
                />
              )}
              <Text style={s.heading}>Poster</Text>
              {poster ? (
                <>
                  <Image
                    source={{ uri: image }}
                    style={{ height: 140 }}
                    contentFit="contain"
                  />
                  {field("posterAlt", "Image description")}
                  <Button
                    title="Remove poster"
                    onPress={() => unregister(["poster", "posterAlt"])}
                  />
                </>
              ) : (
                <>
                  <Button
                    title={busy ? "Preparing…" : "Choose poster"}
                    onPress={chooseImage}
                  />
                  {field("imageUrl", "Or use an image URL")}
                </>
              )}
              <Text style={s.heading}>Tickets and links</Text>
              {field("ticketsUrl", "Ticket URL")}
              {field("website", "Event website")}
              {field("ticketmaster", "Ticketmaster ID")}
              <Button
                primary
                title="Review event"
                onPress={handleSubmit(
                  (data) => {
                    setReview(data);
                    top();
                  },
                  () =>
                    Alert.alert(
                      "Check the highlighted fields",
                      "Enter the event details, location and at least one artist.",
                    ),
                )}
              />
            </>
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}
