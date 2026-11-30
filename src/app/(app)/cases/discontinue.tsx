import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Text } from "react-native";
import { useTranslation } from "react-i18next";
import { downloadCaseHandoverPdf } from "@/features/cases/caseHandover";
import { markCaseDiscontinued } from "@/features/cases/api";
import { alertMessage, confirmAlert } from "@/shared/lib/alert";
import { friendlyErrorMessage } from "@/shared/lib/errors";
import { Button } from "@/shared/ui/Button";
import { ErrorNotice } from "@/shared/ui/ErrorNotice";
import { ScreenContainer } from "@/shared/ui/ScreenContainer";
import { TextField } from "@/shared/ui/TextField";
import { useTheme } from "@/shared/ui/theme";

/** Marks a case as discontinued — the client ended the engagement or moved
 * to another advocate, distinct from winning/losing the case. Archives the
 * case and offers a case-summary handover to share. */
export default function DiscontinueCaseScreen() {
  const { caseId } = useLocalSearchParams<{ caseId: string }>();
  const { colors, spacing, typography } = useTheme();
  const { t } = useTranslation();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleConfirm = () => {
    confirmAlert(
      t("disc.title"),
      t("disc.body"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("disc.mark"),
          style: "destructive",
          onPress: async () => {
            setIsSubmitting(true);
            try {
              await markCaseDiscontinued(caseId, reason);
              confirmAlert(t("disc.shareTitle"), t("disc.shareBody"), [
                { text: t("reminder.notNow"), style: "cancel", onPress: () => router.back() },
                {
                  text: t("disc.share"),
                  onPress: async () => {
                    await downloadCaseHandoverPdf(caseId).catch((err) =>
                      alertMessage(t("disc.shareFailed"), friendlyErrorMessage(err)),
                    );
                    router.back();
                  },
                },
              ]);
            } catch (err) {
              setError(friendlyErrorMessage(err));
            } finally {
              setIsSubmitting(false);
            }
          },
        },
      ],
    );
  };

  return (
    <ScreenContainer scroll>
      <Stack.Screen options={{ title: t("header.clientDiscontinued") }} />
      <Text style={[typography.body, { color: colors.textSecondary, marginBottom: spacing.lg }]}>
        {t("disc.explain")}
      </Text>
      <TextField label={t("disc.reason")} placeholder={t("disc.reasonPh")} value={reason} onChangeText={setReason} multiline numberOfLines={3} />
      {error ? <ErrorNotice message={error} style={{ marginBottom: spacing.md }} /> : null}
      <Button label={t("disc.mark")} onPress={handleConfirm} loading={isSubmitting} variant="danger" />
    </ScreenContainer>
  );
}
