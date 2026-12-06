import Ionicons from "@expo/vector-icons/Ionicons";
import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Pressable } from "@/shared/ui/Pressable";
import { useTranslation } from "react-i18next";
import { weekdayNames } from "@/features/calendar/MonthCalendar";
import { dateLocale } from "@/shared/i18n/instance";
import { useTheme } from "@/shared/ui/theme";
import { holdLabel } from "@/shared/ui/HoldLabel";


function startOfDay(date: Date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}
function isSameDay(a: Date, b: Date) {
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
  /** Dates (any time of day) that have at least one to-do, for the dot under the number. */
  markedDates: Date[];
  onSelectDate: (date: Date) => void;
  onChangeMonth: (delta: number) => void;
  /** Tapping the month heading jumps back to today. */
  onToday: () => void;
};

/** Full month calendar for picking a day to manage its to-do list — the
 * selected day gets a solid brand circle, days with to-dos get a soft dot. */
export function TaskMonthCalendar({ visibleMonth, selectedDate, markedDates, onSelectDate, onChangeMonth, onToday }: Props) {
  const { colors, spacing, typography } = useTheme();
  const { t } = useTranslation();
  const locale = dateLocale();
  const weekdays = useMemo(() => weekdayNames(locale), [locale]);
  const cells = useMemo(() => monthCells(visibleMonth), [visibleMonth]);
  const markedKeys = useMemo(() => new Set(markedDates.map(dayKey)), [markedDates]);

  const today = new Date();

  return (
    <View>
      <View style={styles.header}>
        <Pressable repeatable onLongPress={holdLabel(t("calendar.previousMonth"))} onPress={() => onChangeMonth(-1)} style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }} accessibilityLabel={t("calendar.previousMonth")}>
          <Ionicons name="chevron-back" size={22} color={colors.textPrimary} />
        </Pressable>
        <Pressable onPress={onToday} accessibilityLabel={t("calendar.goToToday")}>
          <Text style={[typography.title, { color: colors.textPrimary }]}>
            {visibleMonth.toLocaleDateString(locale, { month: "long", year: "numeric" })}
          </Text>
        </Pressable>
        <Pressable repeatable onLongPress={holdLabel(t("calendar.nextMonth"))} onPress={() => onChangeMonth(1)} style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }} accessibilityLabel={t("calendar.nextMonth")}>
          <Ionicons name="chevron-forward" size={22} color={colors.textPrimary} />
        </Pressable>
      </View>

      <View style={[styles.row, { marginTop: spacing.lg }]}>
        {weekdays.map((w) => (
          <Text key={w} style={[typography.body, styles.cell, { color: colors.textSecondary }]}>
            {w}
          </Text>
        ))}
      </View>
      {/* Rows of 7 sharing the width: percentage widths wrapped Saturday onto the next line on some Android screens. */}
      <View style={{ marginTop: spacing.sm }}>
        {Array.from({ length: cells.length / 7 }, (_, row) => (
          <View key={row} style={styles.row}>
        {cells.slice(row * 7, row * 7 + 7).map((date, col) => {
          const i = row * 7 + col;
          if (!date) return <View key={`empty-${i}`} style={styles.dayCell} />;
          const selected = isSameDay(date, selectedDate);
          const isToday = isSameDay(date, today);
          const hasTasks = markedKeys.has(dayKey(date));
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
                  { backgroundColor: selected ? colors.brandFill : hasTasks ? colors.surfaceAlt : "transparent" },
                  // Today: a gold ring (unless it's the selected day, which is filled).
                  !selected && isToday && { borderWidth: 2, borderColor: colors.accent },
                ]}
              >
                <Text
                  style={[
                    typography.subtitle,
                    { fontWeight: isToday ? "700" : "500", color: selected ? colors.textInverse : hasTasks ? colors.brand : colors.textPrimary },
                  ]}
                >
                  {date.getDate()}
                </Text>
              </View>
              <View style={styles.dot}>
                {!selected && hasTasks ? <View style={[styles.dotShape, { backgroundColor: colors.accent }]} /> : null}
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
  dot: { height: 6, marginTop: 2, alignItems: "center", justifyContent: "center" },
  dotShape: { width: 5, height: 5, borderRadius: 2.5 },
});
