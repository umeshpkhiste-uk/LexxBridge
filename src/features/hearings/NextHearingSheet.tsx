import Ionicons from "@expo/vector-icons/Ionicons";
import DateTimePicker, { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { dateLocale } from "@/shared/i18n/instance";
import { Platform, StyleSheet, Text, View } from "react-native";
import { Pressable } from "@/shared/ui/Pressable";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { friendlyErrorMessage } from "@/shared/lib/errors";
import { AppModal } from "@/shared/ui/AppModal";
import { Button } from "@/shared/ui/Button";
import { alertMessage } from "@/shared/lib/alert";
import { useTheme } from "@/shared/ui/theme";
import { setNextHearing } from "./api";
import { offerPaymentReminder } from "./paymentReminder";
import { holdLabel } from "@/shared/ui/HoldLabel";

type Props = {
  caseId: string;
  caseTitle?: string;
  /** Current next hearing (ISO), used as the starting value. */
  current: string | null;
  onClose: () => void;
  onSaved: () => void;
};

const pad = (n: number) => String(n).padStart(2, "0");
const toDateInputValue = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toTimeInputValue = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** Default for a new hearing: tomorrow at 10:30, when courts usually sit. */
function defaultDate(current: string | null) {
  if (current && new Date(current) >= new Date()) return new Date(current);
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(10, 30, 0, 0);
  return d;
}

/**
 * Bottom sheet for picking a case's next hearing date and time in place, with
 * Save and Cancel. Mount it only while open, so each opening starts from the
 * current date.
 */
export function NextHearingSheet({ caseId, caseTitle, current, onClose, onSaved }: Props) {
  const { colors, spacing, radius, typography, scheme } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState(() => defaultDate(current));
  const [isSaving, setIsSaving] = useState(false);
  const today = new Date(new Date().setHours(0, 0, 0, 0));

  const save = async () => {
    setIsSaving(true);
    try {
      await setNextHearing(caseId, draft);
      onSaved();
      onClose();
      offerPaymentReminder({ caseId, hearingAt: draft }).catch(() => {});
    } catch (err) {
      alertMessage(t("hearingSheet.saveFailed"), friendlyErrorMessage(err));
    } finally {
      setIsSaving(false);
    }
  };

  const openAndroid = (mode: "date" | "time") =>
    DateTimePickerAndroid.open({
      value: draft,
      mode,
      minimumDate: mode === "date" ? today : undefined,
      onValueChange: (_e, picked) => {
        const next = new Date(draft);
        if (mode === "date") next.setFullYear(picked.getFullYear(), picked.getMonth(), picked.getDate());
        else next.setHours(picked.getHours(), picked.getMinutes(), 0, 0);
        setDraft(next);
      },
    });

  const dateLabel = draft.toLocaleDateString(dateLocale(), { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  const timeLabel = draft.toLocaleTimeString(dateLocale(), { hour: "numeric", minute: "2-digit" });

  return (
    <AppModal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          style={{
            backgroundColor: colors.surface,
            borderTopLeftRadius: radius.lg,
            borderTopRightRadius: radius.lg,
            paddingHorizontal: spacing.md,
            paddingTop: spacing.md,
            paddingBottom: insets.bottom + spacing.md,
          }}
        >
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={[typography.subtitle, { color: colors.textPrimary }]}>{current ? t("hearingSheet.change") : t("hearingSheet.schedule")}</Text>
              {caseTitle ? (
                <Text style={[typography.caption, { color: colors.textSecondary }]} numberOfLines={1}>
                  {caseTitle}
                </Text>
              ) : null}
            </View>
            <Pressable onLongPress={holdLabel(t("common.close"))} onPress={onClose} hitSlop={10} accessibilityLabel={t("common.close")}>
              <Ionicons name="close" size={24} color={colors.textSecondary} />
            </Pressable>
          </View>

          {Platform.OS === "web" ? (
            // @react-native-community/datetimepicker has no web
            // implementation — DateTimePickerAndroid.open() is a silent
            // no-op there, which is why the Android-style rows below did
            // nothing when tapped on web. Use the browser's own native
            // date/time inputs instead, same fix as DateField.web.tsx.
            <View style={{ gap: spacing.sm, marginVertical: spacing.md }}>
              <View style={[styles.androidRow, { borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: spacing.md }]}>
                <Ionicons name="calendar-outline" size={20} color={colors.brand} />
                <input
                  type="date"
                  value={toDateInputValue(draft)}
                  min={toDateInputValue(today)}
                  aria-label={t("hearingSheet.date")}
                  onChange={(e: { target: { value: string } }) => {
                    if (!e.target.value) return;
                    const [y, m, d] = e.target.value.split("-").map(Number);
                    const next = new Date(draft);
                    next.setFullYear(y, m - 1, d);
                    setDraft(next);
                  }}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    height: 46,
                    border: "none",
                    outline: "none",
                    background: "transparent",
                    fontFamily: "-apple-system, Helvetica, Arial, sans-serif",
                    fontSize: 16,
                    color: colors.textPrimary,
                  }}
                />
              </View>
              <View style={[styles.androidRow, { borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: spacing.md }]}>
                <Ionicons name="time-outline" size={20} color={colors.brand} />
                <input
                  type="time"
                  value={toTimeInputValue(draft)}
                  aria-label={t("hearingSheet.time")}
                  onChange={(e: { target: { value: string } }) => {
                    if (!e.target.value) return;
                    const [h, m] = e.target.value.split(":").map(Number);
                    const next = new Date(draft);
                    next.setHours(h, m, 0, 0);
                    setDraft(next);
                  }}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    height: 46,
                    border: "none",
                    outline: "none",
                    background: "transparent",
                    fontFamily: "-apple-system, Helvetica, Arial, sans-serif",
                    fontSize: 16,
                    color: colors.textPrimary,
                  }}
                />
              </View>
            </View>
          ) : Platform.OS === "ios" ? (
            <>
              <DateTimePicker
                value={draft}
                mode="date"
                display="inline"
                minimumDate={today}
                accentColor={colors.brand}
                themeVariant={scheme === "dark" ? "dark" : "light"}
                onValueChange={(_e, picked) => {
                  const next = new Date(draft);
                  next.setFullYear(picked.getFullYear(), picked.getMonth(), picked.getDate());
                  setDraft(next);
                }}
                style={{ alignSelf: "center" }}
              />
              <View style={[styles.timeRow, { borderTopColor: colors.border, paddingVertical: spacing.sm }]}>
                <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>{t("hearingSheet.timeLabel")}</Text>
                <DateTimePicker
                  value={draft}
                  mode="time"
                  display="compact"
                  accentColor={colors.brand}
                  themeVariant={scheme === "dark" ? "dark" : "light"}
                  onValueChange={(_e, picked) => {
                    const next = new Date(draft);
                    next.setHours(picked.getHours(), picked.getMinutes(), 0, 0);
                    setDraft(next);
                  }}
                />
              </View>
            </>
          ) : (
            <View style={{ gap: spacing.sm, marginVertical: spacing.md }}>
              {(["date", "time"] as const).map((mode) => (
                <Pressable
                  key={mode}
                  onPress={() => openAndroid(mode)}
                  style={[styles.androidRow, { borderColor: colors.border, borderRadius: radius.md, padding: spacing.md }]}
                >
                  <Ionicons name={mode === "date" ? "calendar-outline" : "time-outline"} size={20} color={colors.brand} />
                  <Text style={[typography.body, { flex: 1, color: colors.textPrimary }]}>{mode === "date" ? dateLabel : timeLabel}</Text>
                  <Ionicons name="chevron-down" size={18} color={colors.textSecondary} />
                </Pressable>
              ))}
            </View>
          )}

          <Text style={[typography.caption, { color: colors.textSecondary, textAlign: "center", marginVertical: spacing.sm }]}>
            {dateLabel} · {timeLabel}
          </Text>
          <View style={{ gap: spacing.xs }}>
            <Button label={t("common.save")} onPress={save} loading={isSaving} pill />
            <Button label={t("common.cancel")} variant="ghost" onPress={onClose} />
          </View>
        </Pressable>
      </Pressable>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(15, 23, 42, 0.4)" },
  header: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  timeRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderTopWidth: StyleSheet.hairlineWidth },
  androidRow: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1 },
});
