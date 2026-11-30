import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { getMyNominee, removeMyNominee, saveMyNominee } from "@/features/legal/dpdpApi";
import { alertMessage, confirmAlert } from "@/shared/lib/alert";
import { friendlyErrorMessage } from "@/shared/lib/errors";
import { Button } from "@/shared/ui/Button";
import { ScreenContainer } from "@/shared/ui/ScreenContainer";
import { TextField } from "@/shared/ui/TextField";
import { LoadState } from "@/shared/ui/LoadState";
import { useTheme } from "@/shared/ui/theme";

/** DPDP Act §14: name someone who can exercise your data rights (access,
 * correction, erasure, grievance) if you die or become incapacitated. */
export default function NomineeScreen() {
  const { colors, spacing, radius, typography } = useTheme();
  const { t } = useTranslation();
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [hasNominee, setHasNominee] = useState(false);
  const [fullName, setFullName] = useState("");
  const [relationship, setRelationship] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    getMyNominee()
      .then((n) => {
        if (!n) return;
        setHasNominee(true);
        setFullName(n.full_name);
        setRelationship(n.relationship);
        setEmail(n.email ?? "");
        setPhone(n.phone ?? "");
      })
      .catch((err) => setError(friendlyErrorMessage(err)))
      .finally(() => setIsLoading(false));
  }, [attempt]);

  const retryLoad = () => {
    setError(null);
    setIsLoading(true);
    setAttempt((n) => n + 1);
  };

  const save = async () => {
    setIsSaving(true);
    try {
      await saveMyNominee({ fullName, relationship, email, phone });
      confirmAlert(t("nominee.saved"), t("nominee.savedBody", { name: fullName.trim() }), [
        { text: t("common.ok"), onPress: () => router.back() },
      ]);
    } catch (err) {
      alertMessage(t("nominee.saveFailed"), friendlyErrorMessage(err));
    } finally {
      setIsSaving(false);
    }
  };

  const remove = () =>
    confirmAlert(t("nominee.removeTitle"), t("nominee.removeBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("profileView.remove"),
        style: "destructive",
        onPress: async () => {
          try {
            await removeMyNominee();
            router.back();
          } catch (err) {
            alertMessage(t("nominee.removeFailed"), friendlyErrorMessage(err));
          }
        },
      },
    ]);

  // Not the form: saving its blank fields would overwrite the saved nominee.
  if (isLoading || error) {
    return (
      <ScreenContainer>
        <LoadState error={error} onRetry={retryLoad} />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer scroll>
      <View style={{ backgroundColor: colors.surfaceAlt, borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.lg }}>
        <Text style={[typography.body, { color: colors.textPrimary }]}>
          {t("nominee.intro")}
        </Text>
        <Text style={[typography.caption, { color: colors.textSecondary, marginTop: spacing.sm }]}>
          {t("nominee.howItWorks")}
        </Text>
      </View>

      <TextField label={t("nominee.fullName")} value={fullName} onChangeText={setFullName} autoCapitalize="words" maxLength={120} />
      <TextField label={t("nominee.relationship")} placeholder={t("nominee.relationshipPh")} value={relationship} onChangeText={setRelationship} maxLength={60} />
      <TextField label={t("signIn.email")} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" maxLength={254} />
      <TextField label={t("clientForm.phone")} value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={20} />
      <Text style={[typography.caption, { color: colors.textSecondary, marginBottom: spacing.lg }]}>
        {t("nominee.contactHint")}
      </Text>

      <Button label={hasNominee ? t("nominee.update") : t("nominee.save")} onPress={save} loading={isSaving} pill />
      {hasNominee ? (
        <View style={{ marginTop: spacing.md }}>
          <Button label={t("nominee.remove")} variant="secondary" onPress={remove} pill />
        </View>
      ) : null}
    </ScreenContainer>
  );
}
