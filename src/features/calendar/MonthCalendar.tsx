import Ionicons from "@expo/vector-icons/Ionicons";
import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Pressable } from "@/shared/ui/Pressable";
import { useTranslation } from "react-i18next";
import { dateLocale } from "@/shared/i18n/instance";
import { useTheme } from "@/shared/ui/theme";
import { AgendaItem } from "./api";
import { holdLabel } from "@/shared/ui/HoldLabel";

// 29 Nov 2026 is a Sunday: the week from it gives the weekday names in order.
export const weekdayNames = (locale: string) =>
  Array.from({ length: 7 }, (_, i) => new Date(2026, 10, 29 + i).toLocaleDateString(locale, { weekday: "short" }));

export const AGENDA_DOT_COLORS: Record<AgendaItem["type"], string> = {
  hearing: "#7C5CF5",
  meeting: "#22B07D",
};

export function startOfDay(date: Date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}
export function isSameDay(a: Date, b: Date) {
  return startOfDay(a).getTime() === startOfDay(b).getTime();
}
function dayKey(date: Date) {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

/** Day cells for a month grid, with leading nulls so day 1 sits under its weekday. */
function monthCells(month: Date): (Date | null)[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells: (Date | null)[] = Array(first.getDay()).fill(null);
  for (let day = 1; day <= daysInMonth; day++) cells.push(new Date(month.getFullYear(), month.getMonth(), day));
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

type Props = {
  visibleMonth: Date;
  selectedDate: Date;
  items: AgendaItem[];
  onSelectDate: (date: Date) => void;
  onChangeMonth: (delta: number) => void;
  /** Tapping the date heading jumps back to today. */
  onToday: () => void;
};

/** Month view: selected date heading with month arrows, then the grid with
 * coloured dots for hearings, meetings and tasks on each day. */
export function MonthCalendar({ visibleMonth, selectedDate, items, onSelectDate, onChangeMonth, onToday }: Props) {
  const { colors, spacing, typography } = useTheme();
  // useTranslation also re-renders this on a language change, for the dates.
  const { t } = useTranslation();
  const locale = dateLocale();
  const weekdays = useMemo(() => weekdayNames(locale), [locale]);
  const cells = useMemo(() => monthCells(visibleMonth), [visibleMonth]);

  const typesByDay = useMemo(() => {
    const map = new Map<string, Set<AgendaItem["type"]>>();
    for (const item of items) {
      const key = dayKey(new Date(item.at));
      if (!map.has(key)) map.set(key, new Set());
      map.get(key)!.add(item.type);
    }
    return map;
  }, [items]);

  // Full year: "30 Nov, 26" read like the 26th.
  const dateLabel = selectedDate.toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" });
  const weekday = selectedDate.toLocaleDateString(locale, { weekday: "long" });

  const today = new Date();

  return (
    <View>
      <View style={styles.header}>
        <Pressable onPress={onToday} accessibilityLabel={t("calendar.goToToday")}>
          <Text style={[typography.subtitle, { color: colors.textPrimary }]}>
            {`${dateLabel} `}
            <Text style={[typography.body, { color: colors.textSecondary, fontSize: 17 }]}>{weekday}</Text>
          </Text>
        </Pressable>
        <View style={{ flexDirection: "row" }}>
          <Pressable repeatable onLongPress={holdLabel(t("calendar.previousMonth"))} onPress={() => onChangeMonth(-1)} style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }} accessibilityLabel={t("calendar.previousMonth")}>
            <Ionicons name="chevron-back" size={22} color={colors.textPrimary} />
          </Pressable>
          <Pressable repeatable onLongPress={holdLabel(t("calendar.nextMonth"))} onPress={() => onChangeMonth(1)} style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }} accessibilityLabel={t("calendar.nextMonth")}>
            <Ionicons name="chevron-forward" size={22} color={colors.textPrimary} />
          </Pressable>
        </View>
      </View>

      <View style={[styles.row, { marginTop: spacing.lg }]}>
        {weekdays.map((w) => (
          <Text key={w} style={[typography.body, styles.cell, { color: colors.textSecondary }]}>
            {w}
          </Text>
        ))}
      </View>
      {/* Rows of 7 sharing the width: percentage widths (100/7 %) rounded up
          on some Android screens and wrapped Saturday onto the next line. */}
      <View style={{ marginTop: spacing.sm }}>
        {Array.from({ length: cells.length / 7 }, (_, row) => (
          <View key={row} style={styles.row}>
        {/* Today: a gold ring (unless it's the selected day, which is filled). */}
        {cells.slice(row * 7, row * 7 + 7).map((date, col) => {
          const i = row * 7 + col;
          if (!date) return <View key={`empty-${i}`} style={styles.dayCell} />;
          const selected = isSameDay(date, selectedDate);
          const isToday = isSameDay(date, today);
          const types = typesByDay.get(dayKey(date));
          return (
            <Pressable
              key={dayKey(date)}
              onPress={() => onSelectDate(date)}
              style={styles.dayCell}
              accessibilityRole="button"
              accessibilityLabel={`${date.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" })}${isToday ? t("calendar.todaySuffix") : ""}`}
            >
              <View
                style={[
                  styles.dayCircle,
                  selected ? { backgroundColor: colors.textPrimary } : isToday && { borderWidth: 2, borderColor: colors.accent },
                ]}
              >
                <Text
                  style={[typography.subtitle, { fontWeight: isToday ? "700" : "500", color: selected ? colors.surface : colors.textPrimary }]}
                >
                  {date.getDate()}
                </Text>
              </View>
              <View style={styles.dots}>
                {!selected && types
                  ? [...types].map((t) => <View key={t} style={[styles.dot, { backgroundColor: AGENDA_DOT_COLORS[t] }]} />)
                  : null}
              </View>
            </Pressable>
          );
        })}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  row: { flexDirection: "row" },
  cell: { flex: 1, textAlign: "center" },
  dayCell: { flex: 1, alignItems: "center", paddingVertical: 4 },
  dayCircle: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  dots: { flexDirection: "row", gap: 3, height: 6, marginTop: 2 },
  dot: { width: 5, height: 5, borderRadius: 2.5 },
});
