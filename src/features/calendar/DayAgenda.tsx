import Ionicons from "@expo/vector-icons/Ionicons";
import { Href, router } from "expo-router";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Pressable } from "@/shared/ui/Pressable";
import { useTranslation } from "react-i18next";
import { dateLocale } from "@/shared/i18n/instance";
import { LoadState } from "@/shared/ui/LoadState";
import { useTheme } from "@/shared/ui/theme";
import { AgendaItem } from "./api";
import { isSameDay } from "./MonthCalendar";
import { holdLabel } from "@/shared/ui/HoldLabel";

const TYPE_META: Record<AgendaItem["type"], { label: string; edit: string; icon: keyof typeof Ionicons.glyphMap }> = {
  hearing: { label: "common.hearing", edit: "calendar.editHearing", icon: "briefcase-outline" },
  meeting: { label: "calendar.meeting", edit: "calendar.editMeeting", icon: "calendar-outline" },
};

const EDIT_ROUTE: Record<AgendaItem["type"], (id: string) => Href> = {
  hearing: (id) => `/(app)/hearings/new?id=${id}`,
  meeting: (id) => `/(app)/meetings/new?id=${id}`,
};

const ACCENT = "#6C47F5";
const ITEM_ICON = "#3B82F6";

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString(dateLocale(), { hour: "numeric", minute: "2-digit" });
}

/** "Schedule for <day>" under a month calendar: collapsible list of that
 * day's hearings and meetings, with a + to add a meeting. Personal to-dos
 * are deliberately not shown here — that list stays fully independent. */
export function DayAgenda({
  selectedDate,
  items,
  isLoading,
  error,
  onRetry,
  flush,
}: {
  selectedDate: Date;
  items: AgendaItem[];
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
  /** Nothing above it in its card (the calendar is hidden): no top gap. */
  flush?: boolean;
}) {
  const { colors, spacing, radius, typography } = useTheme();
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(true);
  const dayItems = items.filter((item) => isSameDay(new Date(item.at), selectedDate));
  const title = isSameDay(selectedDate, new Date())
    ? t("calendar.todaysSchedule")
    : t("calendar.scheduleFor", { date: selectedDate.toLocaleDateString(dateLocale(), { day: "numeric", month: "short" }) });

  const onAdd = () => router.push("/(app)/meetings/new");

  return (
    <View>
      <View style={[styles.header, { marginTop: flush ? 0 : spacing.lg }]}>
        <Pressable onPress={() => setIsOpen((open) => !open)} style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
          <Text style={[typography.title, { color: colors.textPrimary }]}>{title}</Text>
          <Ionicons name={isOpen ? "chevron-down" : "chevron-forward"} size={20} color={colors.textPrimary} />
        </Pressable>
        <Pressable
          onLongPress={holdLabel(t("calendar.addMeeting"))}
          onPress={onAdd}
          accessibilityLabel={t("calendar.addMeeting")}
          style={({ pressed }) => [styles.addButton, { backgroundColor: ACCENT, borderRadius: radius.md, opacity: pressed ? 0.85 : 1 }]}
        >
          <Ionicons name="add" size={24} color="#FFFFFF" />
        </Pressable>
      </View>

      {isOpen ? (
        <View style={{ marginTop: spacing.md }}>
          {isLoading || error ? (
            <LoadState error={isLoading ? null : error} onRetry={onRetry} />
          ) : dayItems.length === 0 ? (
            <View style={[styles.itemRow, { borderTopColor: colors.border, paddingVertical: spacing.lg }]}>
              <Text style={[typography.body, { color: colors.textSecondary }]}>{t("calendar.nothingScheduled")}</Text>
            </View>
          ) : (
            dayItems.map((item) => {
              const meta = TYPE_META[item.type];
              return (
                <Pressable
                  key={`${item.type}-${item.id}`}
                  onPress={() => {
                    if (item.type === "hearing") router.push(`/(app)/hearings/${item.id}`);
                    else if (item.caseId) router.push(`/(app)/cases/${item.caseId}`);
                  }}
                  style={[styles.itemRow, { borderTopColor: colors.border, paddingVertical: spacing.md }]}
                >
                  <Ionicons name={meta.icon} size={22} color={ITEM_ICON} style={{ marginTop: 22 }} />
                  <View style={{ flex: 1, marginLeft: spacing.md }}>
                    <Text style={[typography.caption, { color: colors.textSecondary }]}>{t(meta.label)}</Text>
                    <Text style={[typography.bodyStrong, { color: colors.textPrimary, fontSize: 16, textTransform: "capitalize", marginTop: 2 }]}>
                      {item.title}
                    </Text>
                    <Text style={[typography.caption, { color: colors.textSecondary, marginTop: spacing.sm }]}>
                      {formatTime(item.at)}
                      {item.subtitle ? ` · ${item.subtitle}` : ""}
                      {/* A hearing that's no longer ahead says so instead of looking scheduled. */}
                      {item.type === "hearing" && item.status !== "scheduled" ? ` · ${t(`hearingStatus.${item.status}`)}` : ""}
                    </Text>
                  </View>
                  <Pressable
                    onLongPress={holdLabel(t(meta.edit))}
                    onPress={() => router.push(EDIT_ROUTE[item.type](item.id))}
                    hitSlop={10}
                    accessibilityLabel={t(meta.edit)}
                    style={({ pressed }) => [styles.editButton, { backgroundColor: pressed ? colors.border : colors.surfaceAlt }]}
                  >
                    <Ionicons name="create-outline" size={18} color={colors.brand} />
                  </Pressable>
                </Pressable>
              );
            })
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  addButton: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  editButton: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", alignSelf: "center" },
  itemRow: { flexDirection: "row", alignItems: "flex-start", borderTopWidth: StyleSheet.hairlineWidth * 2 },
});
