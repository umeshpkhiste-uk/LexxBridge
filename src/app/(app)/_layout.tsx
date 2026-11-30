import { router, Stack } from "expo-router";
import { useEffect } from "react";
import { NotificationsProvider } from "@/features/notifications/NotificationsProvider";
import { getMyProfile } from "@/features/profile/api";
import { HeaderBackButton } from "@/shared/ui/HeaderBackButton";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/shared/ui/theme";

export default function AppLayout() {
  const { colors, typography } = useTheme();
  const { t } = useTranslation();

  // First login after email verification: new profiles haven't completed
  // setup yet, so send them to the Basic information docket once. Saving or
  // skipping there stamps onboarding_completed_at, so this never repeats.
  useEffect(() => {
    getMyProfile()
      .then((profile) => {
        if (!profile.onboarding_completed_at) router.replace("/(app)/basic-info?onboarding=1");
      })
      .catch(() => {});
  }, []);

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
        <Stack.Screen name="community/new" options={{ presentation: "modal", headerShown: true, title: t("header.newCommunity") }} />
        <Stack.Screen name="community/[id]" options={{ headerShown: true, title: "" }} />
        <Stack.Screen name="community/[id]/members" options={{ headerShown: true, title: t("header.members") }} />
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
