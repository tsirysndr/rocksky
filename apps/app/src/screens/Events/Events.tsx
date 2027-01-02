import Feather from "@expo/vector-icons/Feather";
import { type RouteProp, useRoute } from "@react-navigation/native";
import { useInfiniteQuery } from "@tanstack/react-query";
import dayjs from "dayjs";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  ScrollView,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { eventKinds } from "../../../../shared/eventForm";
import { listEvents } from "../../api/events";
import { Text } from "../../components/Text";
import type { RootStackParamList } from "../../Navigation";
import { colors as c } from "../../theme";
import {
  dateRange,
  matches,
  placeOf,
  venueOf,
  type ArtistEvent,
} from "../../types/event";
import {
  Button,
  Chips,
  Header,
  Poster,
  s,
  useEventsNavigation,
  useViewer,
} from "./common";

const dates = {
  "All dates": "",
  Today: "today",
  Tomorrow: "tomorrow",
  "This weekend": "weekend",
  "Next 7 days": "week",
};
const genres = [
  "All genres",
  "Alternative",
  "Classical",
  "Country",
  "Dance/Electronic",
  "Folk",
  "Hip-Hop/Rap",
  "Jazz",
  "Latin",
  "Metal",
  "Pop",
  "R&B",
  "Rock",
  "World",
];
const limit = 100;
const time = (e: ArtistEvent) =>
  e.startsAt
    ? dayjs(e.startsAt).format("ddd, MMM D · HH:mm")
    : "Date to be announced";
