import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Platform, Text, View } from "react-native";
import { PressableText } from "@/shared/ui/Pressable";
import { cancelSubscription, countMyClients, FREE_CLIENT_LIMIT, getMyPlan, getPlanPrice, MyPlan } from "@/features/subscription/api";
import { openCheckout } from "@/features/subscription/checkout";
import { alertMessage, confirmAlert } from "@/shared/lib/alert";
import { formatINR } from "@/shared/lib/format";
import { Badge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { ErrorNotice } from "@/shared/ui/ErrorNotice";
import { ScreenContainer } from "@/shared/ui/ScreenContainer";
import { friendlyErrorMessage } from "@/shared/lib/errors";
import { LoadState } from "@/shared/ui/LoadState";
import { useTranslation } from "react-i18next";
import { dateLocale } from "@/shared/i18n/instance";
import { useTheme } from "@/shared/ui/theme";

const formatDay = (iso: string) => new Date(iso).toLocaleDateString(dateLocale(), { day: "numeric", month: "short", year: "numeric" });

const daysLeft = (iso: string) => Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000));

// Google Play and the App Store don't allow selling a subscription, or
// pointing to where to buy one, outside their own billing. So the phone app
// only shows the plan; buying happens on the web (it unlocks the app too).
const CAN_BUY = Platform.OS === "web";

const PAID_FEATURES = ["sub.f1", "sub.f2", "sub.f3", "sub.f4"];

/** Profile → Plan & Subscription: what plan you're on, and subscribe / cancel. */
export default function SubscriptionScreen() {
  const { colors, spacing, typography } = useTheme();
  const { t } = useTranslation();
  const [plan, setPlan] = useState<MyPlan | null>(null);
  const [clientCount, setClientCount] = useState<number | null>(null);
  const [price, setPrice] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [activating, setActivating] = useState(false);

  const load = useCallback(async () => {
    try {
      const [p, count] = await Promise.all([getMyPlan(), countMyClients()]);
      setPlan(p);
      setClientCount(count);
      setError(null);
      return p;
    } catch (err) {
      setError(friendlyErrorMessage(err));
      return null;
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
      if (!CAN_BUY) return;
      getPlanPrice()
        .then((p) => setPrice(p.amount))
        .catch(() => setPrice(null));
    }, [load]),
  );

  const subscribe = async () => {
    setBusy(true);
    try {
      const result = await openCheckout();
      if (result !== "paid") return;
      // The payment is done; the plan turns "paid" once Razorpay's webhook
      // reaches the server — usually a few seconds.
      setActivating(true);
      for (let i = 0; i < 15; i++) {
        const p = await load();
        if (p?.plan === "paid") {
          alertMessage(t("sub.subscribedTitle"), t("sub.subscribedBody"));
          return;
        }
        await new Promise((r) => setTimeout(r, 2000));
      }
      alertMessage(t("sub.paymentReceivedTitle"), t("sub.paymentReceivedBody"));
    } catch (err) {
      alertMessage(t("sub.subscribeFailed"), friendlyErrorMessage(err));
    } finally {
      setBusy(false);
      setActivating(false);
    }
  };

  const cancel = () => {
    confirmAlert(
      t("sub.cancelTitle"),
      plan?.paidUntil ? t("sub.cancelBodyUntil", { date: formatDay(plan.paidUntil) }) : t("sub.cancelBody"),
      [
        { text: t("sub.keep"), style: "cancel" },
        {
          text: t("sub.cancel"),
          style: "destructive",
          onPress: async () => {
            setBusy(true);
            try {
              await cancelSubscription();
              // Wait briefly for the webhook so the page shows the new state.
              for (let i = 0; i < 5; i++) {
                const p = await load();
                if (p?.status === "cancelled") break;
                await new Promise((r) => setTimeout(r, 2000));
              }
            } catch (err) {
              alertMessage(t("sub.cancelFailed"), friendlyErrorMessage(err));
            } finally {
              setBusy(false);
            }
          },
        },
      ],
    );
  };

  if (!plan) {
    return (
      <ScreenContainer style={{ alignItems: "center", justifyContent: "center" }}>
        <LoadState
          error={error}
          onRetry={() => {
            setError(null);
            load();
          }}
        />
      </ScreenContainer>
    );
  }

  const cancelled = plan.plan === "paid" && plan.status === "cancelled";
  const card = { padding: spacing.md, borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, gap: spacing.sm };

  return (
    <ScreenContainer scroll>
      {error ? <ErrorNotice message={error} style={{ marginBottom: spacing.md }} /> : null}

      <View style={[card, { marginBottom: spacing.lg }]}>
        {plan.plan === "paid" ? (
          <>
            <Badge label={cancelled ? t("sub.monthlyCancelled") : t("profile.planMonthly")} tone={cancelled ? "warning" : "success"} />
            <Text style={[typography.body, { color: colors.textPrimary }]}>
              {cancelled
                ? t("sub.unlockedUntil", { date: plan.paidUntil ? formatDay(plan.paidUntil) : t("sub.endOfPaidMonth") })
                : plan.paidUntil
                  ? t("sub.renews", { date: formatDay(plan.paidUntil) })
                  : t("sub.everything")}
            </Text>
          </>
        ) : plan.plan === "trial" ? (
          <>
            <Badge label={t("profile.planTrial", { days: daysLeft(plan.trialEndsAt) })} tone="brand" />
            <Text style={[typography.body, { color: colors.textPrimary }]}>
              {t(CAN_BUY ? "sub.trialUnlockedBuy" : "sub.trialUnlocked", { date: formatDay(plan.trialEndsAt), limit: FREE_CLIENT_LIMIT })}
            </Text>
          </>
        ) : (
          <>
            <Badge label={t("sub.freePlan")} tone="neutral" />
            <Text style={[typography.body, { color: colors.textPrimary }]}>
              {t("sub.freeUsed", { used: clientCount ?? 0, limit: FREE_CLIENT_LIMIT })}
            </Text>
          </>
        )}
      </View>

      {CAN_BUY && plan.plan !== "paid" ? (
        <View style={[card, { marginBottom: spacing.lg }]}>
          <Text style={[typography.subtitle, { color: colors.textPrimary }]}>
            {price != null ? t("sub.monthlyPrice", { price: formatINR(price) }) : t("profile.planMonthly")}
          </Text>
          {PAID_FEATURES.map((f) => (
            <Text key={f} style={[typography.body, { color: colors.textSecondary }]}>
              ✓ {t(f)}
            </Text>
          ))}
          <View style={{ marginTop: spacing.sm }}>
            <Button label={activating ? t("sub.activating") : t("sub.subscribe")} onPress={subscribe} loading={busy} />
          </View>
          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            {t("sub.renewsNote")}{" "}
            <PressableText style={{ color: colors.brand, fontWeight: "600" }} onPress={() => router.push("/legal/refund")}>
              {t("profile.refund")}
            </PressableText>
          </Text>
        </View>
      ) : null}

      {plan.plan === "paid" && !cancelled ? <Button label={t("sub.cancel")} variant="secondary" onPress={cancel} loading={busy} /> : null}
      {plan.plan === "paid" ? (
        <PressableText
          style={[typography.caption, { color: colors.brand, fontWeight: "600", textAlign: "center", marginTop: spacing.md }]}
          onPress={() => router.push("/legal/refund")}
        >
          {t("profile.refund")}
        </PressableText>
      ) : null}
    </ScreenContainer>
  );
}
