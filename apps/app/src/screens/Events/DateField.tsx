import Feather from "@expo/vector-icons/Feather";
import dayjs from "dayjs";
import { useState } from "react";
import { Modal, Pressable, ScrollView, View } from "react-native";
import { Text } from "../../components/Text";
import { colors as c } from "../../theme";
import { Button, s } from "./common";

export default function DateField({
  label,
  initial,
  value,
  onChange,
}: {
  label: string;
  initial?: string;
  value?: string;
  onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(dayjs);
  const [month, setMonth] = useState(dayjs);
  const start = month.subtract((month.day() + 6) % 7, "day");
  function show() {
    const date = value
      ? dayjs(value)
      : initial
        ? dayjs(initial).add(label === "Ends" ? 1 : 0, "hour")
        : dayjs().add(1, "hour").startOf("hour");
    setMonth(date.startOf("month"));
    setDraft(date);
    setOpen(true);
  }
  const close = () => setOpen(false);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        style={[s.row, s.input]}
        onPress={show}
      >
        <Feather name="calendar" color={c.textMuted} size={18} />
        <Text mono={!!value} style={{ flexShrink: 1 }}>
          {value
            ? dayjs(value).format("ddd, MMM D YYYY · HH:mm")
            : "Select date and time"}
        </Text>
      </Pressable>
      <Modal
        transparent
        visible={open}
        animationType="fade"
        onRequestClose={close}
      >
        <View
          style={{
            flex: 1,
            justifyContent: "center",
            padding: 16,
            backgroundColor: "#000a",
          }}
        >
          <Pressable
            style={{ position: "absolute", inset: 0 }}
            onPress={close}
            accessibilityLabel="Cancel"
          />
          <ScrollView
            style={{
              maxHeight: "90%",
              flexGrow: 0,
              backgroundColor: c.surface,
              borderRadius: 18,
            }}
            contentContainerStyle={{ padding: 15, gap: 10 }}
          >
            <View style={[s.row, { justifyContent: "space-between" }]}>
              <Button
                title="‹"
                onPress={() => setMonth(month.subtract(1, "month"))}
              />
              <Text mono style={s.strong}>
                {month.format("MMMM YYYY")}
              </Text>
              <Button
                title="›"
                onPress={() => setMonth(month.add(1, "month"))}
              />
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
              {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => (
                <Text
                  mono
                  style={[s.muted, { textAlign: "center", width: "14.28%" }]}
                  key={d}
                >
                  {d}
                </Text>
              ))}
              {Array.from({ length: 42 }, (_, i) => {
                const date = start.add(i, "day");
                const picked = date.isSame(draft, "day");
                return (
                  <Pressable
                    key={i}
                    accessibilityRole="button"
                    accessibilityLabel={date.format("MMMM D YYYY")}
                    accessibilityState={{ selected: picked }}
                    style={{
                      width: "14.28%",
                      minHeight: 38,
                      alignItems: "center",
                      justifyContent: "center",
                      borderRadius: 9,
                      backgroundColor: picked ? c.primary : "transparent",
                    }}
                    onPress={() =>
                      setDraft(date.hour(draft.hour()).minute(draft.minute()))
                    }
                  >
                    <Text
                      mono
                      style={{
                        color:
                          picked || date.isSame(month, "month")
                            ? c.text
                            : c.textMuted,
                      }}
                    >
                      {date.date()}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Text mono style={s.strong}>
              {draft.format("MMM D · HH:mm")}
            </Text>
            {(["hour", "minute"] as const).map((unit) => (
              <View key={unit} style={s.row}>
                <Text style={[s.muted, { width: 52 }]}>
                  {unit === "hour" ? "Hour" : "Minute"}
                </Text>
                <ScrollView
                  horizontal
                  contentOffset={{
                    x: Math.max(0, draft.get(unit) * 50 - 70),
                    y: 0,
                  }}
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 4 }}
                >
                  {Array.from({ length: unit === "hour" ? 24 : 60 }, (_, n) => (
                    <Pressable
                      key={n}
                      style={[
                        s.chip,
                        { width: 46, paddingHorizontal: 0 },
                        draft.get(unit) === n && s.active,
                      ]}
                      onPress={() => setDraft(draft.set(unit, n))}
                    >
                      <Text mono>{String(n).padStart(2, "0")}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            ))}
            <View style={[s.row, { justifyContent: "flex-end" }]}>
              {value && (
                <Button
                  title="Clear"
                  onPress={() => {
                    onChange("");
                    close();
                  }}
                />
              )}
              <Button title="Cancel" onPress={close} />
              <Button
                title="Done"
                primary
                onPress={() => {
                  onChange(draft.second(0).millisecond(0).toISOString());
                  close();
                }}
              />
            </View>
          </ScrollView>
        </View>
      </Modal>
    </>
  );
}
