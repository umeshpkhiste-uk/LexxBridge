import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { dateLocale } from "@/shared/i18n/instance";
import { Platform, ScrollView, Share } from "react-native";
import { exportMyData } from "@/features/account/api";
import { isCurrentUserAdmin } from "@/features/admin/api";
import { getAppLockMethod } from "@/features/applock/appLock";
import { LockMethod } from "@/features/applock/rules";
import { useAuth } from "@/features/auth/AuthProvider";
import { authenticateBiometric, disableBiometric, enableBiometric, getBiometricSupport, isBiometricEnabledFor } from "@/features/biometric/biometric";
import { signOutOtherSessions } from "@/features/auth/api";
import { getEnabledProviders } from "@/features/auth/socialLogin";
import { confirmDeleteAccount } from "@/features/account/confirmDeleteAccount";
import { getMyLatestConsent } from "@/features/legal/dpdpApi";
import { alertMessage, confirmAlert } from "@/shared/lib/alert";
import { friendlyErrorMessage } from "@/shared/lib/errors";
import { SettingsGroup, SettingsRow } from "@/shared/ui/SettingsGroup";
import { useTheme } from "@/shared/ui/theme";
import { getThemePreference, setThemePreference, ThemePreference } from "@/shared/ui/themePreference";

/** Device / app-level settings. Account settings (profile visibility,
 * password, notifications, language) live on the Profile tab instead — see
 * profile.tsx's "Account" section. */
const THEME_KEYS = { system: "set.themeSystem", light: "set.themeLight", dark: "set.themeDark" } as const;

