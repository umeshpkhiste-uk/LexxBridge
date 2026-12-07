import * as Crypto from "expo-crypto";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { createHearing, getHearing, updateHearing } from "@/features/hearings/api";
import { offerPaymentReminder } from "@/features/hearings/paymentReminder";
import { friendlyErrorMessage } from "@/shared/lib/errors";
import { Button } from "@/shared/ui/Button";
import { DateField } from "@/shared/ui/DateField";
import { ErrorNotice } from "@/shared/ui/ErrorNotice";
import { ScreenContainer } from "@/shared/ui/ScreenContainer";
import { TextField } from "@/shared/ui/TextField";
import { LoadState } from "@/shared/ui/LoadState";
import { useTheme } from "@/shared/ui/theme";

/** Schedule a hearing, or — with ?id= — edit an existing one. */
export default function NewHearingScreen() {
  const { caseId, id } = useLocalSearchParams<{ caseId?: string; id?: string }>();
  const isEdit = !!id;
  const [newId] = useState(() => Crypto.randomUUID());
  const [loaded, setLoaded] = useState(!isEdit);
  const { spacing } = useTheme();
  const { t } = useTranslation();
  const now = new Date();

  const [resolvedCaseId, setResolvedCaseId] = useState(caseId);
  const [hearingAt, setHearingAt] = useState<Date | null>(now);
  // The saved date, when editing: the WhatsApp reminder is offered only for a new or moved date.
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [court, setCourt] = useState("");
  const [courtroom, setCourtroom] = useState("");
  const [hearingType, setHearingType] = useState("");
  const [purpose, setPurpose] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [touched, setTouched] = useState<{ hearingType?: boolean }>({});

  const hearingTypeError = touched.hearingType && !hearingType.trim() ? t("hearingForm.titleRequired") : null;

  useEffect(() => {
    if (!id) return;
    getHearing(id)
      .then((h) => {
        setResolvedCaseId(h.case_id);
        setHearingAt(new Date(h.hearing_at));
        setSavedAt(new Date(h.hearing_at).getTime());
        setCourt(h.court ?? "");
        setCourtroom(h.courtroom ?? "");
        setHearingType(h.hearing_type ?? "");
        setPurpose(h.purpose ?? "");
      })
      .then(() => setLoaded(true))
      .catch((err) => setLoadError(friendlyErrorMessage(err)));
  }, [id, attempt]);

  const retryLoad = () => {
    setLoadError(null);
    setAttempt((n) => n + 1);
  };

  const handleSave = async () => {
    setTouched({ hearingType: true });
    if (!hearingType.trim()) {
      setError(t("hearingForm.titleRequired"));
      return;
    }
    if (!hearingAt) {
      setError(t("hearingForm.chooseDate"));
      return;
    }
    setError(null);
    setIsSubmitting(true);
    try {
      if (id) await updateHearing(id, { hearingAt, court, courtroom, hearingType, purpose });
      else await createHearing({ id: newId, caseId: caseId!, hearingAt, court, courtroom, hearingType, purpose });
      if (hearingAt.getTime() !== savedAt) offerPaymentReminder({ caseId: resolvedCaseId!, hearingAt }).catch(() => {});
      router.back();
    } catch (err) {
      setError(friendlyErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!loaded) {
    return (
      <ScreenContainer style={{ alignItems: "center", justifyContent: "center" }}>
        <Stack.Screen options={{ title: t("calendar.editHearing") }} />
        <LoadState error={loadError} onRetry={retryLoad} />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer scroll>
      <Stack.Screen options={{ title: isEdit ? t("calendar.editHearing") : t("common.scheduleHearing") }} />
      {/* Same layout as the task form: title, description, date, then details. */}
      <TextField
        label={t("hearingForm.title")}
        placeholder={t("hearingForm.titlePlaceholder")}
        value={hearingType}
        onChangeText={setHearingType}
        onBlur={() => setTouched((t) => ({ ...t, hearingType: true }))}
        error={hearingTypeError ?? undefined}
      />
      <TextField
        label={t("hearingForm.description")}
        placeholder={t("hearingForm.descPlaceholder")}
        value={purpose}
        onChangeText={setPurpose}
        multiline
        numberOfLines={3}
      />
      <DateField label={t("hearingForm.dateTime")} value={hearingAt} onChange={setHearingAt} mode="datetime" />
      <TextField label={t("caseForm.court")} placeholder={t("hearingForm.courtPlaceholder")} value={court} onChangeText={setCourt} />
      <TextField label={t("hearingForm.courtroom")} placeholder={t("hearingForm.courtroomPlaceholder")} value={courtroom} onChangeText={setCourtroom} />

      {error ? <ErrorNotice message={error} style={{ marginBottom: spacing.md }} /> : null}

      <Button label={isEdit ? t("caseForm.saveChanges") : t("common.scheduleHearing")} onPress={handleSave} loading={isSubmitting} />
    </ScreenContainer>
  );
}
