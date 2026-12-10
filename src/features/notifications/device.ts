import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as Device from "expo-device";
import { Platform } from "react-native";
import { listAgendaItems } from "@/features/calendar/api";
import { listPendingTasks } from "@/features/tasks/api";
import { t } from "@/shared/i18n/instance";
import { confirmAlert } from "@/shared/lib/alert";
import { supabase } from "@/shared/lib/supabase";
import { getActiveConversation } from "./activeChat";
import { pushData } from "./pushData";
import { Notifications } from "./notificationsModule";
import { buildReminders, ReminderSourceItem } from "./reminders";

/**
 * On-device notifications:
 *  - calendar reminders (hearings / meetings / tasks) scheduled locally, so
 *    they fire even with the app closed;
 *  - banners for new messages and activity while the app is open;
 *  - registering this phone for remote push (messages etc. with the app
 *    closed) once the project has an EAS project id.
 * The status-bar icon (Android) comes from app.json → expo-notifications.
 */

const BRAND = "#1E3A5F";
const REMINDER_PREFIX = "agenda:";

let configured = false;

/** Show banners even while the app is in the foreground — except payment
 * reminders, which show a richer in-app confirm popup instead (see
 * NotificationsProvider's addNotificationReceivedListener), so the plain
 * banner would just be a redundant duplicate. */
export function configureNotifications() {
  if (configured || !Notifications) return;
  configured = true;
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      const data = pushData(notification);
      const isPayment = data?.kind === "payment";
      // A push for the chat being read right now: it's already on screen.
      const isOpenChat = data?.type === "new_message" && !!data.conversation_id && data.conversation_id === getActiveConversation();
      const hide = isPayment || isOpenChat;
      return {
        shouldShowBanner: !hide,
        shouldShowList: !hide,
        shouldPlaySound: !isOpenChat,
        shouldSetBadge: false,
      };
    },
  });
  if (Platform.OS === "android") {
    Notifications.setNotificationChannelAsync("messages", {
      name: "Messages",
      importance: Notifications.AndroidImportance.HIGH,
      lightColor: BRAND,
      vibrationPattern: [0, 200, 120, 200],
    });
    Notifications.setNotificationChannelAsync("default", {
      name: "Reminders & activity",
      importance: Notifications.AndroidImportance.HIGH,
      lightColor: BRAND,
    });
  }
}

export async function ensurePermission(): Promise<boolean> {
  if (!Notifications) return false;
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted;
}

const EXACT_ALARMS_ASKED_KEY = "exact-alarms-asked";

/** Android 14+ starts with "Alarms & reminders" off (Android has no pop-up
 * for it), so reminders can arrive late. Asks once, after notifications are
 * allowed, and opens that setting if the user agrees. */
export async function askForExactAlarmsOnce(): Promise<void> {
  if (Platform.OS !== "android" || !Notifications) return;
  if ((await AsyncStorage.getItem(EXACT_ALARMS_ASKED_KEY)) === "yes") return;
  // Pointless (and odd) right after notifications were refused.
  if (!(await Notifications.getPermissionsAsync()).granted) return;
  if ((await Notifications.getExactAlarmPermissionsAsync()).granted) return;
  await AsyncStorage.setItem(EXACT_ALARMS_ASKED_KEY, "yes");
  confirmAlert(t("exactAlarm.title"), t("exactAlarm.body"), [
    { text: t("reminder.notNow"), style: "cancel" },
    { text: t("exactAlarm.open"), onPress: () => void Notifications!.requestExactAlarmPermissionsAsync().catch(() => {}) },
  ]);
}

let registeredToken: string | null = null;

/** Registers this phone for remote push. No-op until the app has an EAS
 * project id (run `eas init`) and runs on a real device build. */