export default function Events() {
  const nav = useEventsNavigation();
  const { did, organizer } = useViewer();
  const { params } = useRoute<RouteProp<RootStackParamList, "Events">>();
  const [city, setCity] = useState(params?.city ?? "");
  const [country, setCountry] = useState(params?.country ?? "");
  const [draft, setDraft] = useState("");
  const [q, setQuery] = useState("");
  const [filters, setFilters] = useState(false);
  const [kind, setKind] = useState("All types");
  const [genre, setGenre] = useState("All genres");
  const [when, setWhen] = useState("All dates");
  const [scope, setScope] = useState("For you");
  const mine = !!did && scope === "My RSVPs";
  const list = useRef<FlatList<ArtistEvent>>(null);
  const { width } = useWindowDimensions();
  const tile = Math.min(320, width * 0.76);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setTimeout(() => setQuery(draft.trim()), 250);
    return () => clearTimeout(t);
  }, [draft]);
  const filtersApi = {
    ...dateRange(dates[when as keyof typeof dates], now),
    genre: genre === genres[0] ? undefined : genre,
    kind: kind === "All types" ? undefined : kind,
    personalized: did && scope === "For you" ? true : undefined,
    rsvpBy: mine ? did : undefined,
  };
  const query = useInfiniteQuery({
    queryKey: ["artistEvents", { directory: filtersApi }, did],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) =>
      listEvents({ ...filtersApi, limit, offset: pageParam }, signal),
    getNextPageParam: (page, _pages, offset) =>
      page.length === limit ? offset + limit : undefined,
    staleTime: 120000,
    retry: 1,
  });
  const events = useMemo(
    () => [
      ...new Map(
        (query.data?.pages.flat() ?? [])
          .filter(
            (e) =>
              !e.status?.endsWith("#cancelled") &&
              (when === "All dates" || e.startsAt),
          )
          .map((e) => [e.uri, e]),
      ).values(),
    ],
    [query.data, when],
  );
  const results = useMemo(
    () =>
      events.filter((e) =>
        matches(e, q, city.trim(), country.trim().toUpperCase()),
      ),
    [events, q, city, country],
  );
  const cities = useMemo(() => {
    const unique = new Map<string, ReturnType<typeof placeOf>>();
    for (const event of events) {
      const p = placeOf(event);
      if (p.locality) unique.set(p.locality + " " + p.country, p);
      if (unique.size >= 10) break;
    }
    return [...unique.values()];
  }, [events]);
  const active = !!(
    when !== "All dates" ||
    q ||
    city ||
    country ||
    filtersApi.genre ||
    filtersApi.kind ||
    mine
  );
  const [visible, setVisible] = useState(24);
  const filterKey = JSON.stringify([filtersApi, city, country, q]);
  useEffect(() => {
    setVisible(24);
    list.current?.scrollToOffset({ offset: 0, animated: false });
  }, [filterKey]);
  useEffect(() => {
    if (
      results.length < visible &&
      !query.isFetching &&
      query.hasNextPage &&
      !query.isError &&
      q === draft.trim()
    )
      void query.fetchNextPage();
  }, [
    results.length,
    visible,
    query.isFetching,
    query.hasNextPage,
    query.isError,
    query.fetchNextPage,
    q,
    draft,
  ]);
  function clear() {
    setDraft("");
    setQuery("");
    setCity("");
    setCountry("");
    setKind("All types");
    setGenre(genres[0]);
    setScope("For you");
    setWhen("All dates");
  }
  const details = (e: ArtistEvent) => nav.push("EventDetails", { uri: e.uri });
  return (
    <SafeAreaView style={s.screen} edges={["top", "left", "right"]}>
      <Header title="Events">
        {organizer && (
          <Button
            title="Create event"
            primary
            onPress={() => nav.navigate("CreateEvent")}
          />
        )}
      </Header>
      <FlatList
        ref={list}
        data={results.slice(0, visible)}
        keyExtractor={(e) => e.uri}
        contentContainerStyle={s.body}
        keyboardShouldPersistTaps="handled"
        onRefresh={() => {
          setNow(new Date());
        }}
        refreshing={query.isRefetching && !query.isFetchingNextPage}
        onEndReachedThreshold={0.55}
        onEndReached={() => {
          if (
            visible < results.length ||
            (query.hasNextPage && !query.isFetching && !query.isError)
          )
            setVisible((n) => n + 24);
        }}
        ListHeaderComponent={
          <View style={{ gap: 13 }}>
            <View style={[s.row, s.input, { paddingVertical: 0 }]}>
              <Feather name="search" color={c.textMuted} size={19} />
              <TextInput
                style={{ flex: 1, color: c.text, fontSize: 15, height: 46 }}
                placeholder="Search artists, events, venues…"
                accessibilityLabel="Search events"
                placeholderTextColor={c.textMuted}
                value={draft}
                onChangeText={setDraft}
              />
              {!!draft && (
                <TouchableOpacity
                  accessibilityLabel="Clear search"
                  onPress={() => setDraft("")}
                >
                  <Feather name="x" color={c.text} size={18} />
                </TouchableOpacity>
              )}
              <TouchableOpacity
                accessibilityLabel="Filters"
                hitSlop={8}
                onPress={() => setFilters(!filters)}
              >
                <Feather
                  name="sliders"
                  color={filters || active ? c.primary : c.text}
                  size={20}
                />
              </TouchableOpacity>
            </View>
            <Chips
              mono
              items={Object.keys(dates)}
              value={when}
              onChange={setWhen}
            />
            {filters && (
              <View style={s.card}>
                {did && (
                  <Chips
                    items={["For you", "All events", "My RSVPs"]}
                    value={scope}
                    onChange={setScope}
                  />
                )}
                <View style={s.row}>
                  <TextInput
                    placeholder="City"
                    accessibilityLabel="City"
                    style={[s.input, { flex: 1 }]}
                    placeholderTextColor={c.textMuted}
                    value={city}
                    onChangeText={setCity}
                  />
                  <TextInput
                    placeholder="Country code"
                    accessibilityLabel="Country code"
                    autoCapitalize="characters"
                    maxLength={2}
                    style={s.input}
                    placeholderTextColor={c.textMuted}
                    value={country}
                    onChangeText={setCountry}
                  />
                </View>
                <Chips
                  items={["All types", ...eventKinds]}
                  value={kind}
                  onChange={setKind}
                />
                <Chips items={genres} value={genre} onChange={setGenre} />
              </View>
            )}
            {(active || scope === "All events") && (
              <View style={[s.row, { justifyContent: "space-between" }]}>
                <Text style={[s.muted, { flex: 1 }]}>
                  {[
                    city,
                    country,
                    filtersApi.kind,
                    filtersApi.genre,
                    scope !== "For you" && scope,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
                <Button title="Clear filters" onPress={clear} />
              </View>
            )}
            {!active && events.length > 0 && (
              <>
                <Text style={s.heading}>Highlights</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  snapToInterval={tile + 14}
                  decelerationRate="fast"
                  contentContainerStyle={{ gap: 14 }}
                >
                  {events.slice(0, 8).map((e) => (
                    <TouchableOpacity
                      key={e.uri}
                      onPress={() => details(e)}
                      style={{ width: tile, gap: 5 }}
                    >
                      <Poster
                        event={e}
                        style={{ width: tile, aspectRatio: 1.7 }}
                      />
                      <Text mono style={s.link}>
                        {time(e)}
                      </Text>
                      <Text numberOfLines={2} style={s.strong}>
                        {e.name}
                      </Text>
                      <Text style={s.muted} numberOfLines={1}>
                        {venueOf(e)}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
                {cities.length > 0 && (
                  <>
                    <Text style={s.heading}>Explore cities</Text>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={{ gap: 8 }}
                    >
                      {cities.map((p) => (
                        <Button
                          key={p.locality + " " + p.country}
                          title={[p.locality, p.country]
                            .filter(Boolean)
                            .join(", ")}
                          onPress={() => {
                            setCity(p.locality!);
                            setCountry(p.country ?? "");
                          }}
                        />
                      ))}
                    </ScrollView>
                  </>
                )}
              </>
            )}
            <Text style={s.heading}>
              {active ? "Results" : "Upcoming events"}
            </Text>
            <Text style={s.muted}>Times shown in your local time zone</Text>
          </View>
        }
        renderItem={({ item: e }) => (
          <TouchableOpacity onPress={() => details(e)} style={s.row}>
            <Poster event={e} style={{ width: 78, height: 84 }} />
            <View style={{ flex: 1, gap: 3 }}>
              <Text mono style={[s.link, { fontSize: 13 }]}>
                {time(e)}
              </Text>
              <Text numberOfLines={2} style={s.strong}>
                {e.name}
              </Text>
              <Text numberOfLines={2} style={s.muted}>
                {venueOf(e)}
              </Text>
            </View>
            <Feather name="chevron-right" color={c.textMuted} size={18} />
          </TouchableOpacity>
        )}
        ListFooterComponent={
          query.isFetching ? (
            <ActivityIndicator color={c.primary} />
          ) : query.isError ? (
            <Button
              title="Unable to load events · Retry"
              onPress={() =>
                void (query.isFetchNextPageError
                  ? query.fetchNextPage()
                  : query.refetch())
              }
            />
          ) : !results.length ? (
            <View style={s.card}>
              <Text>No matching events.</Text>
              <Button
                title="Show all events"
                onPress={() => {
                  clear();
                  setScope("All events");
                }}
              />
            </View>
          ) : null
        }
      />
    </SafeAreaView>
  );
}
