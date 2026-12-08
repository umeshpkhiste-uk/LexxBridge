import * as WebBrowser from "expo-web-browser";
import { Platform } from "react-native";
import { UserFacingError } from "@/shared/lib/errors";
import { createSubscription } from "./api";
import { t } from "@/shared/i18n/instance";

const CHECKOUT_SCRIPT = "https://checkout.razorpay.com/v1/checkout.js";

type RazorpayInstance = { open: () => void; on: (event: string, cb: (response: unknown) => void) => void };
type RazorpayConstructor = new (options: Record<string, unknown>) => RazorpayInstance;

function loadCheckoutScript(): Promise<RazorpayConstructor> {
  const w = window as unknown as { Razorpay?: RazorpayConstructor };
  if (w.Razorpay) return Promise.resolve(w.Razorpay);
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = CHECKOUT_SCRIPT;
    script.onload = () => (w.Razorpay ? resolve(w.Razorpay) : reject(new Error("Checkout didn't load")));
    script.onerror = () => reject(new UserFacingError(t("ufe.paymentPageFailed")));
    document.body.appendChild(script);
  });
}

/** Where the monthly plan can be bought. Play doesn't allow selling it
 * outside Google Play Billing, so in the phone app only tester builds
 * (EXPO_PUBLIC_TESTER_CHECKOUT=1, closed-testing profile) offer Razorpay.
 * shortcut: Razorpay on Android for testers only; replace with Play Billing before production. */
export const CAN_BUY = Platform.OS === "web" || process.env.EXPO_PUBLIC_TESTER_CHECKOUT === "1";

/** Opens Razorpay Checkout. Resolves "paid" once the payment goes through,
 * "closed" if the user closes it — in the phone app, "unknown" when the
 * payment page is closed, since it can't report back. The subscription only
 * shows as active once Razorpay's webhook has reached the server — the caller
 * polls for that. */
export async function openCheckout(): Promise<"paid" | "closed" | "unknown"> {
  if (!CAN_BUY) throw new UserFacingError(t("ufe.subscribeOnWeb"));
  if (Platform.OS !== "web") {
    const { shortUrl } = await createSubscription();
    if (!shortUrl) throw new UserFacingError(t("ufe.paymentPageFailed"));
    await WebBrowser.openBrowserAsync(shortUrl);
    return "unknown";
  }
  const [Razorpay, { subscriptionId, keyId, email }] = await Promise.all([loadCheckoutScript(), createSubscription()]);
  return new Promise((resolve) => {
    const checkout = new Razorpay({
      key: keyId,
      subscription_id: subscriptionId,
      name: "LexxBridge",
      description: "Monthly plan",
      prefill: email ? { email } : undefined,
      theme: { color: "#1E3A5F" },
      handler: () => resolve("paid"),
      modal: { ondismiss: () => resolve("closed") },
    });
    checkout.open();
  });
}
