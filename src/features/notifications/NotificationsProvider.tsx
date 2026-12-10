import { router } from "expo-router";
import { PropsWithChildren, useEffect } from "react";
import { AppState } from "react-native";
import { useAuth } from "@/features/auth/AuthProvider";
import { handlePaymentReminderReceived, syncPaymentReminders } from "@/features/hearings/paymentReminder";
import { toDateParam } from "@/shared/lib/format";
import { supabase } from "@/shared/lib/supabase";
import { getMyProfile } from "@/features/profile/api";
import { getActiveConversation } from "./activeChat";
import { pushData } from "./pushData";
import { notificationBody, notificationTitle } from "./notificationText";
import { Notifications } from "./notificationsModule";
import { askForExactAlarmsOnce, configureNotifications, ensurePermission, isPushActive, presentNow, registerPushToken, syncCalendarReminders } from "./device";

/** Opens the screen a notification is about. */
function openFromNotification(data: Record<string, unknown> | undefined) {
  if (!data) return router.push("/(app)/notifications");
  if (data.kind === "agenda") {
    if (data.type === "hearing" && typeof data.itemId === "string") return router.push(`/(app)/hearings/${data.itemId}`);
    // To-dos aren't on the calendar: open that day's to-do list.
    if (data.type === "task" && typeof data.at === "string") return router.push(`/(app)/todos/${toDateParam(data.at)}`);
    if (typeof data.caseId === "string") return router.push(`/(app)/cases/${data.caseId}`);
    if (typeof data.at === "string") return router.push(`/(app)/(tabs)/calendar?date=${toDateParam(data.at)}`);
  }
  if (data.kind === "payment" && typeof data.caseId === "string") {
    router.push(`/(app)/cases/${data.caseId}`);
    // Tapped from the notification bar (the app was closed or in the
    // background): offer the WhatsApp reminder too, not just the case.
    handlePaymentReminderReceived(data);
    return;
  }
  if (data.kind === "verification") return router.push("/(app)/verification");
  if (typeof data.conversation_id === "string") {
    // Pushing a second copy of the chat on screen made Back need two taps.
    const open = getActiveConversation();
    if (open === data.conversation_id) return;
    return open ? router.replace(`/(app)/messages/${data.conversation_id}`) : router.push(`/(app)/messages/${data.conversation_id}`);
  }
  if (typeof data.post_id === "string") return router.push(`/(app)/posts/${data.post_id}`);
  if (typeof data.actor_id === "string") return router.push(`/(app)/network/${data.actor_id}`);
  router.push("/(app)/notifications");
}

/**
 * Signed-in notification wiring: permission, calendar reminders (refreshed
 * whenever the app comes to the foreground), live banners for new messages
 * and activity, push registration, and taps that open the right screen.
 */
export function NotificationsProvider({ children }: PropsWithChildren) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;

  useEffect(() => {
    if (!userId || !Notifications) return;
    const N = Notifications;
    configureNotifications();
    let enabled = true;

    const refresh = async () => {
      enabled = await getMyProfile()
        .then((p) => p.notifications_enabled !== false)
        .catch(() => true);
      if (!(await ensurePermission())) return;
      await syncCalendarReminders(enabled).catch((err) => console.warn("Reminder sync failed", err));
      await syncPaymentReminders(enabled).catch((err) => console.warn("Payment reminder sync failed", err));
    };

    refresh().then(() => {
      registerPushToken(userId);
      // After the notification prompt, never on top of it.
      if (enabled) askForExactAlarmsOnce().catch(() => {});
    });
    const appState = AppState.addEventListener("change", (state) => {
      // Also on leaving the app, so a hearing/task added or finished just
      // before is reminded (or not) even if the app isn't reopened first.
      if (state === "active" || state === "background") refresh();
    });

    // While the app is open, show new messages / activity as banners. With
    // remote push active the push itself does this, so skip to avoid doubles.
    const channel = supabase
      .channel(`notifications:${userId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "notifications", filter: `recipient_id=eq.${userId}` },
        (payload) => {
          const n = payload.new as { type: string; title: string; body: string | null; data: Record<string, unknown> | null };
          if (!enabled || isPushActive()) return;
          if (n.type === "new_message" && n.data?.conversation_id === getActiveConversation()) return;
          presentNow(notificationTitle(n.title), notificationBody(n.body ?? ""),{ ...(n.data ?? {}), type: n.type }, n.type === "new_message" ? "messages" : "default");
        },
      )
      .subscribe();

    const tapped = N.addNotificationResponseReceivedListener((response) => {
      N.clearLastNotificationResponse();
      openFromNotification(pushData(response.notification));
    });
    // Opened the app by tapping a notification while it was closed.
    // Cleared once handled: it's kept until then, so signing out and back in
    // (or a second account) jumped to an old notification's screen again.
    const last = N.getLastNotificationResponse();
    if (last) {
      N.clearLastNotificationResponse();
      openFromNotification(pushData(last.notification));
    }

    // Payment reminders show a richer in-app confirm instead of their OS
    // banner (suppressed in device.ts) while the app is foregrounded.
    const received = N.addNotificationReceivedListener((notification) => {
      const data = pushData(notification);
      if (data?.kind === "payment") handlePaymentReminderReceived(data);
    });

    return () => {
      appState.remove();
      tapped.remove();
      received.remove();
      supabase.removeChannel(channel);
    };
  }, [userId]);

  return children;
}