export async function registerPushToken(userId: string): Promise<boolean> {
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!Notifications || !projectId || !Device.isDevice) return false;
  try {
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    // The function moves the phone's token to this account even if another
    // account on this phone still holds it (RLS lets only the owner update
    // the row, so a plain upsert failed and pushes kept going to them).
    let { error } = await supabase.rpc("register_push_token", { p_token: token, p_platform: Platform.OS });
    if (error) {
      // Until migration 0098 is applied.
      ({ error } = await supabase
        .from("push_tokens")
        .upsert({ token, user_id: userId, platform: Platform.OS, updated_at: new Date().toISOString() }, { onConflict: "token" }));
    }
    if (error) throw new Error(error.message);
    registeredToken = token;
    return true;
  } catch (err) {
    console.warn("Push registration failed", err);
    return false;
  }
}

/** Stop pushes to this phone (on log out). Must run while still signed in.
 * After a restart the token isn't remembered (e.g. signing out from the
 * lock screen), so it's looked up again rather than skipped. */
export async function unregisterPushToken(): Promise<void> {
  let token = registeredToken;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!token && Notifications && projectId && Device.isDevice) {
    token = (await Notifications.getExpoPushTokenAsync({ projectId }).catch(() => null))?.data ?? null;
  }
  if (!token) return;
  await supabase.from("push_tokens").delete().eq("token", token);
  registeredToken = null;
}

export function isPushActive() {
  return registeredToken !== null;
}

async function cancelReminders() {
  if (!Notifications) return;
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled.filter((n) => n.identifier.startsWith(REMINDER_PREFIX)).map((n) => Notifications!.cancelScheduledNotificationAsync(n.identifier)),
  );
}

/** Replaces all calendar reminders with ones for the next two weeks. */
export async function syncCalendarReminders(enabled: boolean): Promise<void> {
  if (!Notifications) return;
  if (!enabled) return cancelReminders();
  const from = new Date();
  const to = new Date(from.getTime() + 14 * 86_400_000);
  // Hearings/meetings come from the shared calendar agenda; to-dos are
  // fetched separately from the Tasks feature, which stays otherwise
  // independent of (never synced into) that calendar.
  const [agendaItems, pendingTasks] = await Promise.all([listAgendaItems({ from, to }), listPendingTasks()]);
  // Cancel only once the new list is in hand: a failed fetch (offline, or
  // the app suspended right after leaving it) keeps the old reminders.
  await cancelReminders();
  // From the start of today: a to-do on today's list is saved at midnight
  // and reminded at 9 AM, so "due after now" dropped it. buildReminders
  // skips times already past. Compared as times: the server's "+00:00"
  // and toISOString's "Z" don't sort reliably as text.
  const startOfToday = new Date(from);
  startOfToday.setHours(0, 0, 0, 0);
  const taskItems: ReminderSourceItem[] = pendingTasks
    .filter((t) => t.due_at && new Date(t.due_at) >= startOfToday && new Date(t.due_at) <= to)
    .map((t) => ({ id: t.id, type: "task", title: t.title, subtitle: null, at: t.due_at!, caseId: t.case_id }));
  const items: ReminderSourceItem[] = [...agendaItems, ...taskItems];
  for (const r of buildReminders(items)) {
    await Notifications!.scheduleNotificationAsync({
      identifier: `${REMINDER_PREFIX}${r.id}`,
      content: { title: r.title, body: r.body, data: r.data, sound: "default" },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: r.at, channelId: "default" },
    });
  }
}

/** Clear everything for this device (on log out / account switch). */
export async function clearDeviceNotifications(): Promise<void> {
  if (!Notifications) return;
  // All of them: payment reminders ("payment:…") showed the last account's
  // case and amount after sign-out too.
  await Notifications.cancelAllScheduledNotificationsAsync();
  await Notifications.dismissAllNotificationsAsync();
}

/** Immediate banner for an in-app notification while the app is open. */
export async function presentNow(title: string, body: string, data: Record<string, unknown>, channelId = "default") {
  if (!Notifications) return;
  await Notifications.scheduleNotificationAsync({
    content: { title, body, data, sound: "default" },
    trigger: Platform.OS === "android" ? { channelId } : null,
  });
}
