import * as Crypto from "expo-crypto";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Text } from "react-native";
import { useTranslation } from "react-i18next";
import { completeHearing, getHearing, Hearing, scheduleNextHearing } from "@/features/hearings/api";
import { friendlyErrorMessage } from "@/shared/lib/errors";
import { Badge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { DateField } from "@/shared/ui/DateField";
import { ErrorNotice } from "@/shared/ui/ErrorNotice";
import { ScreenContainer } from "@/shared/ui/ScreenContainer";
import { TextField } from "@/shared/ui/TextField";
import { LoadState } from "@/shared/ui/LoadState";
import { useTheme } from "@/shared/ui/theme";

export default function HearingDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, spacing, typography } = useTheme();
  const { t } = useTranslation();

  const [nextId] = useState(() => Crypto.randomUUID());
  const [hearing, setHearing] = useState<Hearing | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [outcome, setOutcome] = useState("");
  const [argumentsText, setArgumentsText] = useState("");
  const [orders, setOrders] = useState("");
  const [nextAction, setNextAction] = useState("");
  const [nextHearingAt, setNextHearingAt] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    getHearing(id)
      .then((data) => {
        setHearing(data);
        setOutcome(data.outcome ?? "");
        setArgumentsText(data.arguments ?? "");
        setOrders(data.orders ?? "");
        setNextAction(data.next_action ?? "");
        // Kept, not blank: re-saving a completed hearing wiped its next date.
        setNextHearingAt(data.next_hearing_at ? new Date(data.next_hearing_at) : null);
      })
      .catch((err) => setError(friendlyErrorMessage(err)))
      .finally(() => setIsLoading(false));
  }, [id, attempt]);

  const retryLoad = () => {
    setError(null);
    setIsLoading(true);
    setAttempt((n) => n + 1);
  };

  const handleComplete = async () => {
    if (!hearing) return;
    // Only a new or moved date schedules a hearing: re-saving the same one
    // (e.g. adding orders later) created a second copy of the next hearing.
    const savedNext = hearing.next_hearing_at ? new Date(hearing.next_hearing_at).getTime() : null;
    const nextChanged = !!nextHearingAt && nextHearingAt.getTime() !== savedNext;
    if (nextChanged && nextHearingAt.toDateString() === new Date().toDateString()) {
      setError(t("hearingDetail.nextNotToday"));
      return;
    }

    setError(null);
    setIsSubmitting(true);
    try {
      await completeHearing(hearing.id, {
        status: "completed",
        outcome,
        arguments: argumentsText,
        orders,
        nextAction,
        nextHearingAt,
      });
      // The next date must be its own hearing, or the case shows "Not
      // scheduled" and nothing is in the calendar or reminded.
      if (nextChanged) {
        await scheduleNextHearing({
          id: nextId,
          caseId: hearing.case_id,
          at: nextHearingAt,
          previousAt: hearing.next_hearing_at,
          court: hearing.court ?? undefined,
          courtroom: hearing.courtroom ?? undefined,
        });
      }
      router.back();
    } catch (err) {
      setError(friendlyErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading || !hearing) {
    return (
      <ScreenContainer>
        <LoadState error={isLoading ? null : (error ?? t("hearingDetail.notFound"))} onRetry={retryLoad} />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer scroll>
      <Badge label={t(`hearingStatus.${hearing.status}`)} tone={hearing.status === "completed" ? "success" : "brand"} />
      <Text style={[typography.title, { color: colors.textPrimary, marginTop: spacing.sm, marginBottom: spacing.lg }]}>
        {hearing.hearing_type ?? t("common.hearing")}
      </Text>

      <Text style={[typography.subtitle, { color: colors.textPrimary, marginBottom: spacing.sm }]}>
        {t("hearingDetail.record")}
      </Text>
      <TextField
        label={t("hearingDetail.outcome")}
        placeholder={t("hearingDetail.outcomePh")}
        value={outcome}
        onChangeText={setOutcome}
        multiline
        numberOfLines={3}
      />
      <TextField
        label={t("hearingDetail.arguments")}
        placeholder={t("hearingDetail.argumentsPh")}
        value={argumentsText}
        onChangeText={setArgumentsText}
        multiline
        numberOfLines={2}
      />
      <TextField
        label={t("hearingDetail.orders")}
        placeholder={t("hearingDetail.ordersPh")}
        value={orders}
        onChangeText={setOrders}
        multiline
        numberOfLines={2}
      />
      <TextField
        label={t("hearingDetail.nextAction")}
        placeholder={t("hearingDetail.nextActionPh")}
        value={nextAction}
        onChangeText={setNextAction}
        multiline
        numberOfLines={2}
      />
      <DateField
        label={t("common.nextHearing")}
        value={nextHearingAt}
        onChange={setNextHearingAt}
        mode="datetime"
        placeholder={t("overview.notScheduled")}
        minimumDate={new Date()}
        optional
      />

      {error ? <ErrorNotice message={error} style={{ marginBottom: spacing.md }} /> : null}

      <Button label={t("hearingDetail.complete")} onPress={handleComplete} loading={isSubmitting} />
    </ScreenContainer>
  );
}
