import { router, Stack } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { useEffect } from "react";
import { Platform } from "react-native";
import { getAppLockMethod } from "@/features/applock/appLock";
import { useAuth } from "@/features/auth/AuthProvider";
import { UseTheAppScreen } from "@/features/auth/UseTheAppScreen";
import { isMobileWeb } from "@/shared/lib/openApp";
import { supabase } from "@/shared/lib/supabase";
import { isBiometricEnabledFor } from "@/features/biometric/biometric";
import { confirmAlert } from "@/shared/lib/alert";
import { NotificationsProvider } from "@/features/notifications/NotificationsProvider";
import { getMyProfile } from "@/features/profile/api";
import { HeaderBackButton } from "@/shared/ui/HeaderBackButton";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/shared/ui/theme";

export default function AppLayout() {
  const { colors, typography } = useTheme();
  const { t } = useTranslation();
  const userId = useAuth().session?.user.id;

  // First login after email verification: new profiles haven't completed
  // setup yet, so send them to the Basic information docket once. Saving or
  // skipping there stamps onboarding_completed_at, so this never repeats.
  useEffect(() => {
    // A phone browser still signed in from before the block: sign it out.
    if (isMobileWeb) {
      supabase.auth.signOut({ scope: "local" }).catch(() => {});
      return;
    }
    getMyProfile()
      .then(async (profile) => {
        if (!profile.onboarding_completed_at) return router.replace("/(app)/basic-info?onboarding=1");
        // Once set up, offer a 6-digit MPIN (then fingerprint) a single time,
        // so later opens skip the password. Phones only: web has no keychain.
        // Not when fingerprint/face login is already on: one lock is enough.
        if (Platform.OS === "web" || !userId) return;
        if ((await getAppLockMethod(userId)) || (await isBiometricEnabledFor(userId))) return;
        const key = `mpin.prompted.${userId}`;
        if (await SecureStore.getItemAsync(key)) return;
        await SecureStore.setItemAsync(key, "1");
        confirmAlert(t("lock.mpinTitle"), t("lock.mpinBody"), [
          { text: t("lock.later"), style: "cancel" },
          { text: t("lock.mpinSet"), onPress: () => router.push("/(app)/app-lock?setup=1") },
        ]);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once per user, not per language change
  }, [userId]);

  if (isMobileWeb) return <UseTheAppScreen />;

  return (
    <NotificationsProvider>
      <Stack
        screenOptions={{
          headerShown: false,
          // Every non-tab screen gets an explicit back arrow — modal screens
          // have no native one on iOS, so without this they could only be
          // dismissed by swiping down.
          headerLeft: () => <HeaderBackButton />,
          headerStyle: { backgroundColor: colors.surface },
          headerTintColor: colors.textPrimary,
          headerTitleStyle: { fontFamily: typography.title.fontFamily, fontWeight: "700" },
          headerShadowVisible: false,
        }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="clients/new" options={{ presentation: "modal", headerShown: true, title: t("cases.newClient") }} />
        <Stack.Screen name="clients/[id]" options={{ headerShown: true, title: "" }} />
        <Stack.Screen name="cases/new" options={{ presentation: "modal", headerShown: true, title: t("cases.newCase") }} />
        <Stack.Screen name="cases/[id]" options={{ headerShown: true, title: "" }} />
        <Stack.Screen name="cases/discontinue" options={{ presentation: "modal", headerShown: true, title: t("header.clientDiscontinued") }} />
        <Stack.Screen name="hearings/new" options={{ presentation: "modal", headerShown: true, title: t("common.scheduleHearing") }} />
        <Stack.Screen name="hearings/[id]" options={{ headerShown: true, title: "" }} />
        <Stack.Screen name="meetings/new" options={{ presentation: "modal", headerShown: true, title: t("header.newMeeting") }} />
        <Stack.Screen name="communications/new" options={{ presentation: "modal", headerShown: true, title: t("header.newCommunication") }} />
        <Stack.Screen name="tasks/new" options={{ presentation: "modal", headerShown: true, title: t("header.newTask") }} />
        <Stack.Screen name="todos/[date]" options={{ headerShown: true, title: "" }} />
        <Stack.Screen name="calculator" options={{ headerShown: true, title: t("quick.calculator") }} />
        <Stack.Screen name="festivals" options={{ headerShown: true, title: t("header.festivals") }} />
        <Stack.Screen name="transactions/new" options={{ presentation: "modal", headerShown: true, title: t("header.newTransaction") }} />
        <Stack.Screen name="transactions/receive" options={{ presentation: "modal", headerShown: true, title: t("header.editPayment") }} />
        <Stack.Screen name="transactions/[id]" options={{ headerShown: true, title: t("header.paymentDetails") }} />
        <Stack.Screen name="network/[id]" options={{ headerShown: true, title: "" }} />
        <Stack.Screen name="subscription" options={{ headerShown: true, title: t("header.subscription") }} />
        <Stack.Screen name="posts/new" options={{ presentation: "modal", headerShown: true, title: t("header.newPost") }} />
        <Stack.Screen name="posts/[id]" options={{ headerShown: true, title: "" }} />
        <Stack.Screen name="messages/[id]" options={{ headerShown: true, title: t("header.chat") }} />
        <Stack.Screen name="reports/new" options={{ presentation: "modal", headerShown: true, title: t("header.report") }} />
        <Stack.Screen name="notifications" options={{ headerShown: true, title: t("header.notifications") }} />
        <Stack.Screen name="basic-info" options={{ headerShown: true, title: t("header.basicInfo") }} />
        <Stack.Screen name="verification" options={{ headerShown: true, title: t("header.verification") }} />
        <Stack.Screen name="change-password" options={{ headerShown: true, title: t("header.changePassword") }} />
        <Stack.Screen name="manage-profile" options={{ headerShown: true, title: t("settings.manageProfile") }} />
        <Stack.Screen name="settings" options={{ headerShown: true, title: t("header.settings") }} />
        <Stack.Screen name="admin" options={{ headerShown: true, title: t("header.admin") }} />
        <Stack.Screen name="language" options={{ headerShown: true, title: t("language.title") }} />
        <Stack.Screen name="phone-number" options={{ headerShown: true, title: t("header.phoneLogin") }} />
        <Stack.Screen name="app-lock" options={{ headerShown: true, title: t("header.appLock") }} />
        <Stack.Screen name="about" options={{ headerShown: true, title: t("header.about") }} />
        <Stack.Screen name="faq" options={{ headerShown: true, title: t("header.faq") }} />
        <Stack.Screen name="help-support" options={{ headerShown: true, title: t("header.help") }} />
        <Stack.Screen name="nominee" options={{ headerShown: true, title: t("header.nominee") }} />
        <Stack.Screen name="privacy-grievance" options={{ headerShown: true, title: t("header.privacyGrievance") }} />
        <Stack.Screen name="message-backup" options={{ headerShown: true, title: t("header.messageBackup") }} />
        {/* Draws its own header (client + case summary) with a back arrow. */}
        <Stack.Screen name="ledger" />
      </Stack>
    </NotificationsProvider>
  );
}
