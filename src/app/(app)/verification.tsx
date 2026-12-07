import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { getMyProfile } from "@/features/profile/api";
import { getMyVerification, submitVerificationRequest, VerificationStatus } from "@/features/verification/api";
import { alertMessage, confirmAlert } from "@/shared/lib/alert";
import { STATE_NAMES } from "@/shared/data/indiaLocations";
import { friendlyErrorMessage } from "@/shared/lib/errors";
import { Badge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { PickedReceipt, ReceiptPicker } from "@/shared/ui/ReceiptPicker";
import { ScreenContainer } from "@/shared/ui/ScreenContainer";
import { SelectField } from "@/shared/ui/SelectField";
import { TextField } from "@/shared/ui/TextField";
import { LoadState } from "@/shared/ui/LoadState";
import { useTheme } from "@/shared/ui/theme";

const STATUS_COPY: Record<VerificationStatus, { label: string; tone: "neutral" | "warning" | "success" | "danger" }> = {
  unverified: { label: "profile.notVerified", tone: "neutral" },
  pending: { label: "verify.underReview", tone: "warning" },
  verified: { label: "verify.verified", tone: "success" },
  rejected: { label: "verify.rejected", tone: "danger" },
  expired: { label: "verify.expired", tone: "neutral" },
};

export default function VerificationScreen() {
  const { colors, spacing, typography } = useTheme();
  const { t } = useTranslation();
  const [status, setStatus] = useState<VerificationStatus | null>(null);
  const [notes, setNotes] = useState<string | null>(null);
  const [barNumber, setBarNumber] = useState("");
  const [barState, setBarState] = useState("");
  const [document, setDocument] = useState<PickedReceipt | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    Promise.all([getMyVerification(), getMyProfile()])
      .then(([v, profile]) => {
        setStatus(v.status);
        setNotes(v.notes);
        setBarNumber(profile.bar_registration_number ?? "");
        setBarState(profile.bar_council_state ?? "");
      })
      .catch((err) => setError(friendlyErrorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const canSubmit = Boolean(status !== "pending" && barNumber.trim() && barState.trim() && document && !submitting);

  // A new request sets the profile back to "pending" (and drops the approved
  // ID photo), so a verified advocate lost the badge without being told.
  const confirmSubmit = () => {
    if (status !== "verified") return handleSubmit();
    confirmAlert(t("verify.resubmitTitle"), t("verify.resubmitBody"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("verify.submit"), style: "destructive", onPress: () => void handleSubmit() },
    ]);
  };

  const handleSubmit = async () => {
    if (!document) return;
    setSubmitting(true);
    try {
      await submitVerificationRequest({
        fileUri: document.uri,
        mimeType: document.mimeType,
        barNumber: barNumber.trim(),
        barState: barState.trim(),
      });
      alertMessage(t("verify.submitted"), t("verify.submittedBody"));
      router.back();
    } catch (err) {
      alertMessage(t("verify.submitFailed"), friendlyErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  // Not the form: its blank fields would look like nothing was ever submitted.
  if (loading || error) {
    return (
      <ScreenContainer style={{ alignItems: "center", justifyContent: "center" }}>
        <LoadState error={error} onRetry={load} />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer scroll>
      {status ? (
        <View style={{ marginBottom: spacing.lg }}>
          <Badge label={t(STATUS_COPY[status].label)} tone={STATUS_COPY[status].tone} />
        </View>
      ) : null}

      {status === "pending" ? (
        <Text style={[typography.body, { color: colors.textSecondary, marginBottom: spacing.lg }]}>
          {t("misc.verifUnderReview")}
        </Text>
      ) : (
        <>
          <Text style={[typography.body, { color: colors.textSecondary, marginBottom: spacing.lg }]}>
            {t("verify.intro")}
          </Text>

          {status === "rejected" && notes ? (
            <View style={{ marginBottom: spacing.lg, padding: spacing.md, borderRadius: 12, backgroundColor: colors.surfaceAlt }}>
              <Text style={[typography.label, { color: colors.textSecondary, marginBottom: spacing.xs }]}>
                {t("verify.whyRejected")}
              </Text>
              <Text style={[typography.body, { color: colors.textPrimary }]}>{notes}</Text>
            </View>
          ) : null}

          <TextField label={t("verify.enrolment")} value={barNumber} onChangeText={setBarNumber} maxLength={100} placeholder="e.g. MAH/1234/2020" />
          <SelectField
            label={t("verify.state")}
            placeholder={t("verify.selectState")}
            value={barState || null}
            options={STATE_NAMES.map((n) => ({ value: n, label: n }))}
            onChange={setBarState}
            searchable
          />
          <ReceiptPicker
            value={document}
            onChange={setDocument}
            label={t("verify.photo")}
            allowedMimeTypes={["image/png", "image/jpeg"]}
          />

          <Button label={t("verify.submit")} onPress={confirmSubmit} loading={submitting} disabled={!canSubmit} />
        </>
      )}
    </ScreenContainer>
  );
}
