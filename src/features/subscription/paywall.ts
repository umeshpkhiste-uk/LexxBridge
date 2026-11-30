import { router } from "expo-router";
import { Platform } from "react-native";
import { t } from "@/shared/i18n/instance";
import { alertMessage, confirmAlert } from "@/shared/lib/alert";
import { countMyClients, FREE_CLIENT_LIMIT, getMyPlan } from "./api";

const goToSubscription = () => router.push("/(app)/subscription");

/** On the web: offer to subscribe. In the phone app: just explain — Play and
 * the App Store don't allow pointing to a purchase outside their billing. */
function showPlanLimit(title: string, limit: string) {
  if (Platform.OS !== "web") return alertMessage(title, limit);
  confirmAlert(title, t("paywall.subscribeHint", { limit }), [
    { text: t("reminder.notNow"), style: "cancel" },
    { text: t("paywall.subscribe"), onPress: goToSubscription },
  ]);
}

/** The popup shown when a free-plan advocate tries to add a 6th client. */
export function showClientLimitPopup() {
  showPlanLimit(t("paywall.limitTitle"), t("paywall.limitBody", { count: FREE_CLIENT_LIMIT }));
}

/** Call before opening the new-client form. Shows the limit popup and
 * returns false when a free-plan advocate already has the maximum. Lets the
 * user through if the check itself fails — the database still enforces the
 * limit when the client is saved. */
export async function canAddClient(): Promise<boolean> {
  const check = async () => {
    try {
      const { plan } = await getMyPlan();
      if (plan !== "free") return true;
      if ((await countMyClients()) < FREE_CLIENT_LIMIT) return true;
      showClientLimitPopup();
      return false;
    } catch {
      return true;
    }
  };
  // On a slow network the check can take the full request timeout, and the
  // New Client tab looked dead. Open the form after 3 s; the database still
  // enforces the limit when the client is saved.
  return Promise.race([check(), new Promise<boolean>((resolve) => setTimeout(() => resolve(true), 3000))]);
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
    showPlanLimit(t("paywall.notIncludedTitle"), t("paywall.notIncludedBody"));
  }
  return false;
}
