import { router } from "expo-router";
import { Platform } from "react-native";
import { alertMessage, confirmAlert } from "@/shared/lib/alert";
import { countMyClients, FREE_CLIENT_LIMIT, getMyPlan } from "./api";

const goToSubscription = () => router.push("/(app)/subscription");

/** On the web: offer to subscribe. In the phone app: just explain — Play and
 * the App Store don't allow pointing to a purchase outside their billing. */
function showPlanLimit(title: string, limit: string) {
  if (Platform.OS !== "web") return alertMessage(title, limit);
  confirmAlert(title, `${limit} Subscribe to the monthly plan for unlimited clients and full use of every feature.`, [
    { text: "Not now", style: "cancel" },
    { text: "Subscribe", onPress: goToSubscription },
  ]);
}

/** The popup shown when a free-plan advocate tries to add a 6th client. */
export function showClientLimitPopup() {
  showPlanLimit("Free plan limit reached", `You've added ${FREE_CLIENT_LIMIT} clients — the most the free plan allows.`);
}

/** Call before opening the new-client form. Shows the limit popup and
 * returns false when a free-plan advocate already has the maximum. Lets the
 * user through if the check itself fails — the database still enforces the
 * limit when the client is saved. */
export async function canAddClient(): Promise<boolean> {
  try {
    const { plan } = await getMyPlan();
    if (plan !== "free") return true;
    if ((await countMyClients()) < FREE_CLIENT_LIMIT) return true;
    showClientLimitPopup();
    return false;
  } catch {
    return true;
  }
}

/** Payment reminders and fee statements are part of the monthly plan (and
 * the trial). Returns false — after showing the popup unless `silent` — on
 * the free plan. Fails open: if the plan can't be checked, the feature works. */
export async function canUseMoneyTools(opts: { silent?: boolean } = {}): Promise<boolean> {
  try {
    const { plan } = await getMyPlan();
    if (plan !== "free") return true;
  } catch {
    return true;
  }
  if (!opts.silent) {
    showPlanLimit("Not included in the free plan", "Payment reminders and fee statements (WhatsApp, email, SMS and PDF) aren't included in the free plan.");
  }
  return false;
}
