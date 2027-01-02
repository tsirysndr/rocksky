import Feather from "@expo/vector-icons/Feather";
import { type RouteProp, useRoute } from "@react-navigation/native";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";
import { Image } from "expo-image";
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  Share,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";
import { deleteEvent, getEvent } from "../../api/events";
import EventRsvpButton from "../../components/EventRsvpButton";
import { Text } from "../../components/Text";
import type { RootStackParamList } from "../../Navigation";
import { colors as c } from "../../theme";
import {
  canRemoveEvent,
  removalWarning,
  eventDetails,
  eventLocation,
  eventPath,
  placeOf,
  venueOf,
} from "../../types/event";
import {
  Button,
  Header,
  Poster,
  openLink,
  s,
  useEventsNavigation,
  useViewer,
} from "./common";

const calendarTime = (value: string) =>
  new Date(value).toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
export default function EventDetails() {
  const nav = useEventsNavigation();
  const {
    params: { uri },
  } = useRoute<RouteProp<RootStackParamList, "EventDetails">>();
  const { did, organizer } = useViewer();
  const client = useQueryClient();
  const removal = useMutation({
    retry: false,
    mutationFn: deleteEvent,
    onSuccess: (_, deletedUri) => {
      void client.invalidateQueries({ queryKey: ["artistEvents"] });
      client.removeQueries({
        queryKey: ["event"],
        predicate: (q) =>
          (q.state.data as { uri?: string } | undefined)?.uri === deletedUri,
      });
      if (nav.canGoBack()) nav.goBack();
      else nav.replace("Events");
    },
    onError: (error) =>
      Alert.alert(
        "Removal failed",
        (error as { response?: { data?: { message?: string } } }).response?.data
          ?.message ||
          "Could not confirm event removal. Refresh before retrying.",
      ),
  });
  const query = useQuery({
    queryKey: ["event", uri, did],
    queryFn: ({ signal }) => getEvent(uri, signal),
    retry: 2,
  });
  const e = query.data;
  if (!e)
    return (
      <SafeAreaView style={s.screen}>
        <Header title="Event" />
        <View style={s.body}>
          {query.isPending ? (
            <ActivityIndicator color={c.primary} />
          ) : (
            <>
              <Text>This event is unavailable.</Text>
              <Button title="Retry" onPress={() => void query.refetch()} />
            </>
          )}
        </View>
      </SafeAreaView>
    );
  const url = "https://rocksky.app" + eventPath(e);
  const loc = eventLocation(e);
  const place = placeOf(e);
  const details = eventDetails(e);
  const ended = !!e.endsAt && Date.parse(e.endsAt) < Date.now();
  const cancelled = details.status === "cancelled";
  const host = e.organizerHandle || e.organizerDid;
  const stream = e.locations.find(
    (l) => l.uri && /^https?:\/\//i.test(l.uri),
  )?.uri;
  const website = e.uris.find(
    (l) =>
      /^https?:\/\//i.test(l.uri) && l.uri !== e.ticketsUrl && l.uri !== stream,
  )?.uri;
  function addToCalendar() {
    if (!e?.startsAt) return;
    const end = e.endsAt || dayjs(e.startsAt).add(1, "hour").toISOString();
    const params = new URLSearchParams({
      action: "TEMPLATE",
      text: e.name,
      location: venueOf(e),
      details: url,
      dates: calendarTime(e.startsAt) + "/" + calendarTime(end),
    });
    openLink(
      "https://calendar.google.com/calendar/render?" + params.toString(),
    );
  }
  return (
    <SafeAreaView style={s.screen} edges={["top", "left", "right"]}>
      <Header title="Event">
        {organizer && canRemoveEvent(e, did) && (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Remove event"
            disabled={removal.isPending}
            style={{ padding: 10 }}
            onPress={() =>
              Alert.alert("Remove event?", removalWarning(e), [
                { text: "Cancel", style: "cancel" },
                {
                  text: "Remove event",
                  style: "destructive",
                  onPress: () => removal.mutate(e.uri),
                },
              ])
            }
          >
            {removal.isPending ? (
              <ActivityIndicator color={c.primary} />
            ) : (
              <Feather name="trash-2" color={c.primary} size={21} />
            )}
          </TouchableOpacity>
        )}
        <TouchableOpacity
          accessibilityLabel="Share event"
          hitSlop={10}
          onPress={() => void Share.share({ message: e.name + "\n" + url })}
        >
          <Feather name="share-2" color={c.text} size={21} />
        </TouchableOpacity>
      </Header>
      <ScrollView
        contentContainerStyle={s.body}
        refreshControl={
          <RefreshControl
            refreshing={query.isRefetching}
            onRefresh={() => void query.refetch()}
          />
        }
      >
        <Poster event={e} full style={{ height: 260 }} />
        <Text style={[s.link, { textTransform: "capitalize" }]}>
          {[details.status || (ended ? "Ended" : ""), e.kind, e.genre]
            .filter(Boolean)
            .join(" · ")}
        </Text>
        <Text style={[s.title, { fontSize: 28 }]}>{e.name}</Text>
        <View style={s.row}>
          <Feather name="calendar" size={21} color={c.primary} />
          <View style={{ flex: 1 }}>
            <Text mono style={s.strong}>
              {details.date}
            </Text>
            {e.startsAt && (
              <Text mono style={s.muted}>
                {dayjs(e.startsAt).format("HH:mm")}
                {e.endsAt
                  ? " – " +
                    dayjs(e.endsAt).format(
                      dayjs(e.endsAt).isSame(e.startsAt, "day")
                        ? "HH:mm"
                        : "MMM D, HH:mm",
                    )
                  : ""}{" "}
                · Local time
              </Text>
            )}
          </View>
        </View>
        <View style={s.row}>
          <Feather name="map-pin" size={21} color={c.primary} />
          <Text style={[s.strong, { flex: 1 }]}>{venueOf(e)}</Text>
        </View>
        <View style={s.wrap}>
          {!cancelled && e.ticketsUrl && /^https?:\/\//i.test(e.ticketsUrl) && (
            <Button
              title="Get tickets ↗"
              primary
              onPress={() => openLink(e.ticketsUrl!)}
            />
          )}
          {!cancelled && stream && (
            <Button title="Open stream ↗" onPress={() => openLink(stream)} />
          )}
          {website && (
            <Button title="Website ↗" onPress={() => openLink(website)} />
          )}
          {!cancelled && e.startsAt && (
            <Button title="Add to calendar" onPress={addToCalendar} />
          )}
        </View>
        {!cancelled && !ended && (
          <View style={[s.card, s.row]}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={s.strong}>Are you going?</Text>
              <Text style={s.muted}>
                {e.rsvpCounts?.going ?? 0} going ·{" "}
                {e.rsvpCounts?.interested ?? 0} interested
              </Text>
            </View>
            <EventRsvpButton event={e} />
          </View>
        )}
        {!!e.description && (
          <>
            <Text style={s.heading}>About</Text>
            <Text selectable style={{ lineHeight: 23, fontSize: 16 }}>
              {e.description}
            </Text>
          </>
        )}
        {!!e.artists?.length && <Text style={s.heading}>Lineup</Text>}
        {e.artists?.map((artist, i) => (
          <TouchableOpacity
            key={i}
            disabled={!artist.uri}
            onPress={() => nav.navigate("ArtistDetails", { uri: artist.uri! })}
            style={s.row}
          >
            {artist.picture ? (
              <Image
                source={{ uri: artist.picture }}
                style={{ width: 48, height: 48, borderRadius: 24 }}
              />
            ) : (
              <Feather name="mic" size={23} color={c.textMuted} />
            )}
            <View style={{ flex: 1 }}>
              <Text style={s.strong}>{artist.name}</Text>
              <Text style={s.muted}>
                {[artist.role, artist.stage].filter(Boolean).join(" · ")}
                {artist.startsAt && (
                  <Text mono style={s.muted}>
                    {artist.role || artist.stage ? " · " : ""}
                    {dayjs(artist.startsAt).format("HH:mm")}
                  </Text>
                )}
              </Text>
            </View>
            {artist.uri && (
              <Feather name="chevron-right" size={18} color={c.textMuted} />
            )}
          </TouchableOpacity>
        ))}
        {host && (
          <>
            <Text style={s.heading}>Hosted by</Text>
            <TouchableOpacity
              style={s.row}
              onPress={() =>
                nav.navigate(
                  "UserProfile",
                  e.organizerDid ? { did: e.organizerDid } : { handle: host },
                )
              }
            >
              {e.organizerAvatarUrl && (
                <Image
                  source={{ uri: e.organizerAvatarUrl }}
                  style={{ width: 44, height: 44, borderRadius: 22 }}
                />
              )}
              <View>
                <Text style={s.strong}>{e.organizerName || host}</Text>
                <Text style={s.muted}>@{host}</Text>
              </View>
            </TouchableOpacity>
          </>
        )}
        {loc && (
          <>
            <Text style={s.heading}>Location</Text>
            {loc.embed && (
              <View
                style={{
                  height: 215,
                  borderRadius: 14,
                  overflow: "hidden",
                  backgroundColor: c.surface,
                }}
              >
                <WebView
                  source={{ uri: loc.embed }}
                  originWhitelist={["https://www.openstreetmap.org"]}
                  onShouldStartLoadWithRequest={(req) =>
                    req.url.startsWith(
                      "https://www.openstreetmap.org/export/embed.html?",
                    )
                  }
                  injectedJavaScript={
                    'document.documentElement.style.filter="invert(1) hue-rotate(40deg) brightness(1.15) contrast(0.9)";true;'
                  }
                  style={{ backgroundColor: c.surface }}
                />
              </View>
            )}
            <Text selectable style={s.strong}>
              {loc.label}
            </Text>
            <View style={s.wrap}>
              <Button
                title="Google Maps ↗"
                onPress={() => openLink(loc.google)}
              />
              <Button
                title="OpenStreetMap ↗"
                onPress={() => openLink(loc.osm)}
              />
            </View>
            {place.locality && (
              <TouchableOpacity
                onPress={() =>
                  nav.push("Events", {
                    city: place.locality,
                    country: place.country,
                  })
                }
              >
                <Text style={s.link}>More events in {place.locality} →</Text>
              </TouchableOpacity>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