export default function SettingsScreen() {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const { session } = useAuth();
  const email = session?.user.email;
  const userId = session?.user.id ?? null;
  const [isExporting, setIsExporting] = useState(false);
  const [isSigningOutOthers, setIsSigningOutOthers] = useState(false);
  const [themePref, setThemePref] = useState<ThemePreference>("system");
  const [biometric, setBiometric] = useState({ available: false, label: t("set.biometrics"), enabled: false });
  const [lockMethod, setLockMethod] = useState<LockMethod | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  const [phoneLogin, setPhoneLogin] = useState(false);
  const [consent, setConsent] = useState<{ accepted_at: string } | null>(null);
  const [isWithdrawing, setIsWithdrawing] = useState(false);

  useEffect(() => {
    getThemePreference().then(setThemePref).catch(() => {});
    getEnabledProviders().then((p) => setPhoneLogin(p.phone));
    isCurrentUserAdmin().then(setIsAdmin).catch(() => {});
    getMyLatestConsent().then(setConsent).catch(() => {});
  }, []);

  // DPDP Act §6(4): withdrawing consent must be as easy as giving it.
  // LexxBridge can't provide any part of the service without processing the
  // user's data, so withdrawal = stop processing = erase the account (§6(6)).
  // Said plainly here, then the same two-step deletion as "Delete account".
  const handleWithdrawConsent = () =>
    confirmAlert(
      t("set.withdrawTitle"),
      t("set.withdrawBody"),
      [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("set.withdrawAndDelete"), style: "destructive", onPress: () => confirmDeleteAccount(setIsWithdrawing) },
      ],
    );

  // Security state can change on the App lock screen, so refresh on return.
  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      Promise.all([getBiometricSupport(), isBiometricEnabledFor(userId), getAppLockMethod(userId)])
        .then(([support, enabled, method]) => {
          setBiometric({ ...support, enabled });
          setLockMethod(method);
        })
        .catch(() => {});
    }, [userId]),
  );

  const handleThemePress = () => {
    const choose = (pref: ThemePreference) => () => {
      setThemePref(pref);
      setThemePreference(pref);
    };
    confirmAlert(t("settings.theme"), t("set.chooseTheme"), [
      { text: t("set.themeSystem"), onPress: choose("system") },
      { text: t("set.themeLight"), onPress: choose("light") },
      { text: t("set.themeDark"), onPress: choose("dark") },
      { text: t("common.cancel"), style: "cancel" },
    ]);
  };

  const handleBiometricToggle = async (enabled: boolean) => {
    if (!userId) return;
    if (!enabled) {
      await disableBiometric();
      setBiometric((b) => ({ ...b, enabled: false }));
      return;
    }
    const support = await getBiometricSupport();
    if (!support.available) {
      alertMessage(t("set.biometricsUnavailable"), t("set.biometricsSetup"));
      return;
    }
    if (await authenticateBiometric(t("set.enableLogin", { method: support.label }))) {
      await enableBiometric(userId, email);
      setBiometric((b) => ({ ...b, enabled: true }));
      alertMessage(t("set.enabledTitle", { method: support.label }), t("set.enabledBody", { method: support.label }));
    }
  };

  const handleSignOutOthers = () => {
    confirmAlert(
      t("set.logoutOthersTitle"),
      t("set.logoutOthersBody"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("set.logoutOthers"),
          style: "destructive",
          onPress: async () => {
            setIsSigningOutOthers(true);
            try {
              const { error } = await signOutOtherSessions();
              if (error) throw new Error(error);
              alertMessage(t("set.done"), t("set.othersSignedOut"));
            } catch (err) {
              alertMessage(t("set.othersFailed"), friendlyErrorMessage(err));
            } finally {
              setIsSigningOutOthers(false);
            }
          },
        },
      ],
    );
  };

  const handleExportData = async () => {
    setIsExporting(true);
    try {
      const data = await exportMyData();
      const json = JSON.stringify(data, null, 2);
      if (Platform.OS === "web") {
        // react-native-web has no Share implementation — download the export instead.
        const blob = new Blob([json], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = "lexxbridge-data-export.json";
        link.click();
        URL.revokeObjectURL(url);
      } else {
        await Share.share({ title: "LexxBridge data export", message: json });
      }
    } catch (err) {
      alertMessage(t("set.exportFailed"), friendlyErrorMessage(err));
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ padding: spacing.md, gap: spacing.lg, paddingBottom: spacing.xxl }}
    >
      <SettingsGroup title={t("settings.preferences")}>
        <SettingsRow icon="color-palette-outline" label={t("settings.theme")} subtitle={t(THEME_KEYS[themePref])} onPress={handleThemePress} />
      </SettingsGroup>

      <SettingsGroup title={t("settings.security")}>
        <SettingsRow
          icon="finger-print-outline"
          label={t("set.biometricLogin", { method: biometric.label })}
          subtitle={biometric.available ? t("set.biometricSubtitle") : t("set.notSetUp")}
          toggle={{ value: biometric.enabled, onChange: handleBiometricToggle, disabled: !biometric.available }}
        />
        <SettingsRow
          icon="keypad-outline"
          label={t("settings.appLock")}
          subtitle={lockMethod === "pin" ? t("settings.appLockOnPin") : lockMethod === "pattern" ? t("settings.appLockOnPattern") : t("settings.appLockOff")}
          onPress={() => router.push("/(app)/app-lock")}
        />
        {phoneLogin ? (
          <SettingsRow
            icon="phone-portrait-outline"
            label={t("header.phoneLogin")}
            subtitle={session?.user.phone ? t("set.phoneVerified", { phone: `+${session.user.phone}` }) : t("set.phoneVerify")}
            onPress={() => router.push("/(app)/phone-number")}
          />
        ) : null}
        <SettingsRow
          icon="key-outline"
          label={t("header.messageBackup")}
          subtitle={t("set.backupSubtitle")}
          onPress={() => router.push("/(app)/message-backup")}
        />
        <SettingsRow
          icon="log-out-outline"
          label={t("set.logoutAllOthers")}
          subtitle={isSigningOutOthers ? t("set.signingOutOthers") : t("set.someoneElse")}
          destructive
          onPress={handleSignOutOthers}
        />
      </SettingsGroup>

      <SettingsGroup title={t("settings.yourData")}>
        <SettingsRow
          icon="download-outline"
          label={t("settings.exportData")}
          subtitle={isExporting ? t("settings.exportDataPreparing") : t("settings.exportDataSubtitle")}
          onPress={handleExportData}
        />
      </SettingsGroup>

      <SettingsGroup title={t("set.privacyRights")}>
        <SettingsRow
          icon="people-outline"
          label={t("header.nominee")}
          subtitle={t("set.nomineeSubtitle")}
          onPress={() => router.push("/(app)/nominee")}
        />
        <SettingsRow
          icon="chatbox-ellipses-outline"
          label={t("header.privacyGrievance")}
          subtitle={t("set.grievanceSubtitle")}
          onPress={() => router.push("/(app)/privacy-grievance")}
        />
        <SettingsRow
          icon="hand-left-outline"
          label={t("set.withdrawConsent")}
          subtitle={
            isWithdrawing
              ? t("set.deletingAccount")
              : consent
                ? t("set.givenOn", { date: new Date(consent.accepted_at).toLocaleDateString(dateLocale(), { day: "numeric", month: "short", year: "numeric" }) })
                : t("set.stopProcessing")
          }
          onPress={handleWithdrawConsent}
          destructive
        />
      </SettingsGroup>

      {isAdmin ? (
        <SettingsGroup title={t("header.admin")}>
          <SettingsRow
            icon="shield-checkmark-outline"
            label={t("set.adminPanel")}
            subtitle={t("set.adminSubtitle")}
            onPress={() => router.push("/(app)/admin")}
          />
        </SettingsGroup>
      ) : null}
    </ScrollView>
  );
}
