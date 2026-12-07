import * as Crypto from "expo-crypto";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  getTransaction,
  INCOME_CATEGORIES,
  PAYMENT_METHODS,
  recordPartialPayment,
  TransactionDetail,
  updateTransactionCategory,
} from "@/features/transactions/api";
import { PickedReceipt, ReceiptPicker } from "@/shared/ui/ReceiptPicker";
import { formatINR, parseAmount } from "@/shared/lib/format";
import { friendlyErrorMessage } from "@/shared/lib/errors";
import { Button } from "@/shared/ui/Button";
import { ErrorNotice } from "@/shared/ui/ErrorNotice";
import { ScreenContainer } from "@/shared/ui/ScreenContainer";
import { SegmentedControl } from "@/shared/ui/SegmentedControl";
import { SelectField } from "@/shared/ui/SelectField";
import { TextField } from "@/shared/ui/TextField";
import { LoadState } from "@/shared/ui/LoadState";
import { useTranslation } from "react-i18next";
import { dataLabel } from "@/shared/i18n/dataLabels";
import { useTheme } from "@/shared/ui/theme";

/**
 * Edit a pending fee: change its category, or mark it (fully or partly)
 * received — with how it was paid and a receipt / screenshot. Anything
 * already received opens the read-only details page instead.
 */
export default function EditPendingPaymentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, spacing, radius, typography } = useTheme();
  const { t } = useTranslation();

  const [tx, setTx] = useState<TransactionDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState<"pending" | "received">("pending");
  const [amountReceived, setAmountReceived] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<PickedReceipt | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [amountTouched, setAmountTouched] = useState(false);
  // One key per visit: tapping Save again after a lost reply replays it instead of paying twice.
  const [paymentKey] = useState(() => Crypto.randomUUID());

  useEffect(() => {
    getTransaction(id)
      .then((t) => {
        if (t.status !== "pending" || t.type !== "income") {
          router.replace(`/(app)/transactions/${t.id}`);
          return;
        }
        setTx(t);
        setCategory(t.category);
        setAmountReceived(String(Number(t.amount)));
        setPaymentMethod(t.payment_method);
      })
      .catch((err) => setLoadError(friendlyErrorMessage(err)));
  }, [id, attempt]);

  const retryLoad = () => {
    setLoadError(null);
    setAttempt((n) => n + 1);
  };

  if (!tx) {
    return (
      <ScreenContainer style={{ alignItems: "center", justifyContent: "center" }}>
        <Stack.Screen options={{ title: t("header.editPayment") }} />
        <LoadState error={loadError} onRetry={retryLoad} />
      </ScreenContainer>
    );
  }

  const pendingAmount = Number(tx.amount);
  const received = parseAmount(amountReceived) || 0;
  const remaining = Math.max(pendingAmount - received, 0);
  const categories = INCOME_CATEGORIES.includes(tx.category) ? INCOME_CATEGORIES : [tx.category, ...INCOME_CATEGORIES];
  const amountError =
    status === "received" && amountTouched
      ? !amountReceived.trim() || Number.isNaN(received) || received <= 0
        ? t("txn.enterReceived")
        : received > pendingAmount
          ? t("txn.notMoreThanPending", { amount: formatINR(pendingAmount) })
          : null
      : null;

  const handleSave = async () => {
    setAmountTouched(true);
    if (status === "received") {
      if (!amountReceived.trim() || Number.isNaN(received) || received <= 0) return setError(t("txn.enterReceived"));
      if (received > pendingAmount) return setError(t("txn.notMoreThanPending", { amount: formatINR(pendingAmount) }));
    }
    setError(null);
    setIsSubmitting(true);
    try {
      if (category !== tx.category) await updateTransactionCategory(tx.id, category);
      if (status === "received") await recordPartialPayment(tx.id, received, { paymentMethod, receipt, idempotencyKey: paymentKey });
      router.back();
    } catch (err) {
      setError(friendlyErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const who = [tx.clients?.full_name, tx.cases?.title].filter(Boolean).join(" · ");

  return (
    <ScreenContainer scroll>
      <Stack.Screen options={{ title: t("header.editPayment") }} />

      <View style={[styles.summary, { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.md, marginBottom: spacing.lg }]}>
        <Text style={[typography.caption, { color: colors.textSecondary }]}>{who || t("txn.pendingFee")}</Text>
        <Text style={[typography.title, { color: colors.warning, marginTop: 2 }]}>{formatINR(pendingAmount)}</Text>
        <Text style={[typography.caption, { color: colors.textSecondary }]}>{t("common.pending")}</Text>
      </View>

      <SelectField
        label={t("txn.category")}
        icon="pricetag-outline"
        value={category}
        options={categories.map((c) => ({ value: c, label: dataLabel(c) }))}
        onChange={setCategory}
      />

      <Text style={[typography.label, { color: colors.textSecondary, marginBottom: spacing.xs }]}>{t("txn.status")}</Text>
      <SegmentedControl
        segments={[
          { key: "pending", label: t("common.pending") },
          { key: "received", label: t("ledger.received") },
        ]}
        value={status}
        onChange={(key) => {
          setStatus(key as "pending" | "received");
          setError(null);
        }}
      />

      {status === "received" ? (
        <>
          <TextField
            label={t("txn.amountReceived")}
            placeholder={t("txn.amountPlaceholder")}
            value={amountReceived}
            onChangeText={setAmountReceived}
            onBlur={() => setAmountTouched(true)}
            keyboardType="decimal-pad"
            error={amountError ?? undefined}
          />
          {received > 0 && remaining > 0 ? (
            <Text style={[typography.caption, { color: colors.warning, marginTop: -spacing.sm, marginBottom: spacing.md }]}>
              {formatINR(remaining)} will stay pending
            </Text>
          ) : null}
          <SelectField
            label={t("txn.paymentMethod")}
            icon="wallet-outline"
            placeholder={t("txn.selectPaymentMethod")}
            value={paymentMethod}
            options={PAYMENT_METHODS.map((m) => ({ value: m, label: dataLabel(m) }))}
            onChange={setPaymentMethod}
          />
          <ReceiptPicker value={receipt} onChange={setReceipt} />
        </>
      ) : null}

      {error ? <ErrorNotice message={error} style={{ marginBottom: spacing.md }} /> : null}

      <Button label={status === "received" ? t("txn.recordPayment") : t("caseForm.saveChanges")} onPress={handleSave} loading={isSubmitting} pill />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  summary: { alignItems: "center" },
});
