import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { clearAppLock, getAppLockInfo, setAppLock, verifyAppLock } from "@/features/applock/appLock";
import { PatternGrid } from "@/features/applock/PatternGrid";
import { PinPad } from "@/features/applock/PinPad";
import { encodePattern, LockMethod, patternError, PIN_LENGTH, pinError } from "@/features/applock/rules";
import { useAuth } from "@/features/auth/AuthProvider";
import { authenticateBiometric, enableBiometric, getBiometricSupport } from "@/features/biometric/biometric";
import { alertMessage, confirmAlert } from "@/shared/lib/alert";
import { Button } from "@/shared/ui/Button";
import { SettingsGroup, SettingsRow } from "@/shared/ui/SettingsGroup";
import { friendlyErrorMessage, localizeMessage } from "@/shared/lib/errors";
import { LoadState } from "@/shared/ui/LoadState";
import { useTheme } from "@/shared/ui/theme";

type Step =
  | { kind: "menu" }
  | { kind: "verify"; then: "change-pin" | "change-pattern" | "off" }
  | { kind: "enter"; method: LockMethod }
  | { kind: "confirm"; method: LockMethod; first: string };

/** Settings → App lock: turn on, change or turn off a PIN / pattern lock. */
export default function AppLockScreen() {
  const { colors, spacing, typography } = useTheme();
  const { t } = useTranslation();
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  // ?setup=1: the first-login MPIN prompt — go straight to choosing a PIN.
  const setup = useLocalSearchParams<{ setup?: string }>().setup === "1";
  const [current, setCurrent] = useState<{ method: LockMethod; pinLength?: number } | null | undefined>(undefined);
  const [step, setStep] = useState<Step>({ kind: "menu" });
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [pin, setPin] = useState("");
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    getAppLockInfo(userId)
      .then((info) => {
        setCurrent(info);
        // Setup skips straight to choosing a PIN only when none exists yet;
        // changing an existing lock must still ask for the current one.
        if (setup && !info) setStep({ kind: "enter", method: "pin" });
      })
      .catch((err) => setLoadError(friendlyErrorMessage(err)));
  }, [userId, attempt, setup]);

  const retryLoad = () => {
    setLoadError(null);
    setAttempt((n) => n + 1);
  };

  const go = (next: Step) => {
    setStep(next);
    setPin("");
    setMessage(null);
  };

  const afterVerify = async (then: "change-pin" | "change-pattern" | "off") => {
    if (!userId) return;
    if (then === "off") {
      await clearAppLock(userId);
      setCurrent(null);
      go({ kind: "menu" });
      alertMessage(t("lock.turnedOff"));
      return;
    }
    go({ kind: "enter", method: then === "change-pin" ? "pin" : "pattern" });
  };

  // One handler for every PIN / pattern entry, depending on the step.
  const submit = async (secret: string, problem: string | null) => {
    if (!userId) return;
    if (step.kind === "verify") {
      const result = await verifyAppLock(userId, secret);
      if (result.ok) return afterVerify(step.then);
      setPin("");
      if (result.attemptsLeft <= 0) {
        setMessage(t("lock.tooMany"));
        setTimeout(() => router.back(), 1200);
      } else setMessage(t(current?.method === "pattern" ? "lock.wrongCurrentPattern" : "lock.wrongCurrentPin", { count: result.attemptsLeft }));
      return;
    }
    if (step.kind === "enter") {
      if (problem) {
        setPin("");
        return setMessage(localizeMessage(problem));
      }
      return go({ kind: "confirm", method: step.method, first: secret });
    }
    if (step.kind === "confirm") {
      if (secret !== step.first) {
        setPin("");
        return setMessage(t(step.method === "pin" ? "lock.noMatchPin" : "lock.noMatchPattern"));
      }
      await setAppLock(userId, step.method, secret);
      if (setup) {
        const support = await getBiometricSupport();
        if (!support.available) {
          alertMessage(t("lock.pinSet"), t("lock.willAskPin"));
          return router.back();
        }
        return confirmAlert(t("lock.pinSet"), t("lock.addBiometric", { method: support.label }), [
          { text: t("lock.later"), style: "cancel", onPress: () => router.back() },
          {
            text: t("lock.useBiometric", { method: support.label }),
            onPress: async () => {
              if (await authenticateBiometric(t("set.enableLogin", { method: support.label }))) await enableBiometric(userId, session?.user.email);
              router.back();
            },
          },
        ]);
      }
      setCurrent({ method: step.method, pinLength: step.method === "pin" ? secret.length : undefined });
      go({ kind: "menu" });
      alertMessage(
        step.method === "pin" ? t("lock.pinSet") : t("lock.patternSaved"),
        t(step.method === "pin" ? "lock.willAskPin" : "lock.willAskPattern"),
      );
    }
  };

  if (current === undefined) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <LoadState error={loadError} onRetry={retryLoad} />
      </View>
    );
  }

  if (step.kind === "menu") {
    const choose = (method: LockMethod) => {
      if (!current) return go({ kind: "enter", method });
      go({ kind: "verify", then: method === "pin" ? "change-pin" : "change-pattern" });
    };
    return (
      <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ padding: spacing.md, gap: spacing.lg }}>
        <View style={{ alignItems: "center", paddingVertical: spacing.md }}>
          <Ionicons name={current ? "lock-closed" : "lock-open-outline"} size={40} color={colors.brand} />
          <Text style={[typography.subtitle, { color: colors.textPrimary, marginTop: spacing.sm }]}>
            {current ? `App lock is on (${current.method === "pin" ? "PIN" : "Pattern"})` : t("lock.isOff")}
          </Text>
          <Text style={[typography.caption, { color: colors.textSecondary, textAlign: "center", marginTop: 4 }]}>
            {t("lock.explain")}
          </Text>
        </View>

        <SettingsGroup title={current ? t("lock.change") : t("lock.choose")}>
          <SettingsRow
            icon="keypad-outline"
            label={current?.method === "pin" ? t("lock.changePin") : t("lock.usePin")}
            subtitle={`${PIN_LENGTH}-digit PIN`}
            onPress={() => choose("pin")}
          />
          <SettingsRow
            icon="apps-outline"
            label={current?.method === "pattern" ? t("lock.changePattern") : t("lock.usePattern")}
            subtitle={t("lock.connect4")}
            onPress={() => choose("pattern")}
          />
        </SettingsGroup>

        {current ? (
          <SettingsGroup>
            <SettingsRow icon="lock-open-outline" label={t("lock.turnOff")} onPress={() => go({ kind: "verify", then: "off" })} destructive showChevron={false} />
          </SettingsGroup>
        ) : null}
      </ScrollView>
    );
  }

  const method = step.kind === "verify" ? (current?.method ?? "pin") : step.method;
  const title =
    step.kind === "verify"
      ? t(method === "pin" ? "lock.enterCurrentPin" : "lock.enterCurrentPattern")
      : step.kind === "enter"
        ? method === "pin"
          ? t("lock.choosePin", { length: PIN_LENGTH })
          : t("lock.drawPattern")
        : method === "pin"
          ? t("lock.pinAgain")
          : t("lock.patternAgain");
  const hint =
    step.kind === "enter" ? (method === "pin" ? t("lock.pinHint", { length: PIN_LENGTH }) : t("lock.connect4Full")) : " ";

  return (
    <View style={[styles.flow, { backgroundColor: colors.background, padding: spacing.lg }]}>
      <View style={{ alignItems: "center" }}>
        <Text style={[typography.title, { color: colors.textPrimary, textAlign: "center" }]}>{title}</Text>
        <Text style={[typography.body, { color: message ? colors.danger : colors.textSecondary, textAlign: "center", marginTop: spacing.xs }]}>
          {message ?? hint}
        </Text>
      </View>

      <View style={{ flex: 1, justifyContent: "center" }}>
        {method === "pin" ? (
          <PinPad
            value={pin}
            length={step.kind === "verify" ? (current?.pinLength ?? PIN_LENGTH) : PIN_LENGTH}
            error={!!message}
            onChange={(value) => {
              setMessage(null);
              setPin(value);
              // Submit on the last digit: verify, choose (then confirm) or confirm.
              const target = step.kind === "verify" ? (current?.pinLength ?? PIN_LENGTH) : PIN_LENGTH;
              if (value.length === target) submit(value, step.kind === "enter" ? pinError(value) : null);
            }}
          />
        ) : (
          <PatternGrid error={!!message} onComplete={(dots) => submit(encodePattern(dots), patternError(dots))} />
        )}
      </View>

      <View style={{ gap: spacing.sm }}>
        <Button label={t("common.cancel")} variant="ghost" onPress={() => (setup ? router.back() : go({ kind: "menu" }))} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  flow: { flex: 1 },
});
