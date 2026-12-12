import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect } from "expo-router";
import { useReloadOnChange } from "@/shared/hooks/useReloadOnChange";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { ImageBackground, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/features/auth/AuthProvider";
import { signOutKeepingBiometric } from "@/features/biometric/biometric";
import { syncPaymentReminders } from "@/features/hearings/paymentReminder";
import { syncCalendarReminders } from "@/features/notifications/device";
import { OnlineDot } from "@/features/presence/OnlineDot";
import { AdvocateProfile, getMyProfile, updateMyProfile } from "@/features/profile/api";
import { getMyPlan, MyPlan } from "@/features/subscription/api";
import { nameForLanguageCode } from "@/shared/i18n/languages";
import { SettingsGroup, SettingsRow } from "@/shared/ui/SettingsGroup";
import { HomeButton } from "@/shared/ui/HomeButton";
import { confirmDeleteAccount } from "@/features/account/confirmDeleteAccount";
import { alertMessage, confirmAlert } from "@/shared/lib/alert";
import { friendlyErrorMessage } from "@/shared/lib/errors";
import { ErrorView, LoadingView } from "@/shared/ui/LoadState";
import { RemoteImage } from "@/shared/ui/RemoteImage";
import { useTheme } from "@/shared/ui/theme";

const verificationLabel: Record<AdvocateProfile["verification_status"], string> = {
  unverified: "profile.notVerified",
  pending: "profile.verificationPending",
  verified: "profile.verified",
  rejected: "profile.verificationRejected",
  expired: "profile.verificationExpired",
};

type Visibility = AdvocateProfile["profile_visibility"];

const visibilityLabel: Record<Visibility, string> = {
  public: "settings.visibilityPublic",
  connections_only: "profile.connectionsOnly",
  private: "settings.visibilityPrivate",
};

const planLabel = (p: MyPlan, t: TFunction) =>
  p.plan === "paid"
    ? p.status === "cancelled"
      ? t("profile.planCancelled")
      : t("profile.planMonthly")
    : p.plan === "trial"
      ? t("profile.planTrial", { days: Math.max(0, Math.ceil((new Date(p.trialEndsAt).getTime() - Date.now()) / 86_400_000)) })
      : t("profile.planFree");

export default function ProfileScreen() {
  const { t, i18n } = useTranslation();
  const { colors, spacing, radius, typography } = useTheme();
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const [profile, setProfile] = useState<AdvocateProfile | null>(null);
  const [plan, setPlan] = useState<MyPlan | null>(null);
  const [notificationsOn, setNotificationsOn] = useState(true);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const userId = session?.user.id;
  const email = session?.user.email;

  // Reload on focus so changes made on the edit screens show up on return.
  useFocusEffect(
    useCallback(() => {
      let isMounted = true;
      getMyProfile()
        .then((profile) => {
          if (!isMounted) return;
          setProfile(profile);
          setNotificationsOn(profile.notifications_enabled !== false);
          setError(null);
        })
        .catch((err) => isMounted && setError(friendlyErrorMessage(err)))
        .finally(() => {
          if (isMounted) setIsLoading(false);
        });
      getMyPlan()
        .then((p) => isMounted && setPlan(p))
        .catch(() => {});
      return () => {
        isMounted = false;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps -- attempt re-runs the load on "Try again"
    }, [attempt]),
  );
  useReloadOnChange(() => setAttempt((n) => n + 1));

  const handleNotificationsToggle = async (enabled: boolean) => {
    setNotificationsOn(enabled);
    try {
      await updateMyProfile({ notifications_enabled: enabled });
      // Turn reminders on this phone on / off straight away (payment ones
      // kept firing until the app was next reopened).
      await syncCalendarReminders(enabled).catch(() => {});
      await syncPaymentReminders(enabled).catch(() => {});
    } catch (err) {
      setNotificationsOn(!enabled);
      alertMessage(t("profile.notificationsFailed"), friendlyErrorMessage(err));
    }
  };

  const handleLogout = () => {
    confirmAlert(t("profile.logOut"), t("profile.logOutConfirm"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("profile.logOut"),
        style: "destructive",
        onPress: async () => {
          const { error } = await signOutKeepingBiometric();
          if (error) alertMessage(t("profile.logOutFailed"), friendlyErrorMessage(new Error(error)));
        },
      },
    ]);
  };

  if (isLoading) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <LoadingView />
      </View>
    );
  }

  const heroContent = (
    <View style={[styles.hero, { paddingTop: insets.top + spacing.sm, paddingBottom: spacing.xxl + spacing.md }]}>
      <View style={[styles.heroActions, { paddingHorizontal: spacing.lg }]}>
        <HomeButton color="#FFFFFF" />
      </View>

      <View>
        {profile?.profile_photo_url ? (
          <RemoteImage
            uri={profile.profile_photo_url}
            style={[styles.avatar, { backgroundColor: colors.brandPressed }]}
            fallback={<Ionicons name="person" size={40} color="#FFFFFF" />}
          />
        ) : (
          <View style={[styles.avatar, { backgroundColor: colors.brandPressed }]}>
            <Ionicons name="person" size={40} color="#FFFFFF" />
          </View>
        )}
        <OnlineDot userId={userId} avatarSize={96} inset={6} />
      </View>

      <Text style={[typography.title, styles.heroText, { marginTop: spacing.md }]}>{profile?.full_name}</Text>
      <Text style={[typography.body, styles.heroText, { opacity: 0.9, marginTop: spacing.xs, paddingHorizontal: spacing.xl }]}>
        {profile?.headline || email}
      </Text>
      {profile?.verification_status === "verified" ? (
        <View style={[styles.verifiedPill, { borderRadius: radius.pill, marginTop: spacing.sm }]}>
          <Ionicons name="checkmark-circle" size={14} color="#FFFFFF" />
          <Text style={[typography.caption, styles.heroText]}>{t("profile.verified")}</Text>
        </View>
      ) : null}
    </View>
  );

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ paddingBottom: spacing.xl }}>
      {profile?.profile_photo_url ? (
        <ImageBackground source={{ uri: profile.profile_photo_url }} blurRadius={25} style={{ backgroundColor: colors.brandFill }}>
          <View style={styles.heroOverlay}>{heroContent}</View>
        </ImageBackground>
      ) : (
        <View style={{ backgroundColor: colors.brandFill }}>{heroContent}</View>
      )}

      <View style={{ paddingHorizontal: spacing.md, marginTop: -spacing.xl, gap: spacing.lg }}>
        {/* Not full-screen: log out and settings below must stay reachable. */}
        {error && !profile ? (
          <View style={{ backgroundColor: colors.surface, borderRadius: radius.lg }}>
            <ErrorView message={error} onRetry={() => setAttempt((n) => n + 1)} />
          </View>
        ) : null}
        <SettingsGroup>
          <SettingsRow
            icon="id-card-outline"
            label={t("header.basicInfo")}
            subtitle={t("profile.basicInfoSubtitle")}
            onPress={() => router.push("/(app)/basic-info")}
          />
          <SettingsRow
            icon="shield-checkmark-outline"
            label={t("header.verification")}
            subtitle={profile ? t(verificationLabel[profile.verification_status]) : undefined}
            onPress={() => router.push("/(app)/verification")}
          />
        </SettingsGroup>

        <SettingsGroup>
          <SettingsRow
            icon="card-outline"
            label={t("header.subscription")}
            subtitle={plan ? planLabel(plan, t) : undefined}
            onPress={() => router.push("/(app)/subscription")}
          />
        </SettingsGroup>

        <SettingsGroup title={t("settings.account")}>
          <SettingsRow
            icon="eye-outline"
            label={t("settings.manageProfile")}
            subtitle={profile ? t(visibilityLabel[profile.profile_visibility]) : undefined}
            onPress={() => router.push("/(app)/manage-profile")}
          />
          <SettingsRow icon="key-outline" label={t("settings.changePassword")} onPress={() => router.push("/(app)/change-password")} />
          <SettingsRow
            icon="notifications-outline"
            label={t("settings.notifications")}
            subtitle={notificationsOn ? t("settings.notificationsOn") : t("settings.notificationsOff")}
            toggle={{ value: notificationsOn, onChange: handleNotificationsToggle }}
          />
          <SettingsRow
            icon="language-outline"
            label={t("settings.language")}
            subtitle={nameForLanguageCode(i18n.language)}
            onPress={() => router.push("/(app)/language")}
          />
        </SettingsGroup>

        <SettingsGroup title={t("profile.legal")}>
          <SettingsRow icon="document-text-outline" label={t("profile.privacyPolicy")} onPress={() => router.push("/legal/privacy")} />
          <SettingsRow icon="reader-outline" label={t("profile.terms")} onPress={() => router.push("/legal/terms")} />
          <SettingsRow icon="receipt-outline" label={t("profile.refund")} onPress={() => router.push("/legal/refund")} />
          <SettingsRow icon="trash-outline" label={t("profile.deleteAccountData")} onPress={() => router.push("/legal/delete-account")} />
        </SettingsGroup>

        <SettingsGroup title={t("profile.support")}>
          <SettingsRow icon="help-circle-outline" label={t("header.faq")} onPress={() => router.push("/(app)/faq")} />
          <SettingsRow icon="information-circle-outline" label={t("profile.aboutApp")} onPress={() => router.push("/(app)/about")} />
          <SettingsRow icon="chatbubble-ellipses-outline" label={t("header.help")} onPress={() => router.push("/(app)/help-support")} />
        </SettingsGroup>

        <SettingsGroup>
          <SettingsRow
            icon="settings-outline"
            label={t("header.settings")}
            subtitle={t("profile.settingsSubtitle")}
            onPress={() => router.push("/(app)/settings")}
          />
        </SettingsGroup>

        <SettingsGroup>
          <SettingsRow icon="log-out-outline" label={t("profile.logOut")} onPress={handleLogout} destructive showChevron={false} />
          <SettingsRow
            icon="trash-outline"
            label={isDeleting ? t("profile.deletingAccount") : t("profile.deleteAccount")}
            subtitle={t("profile.deleteAccountSubtitle")}
            onPress={isDeleting ? undefined : () => confirmDeleteAccount(setIsDeleting)}
            destructive
            showChevron={false}
          />
        </SettingsGroup>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  hero: { alignItems: "center" },
  heroOverlay: { backgroundColor: "rgba(15, 23, 42, 0.45)" },
  heroActions: { alignSelf: "stretch", flexDirection: "row", justifyContent: "flex-end", gap: 20 },
  unreadDot: { position: "absolute", top: 0, right: 0, width: 8, height: 8, borderRadius: 4 },
  avatar: {
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 3,
    borderColor: "rgba(255, 255, 255, 0.85)",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
  },
  heroText: { color: "#FFFFFF", textAlign: "center" },
  verifiedPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: "rgba(255, 255, 255, 0.2)",
  },
});
