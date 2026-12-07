import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/features/auth/AuthProvider";
import { backupKeyPair, deleteKeyBackup, fetchKeyBackup, restoreKeyPairFromBackup } from "@/features/messaging/encryption";
import { alertMessage, confirmAlert } from "@/shared/lib/alert";
import { Button } from "@/shared/ui/Button";
import { SettingsGroup, SettingsRow } from "@/shared/ui/SettingsGroup";
import { TextField } from "@/shared/ui/TextField";
import { friendlyErrorMessage } from "@/shared/lib/errors";
import { LoadState } from "@/shared/ui/LoadState";
import { useTheme } from "@/shared/ui/theme";

type Step = { kind: "menu" } | { kind: "set" } | { kind: "restore" };

const MIN_LENGTH = 8;

/** Settings → Message backup: set up, change or turn off the passphrase
 * that protects a backup of this device's messaging key, so a reinstall or
 * new device can recover past messages instead of starting a fresh,
 * unrelated key. */
export default function MessageBackupScreen() {
  const { colors, spacing, typography } = useTheme();
  const { t } = useTranslation();
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [hasBackup, setHasBackup] = useState<boolean | undefined>(undefined);
  const [step, setStep] = useState<Step>({ kind: "menu" });
  const [passphrase, setPassphrase] = useState("");
  const [confirmPassphrase, setConfirmPassphrase] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!userId) return;
    fetchKeyBackup(userId)
      .then((backup) => setHasBackup(!!backup))
      .catch((err) => setLoadError(friendlyErrorMessage(err)));
  }, [userId, attempt]);

  const retryLoad = () => {
    setLoadError(null);
    setAttempt((n) => n + 1);
  };

  const go = (next: Step) => {
    setStep(next);
    setPassphrase("");
    setConfirmPassphrase("");
    setError(null);
  };

  const submit = async () => {
    if (!userId) return;
    if (passphrase.length < MIN_LENGTH) return setError(t("backup.minLength", { count: MIN_LENGTH }));
    if (passphrase !== confirmPassphrase) return setError(t("backup.noMatch"));
    setBusy(true);
    try {
      await backupKeyPair(userId, passphrase);
      setHasBackup(true);
      go({ kind: "menu" });
      alertMessage(t("backup.saved"), t("backup.savedBody"));
    } catch {
      setError(t("backup.saveFailed"));
    } finally {
      setBusy(false);
    }
  };

  // "Start fresh" at startup points here to try the passphrase again; without
  // this, the only option was to overwrite that backup (and the old key) for good.
  const restore = async () => {
    if (!userId) return;
    setBusy(true);
    try {
      const backup = await fetchKeyBackup(userId);
      if (!backup || !(await restoreKeyPairFromBackup(userId, passphrase, backup))) return setError(t("restore.noMatch"));
      go({ kind: "menu" });
      alertMessage(t("backup.restored"), t("backup.restoredBody"));
    } catch {
      setError(t("restore.wrong"));
    } finally {
      setBusy(false);
    }
  };

  const confirmRestore = () =>
    confirmAlert(t("backup.restoreTitle"), t("backup.restoreBody"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("restore.restore"), onPress: () => go({ kind: "restore" }) },
    ]);

  const turnOff = () => {
    if (!userId) return;
    confirmAlert(
      t("backup.offTitle"),
      t("backup.offBody"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("backup.turnOff"),
          style: "destructive",
          onPress: async () => {
            try {
              await deleteKeyBackup(userId);
              setHasBackup(false);
            } catch (err) {
              alertMessage(t("backup.offFailed"), friendlyErrorMessage(err));
            }
          },
        },
      ],
    );
  };

  if (hasBackup === undefined) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <LoadState error={loadError} onRetry={retryLoad} />
      </View>
    );
  }

  if (step.kind === "menu") {
    return (
      <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ padding: spacing.md, gap: spacing.lg }}>
        <View style={{ alignItems: "center", paddingVertical: spacing.md }}>
          <Ionicons name={hasBackup ? "shield-checkmark" : "shield-outline"} size={40} color={colors.brand} />
          <Text style={[typography.subtitle, { color: colors.textPrimary, marginTop: spacing.sm }]}>
            {hasBackup ? t("backup.isOn") : t("backup.isOff")}
          </Text>
          <Text style={[typography.caption, { color: colors.textSecondary, textAlign: "center", marginTop: 4 }]}>
            {t("backup.explain")}
          </Text>
        </View>

        <SettingsGroup>
          <SettingsRow
            icon="key-outline"
            label={hasBackup ? t("backup.changePassphrase") : t("backup.setUp")}
            onPress={() => go({ kind: "set" })}
          />
        </SettingsGroup>

        {hasBackup ? (
          <SettingsGroup>
            <SettingsRow icon="refresh-outline" label={t("backup.restoreRow")} onPress={confirmRestore} />
          </SettingsGroup>
        ) : null}

        {hasBackup ? (
          <SettingsGroup>
            <SettingsRow icon="shield-outline" label={t("backup.turnOffBackup")} onPress={turnOff} destructive showChevron={false} />
          </SettingsGroup>
        ) : null}
      </ScrollView>
    );
  }

  if (step.kind === "restore") {
    return (
      <View style={[styles.flow, { backgroundColor: colors.background, padding: spacing.lg }]}>
        <Text style={[typography.title, { color: colors.textPrimary, textAlign: "center" }]}>{t("backup.restoreEnter")}</Text>
        <View style={{ flex: 1, justifyContent: "center" }}>
          <TextField
            label={t("restore.label")}
            value={passphrase}
            onChangeText={(value) => {
              setPassphrase(value);
              setError(null);
            }}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            error={error ?? undefined}
          />
        </View>
        <View style={{ gap: spacing.sm }}>
          <Button label={t("restore.restore")} onPress={restore} loading={busy} disabled={!passphrase} />
          <Button label={t("common.cancel")} variant="ghost" onPress={() => go({ kind: "menu" })} disabled={busy} />
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.flow, { backgroundColor: colors.background, padding: spacing.lg }]}>
      <View style={{ alignItems: "center" }}>
        <Text style={[typography.title, { color: colors.textPrimary, textAlign: "center" }]}>{t("backup.choose")}</Text>
        <Text style={[typography.body, { color: colors.textSecondary, textAlign: "center", marginTop: spacing.xs }]}>
          {t("backup.remember")}
        </Text>
      </View>

      <View style={{ flex: 1, justifyContent: "center" }}>
        <TextField
          label={t("backup.passphrase")}
          value={passphrase}
          onChangeText={(value) => {
            setPassphrase(value);
            setError(null);
          }}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
        />
        <TextField
          label={t("backup.confirm")}
          value={confirmPassphrase}
          onChangeText={(value) => {
            setConfirmPassphrase(value);
            setError(null);
          }}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          error={error ?? undefined}
        />
      </View>

      <View style={{ gap: spacing.sm }}>
        <Button label={t("backup.save")} onPress={submit} loading={busy} disabled={!passphrase || !confirmPassphrase} />
        <Button label={t("common.cancel")} variant="ghost" onPress={() => go({ kind: "menu" })} disabled={busy} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  flow: { flex: 1 },
});
