import Ionicons from "@expo/vector-icons/Ionicons";
import DateTimePicker, { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { useState } from "react";
import { Modal, Platform, StyleSheet, Text, View } from "react-native";
import { Pressable } from "@/shared/ui/Pressable";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "./theme";
import { holdLabel } from "./HoldLabel";
import { dateLocale } from "@/shared/i18n/instance";

export { fromDateOnly, toDateOnly } from "@/shared/lib/dateInput";

type Mode = "date" | "time" | "datetime";

type Props = {
  label: string;
  value: Date | null;
  onChange: (value: Date | null) => void;
  mode?: Mode;
  placeholder?: string;
  minimumDate?: Date;
  maximumDate?: Date;
  /** Shows a clear (×) button once a value is picked. */
  optional?: boolean;
  error?: string;
};

function format(value: Date, mode: Mode) {
  const date = value.toLocaleDateString(dateLocale(), { day: "numeric", month: "short", year: "numeric" });
  const time = value.toLocaleTimeString(dateLocale(), { hour: "numeric", minute: "2-digit" });
  return mode === "date" ? date : mode === "time" ? time : `${date}, ${time}`;
}

/**
 * The app's one way to enter a date or time: a field that opens the native
 * calendar / clock. Android uses the system dialogs (date then time for
 * "datetime"); iOS shows the inline calendar in a bottom sheet.
 */
export function DateField({ label, value, onChange, mode = "date", placeholder, minimumDate, maximumDate, optional, error }: Props) {
  const { colors, spacing, radius, typography, scheme } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [draft, setDraft] = useState<Date>(value ?? new Date());
  const [iosStep, setIosStep] = useState<"date" | "time">("date");

  const open = () => {
    const initial = value ?? new Date();
    if (Platform.OS === "android") {
      const pickTime = (base: Date) =>
        DateTimePickerAndroid.open({
          value: base,
          mode: "time",
          onValueChange: (_e, picked) => {
            const next = new Date(base);
            next.setHours(picked.getHours(), picked.getMinutes(), 0, 0);
            onChange(next);
          },
        });
      if (mode === "time") return pickTime(initial);
      DateTimePickerAndroid.open({
        value: initial,
        mode: "date",
        minimumDate,
        maximumDate,
        onValueChange: (_e, picked) => {
          const next = new Date(picked);
          next.setHours(initial.getHours(), initial.getMinutes(), 0, 0);
          if (mode === "datetime") pickTime(next);
          else onChange(next);
        },
      });
      return;
    }
    setDraft(initial);
    setIosStep(mode === "time" ? "time" : "date");
    setSheetOpen(true);
  };

  const confirmIos = () => {
    if (mode === "datetime" && iosStep === "date") {
      setIosStep("time");
      return;
    }
    onChange(draft);
    setSheetOpen(false);
  };

  return (
    <View style={{ marginBottom: spacing.md }}>
      {label ? <Text style={[typography.label, { color: colors.textSecondary, marginBottom: spacing.xs }]}>{label}</Text> : null}
      <Pressable
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value ? format(value, mode) : t("select.notSelected")}`}
        style={[
          styles.field,
          {
            borderColor: error ? colors.danger : colors.border,
            borderRadius: radius.md,
            backgroundColor: colors.surface,
            paddingHorizontal: spacing.md,
          },
        ]}
      >
        <Ionicons name={mode === "time" ? "time-outline" : "calendar-outline"} size={20} color={colors.brand} />
        <Text style={[typography.body, { flex: 1, color: value ? colors.textPrimary : colors.textSecondary }]}>
          {value ? format(value, mode) : (placeholder ?? (mode === "time" ? t("date.selectTime") : t("date.selectDate")))}
        </Text>
        {optional && value ? (
          <Pressable onLongPress={holdLabel(t("date.clear", { label }))} onPress={() => onChange(null)} hitSlop={10} accessibilityLabel={t("date.clear", { label })}>
            <Ionicons name="close-circle" size={20} color={colors.textSecondary} />
          </Pressable>
        ) : (
          <Ionicons name="chevron-down" size={18} color={colors.textSecondary} />
        )}
      </Pressable>
      {error ? <Text style={[typography.caption, { color: colors.danger, marginTop: 4 }]}>{error}</Text> : null}

      {Platform.OS === "ios" ? (
        <Modal visible={sheetOpen} transparent animationType="slide" onRequestClose={() => setSheetOpen(false)}>
          <Pressable style={styles.backdrop} onPress={() => setSheetOpen(false)}>
            <Pressable
              style={[
                styles.sheet,
                { backgroundColor: colors.surface, paddingBottom: insets.bottom + spacing.sm, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
              ]}
            >
              <View style={[styles.sheetHeader, { borderBottomColor: colors.border, paddingHorizontal: spacing.md }]}>
                <Pressable onPress={() => setSheetOpen(false)} hitSlop={8}>
                  <Text style={[typography.body, { color: colors.textSecondary }]}>{t("common.cancel")}</Text>
                </Pressable>
                <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>{label || t("pe.select")}</Text>
                <Pressable onPress={confirmIos} hitSlop={8}>
                  <Text style={[typography.bodyStrong, { color: colors.brand }]}>
                    {mode === "datetime" && iosStep === "date" ? t("date.next") : t("common.save")}
                  </Text>
                </Pressable>
              </View>
              <DateTimePicker
                value={draft}
                mode={iosStep}
                display={iosStep === "date" ? "inline" : "spinner"}
                minimumDate={minimumDate}
                maximumDate={maximumDate}
                accentColor={colors.brand}
                themeVariant={scheme === "dark" ? "dark" : "light"}
                onValueChange={(_e, picked) => setDraft(picked)}
                style={{ alignSelf: "center" }}
              />
            </Pressable>
          </Pressable>
        </Modal>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, borderWidth: 1 },
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(15, 23, 42, 0.4)" },
  sheet: {},
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
