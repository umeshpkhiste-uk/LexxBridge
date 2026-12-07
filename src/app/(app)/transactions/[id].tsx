import Ionicons from "@expo/vector-icons/Ionicons";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Pressable } from "@/shared/ui/Pressable";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  deleteTransaction,
  EXPENSE_CATEGORIES,
  getReceiptUrl,
  getTransaction,
  INCOME_CATEGORIES,
  PAYMENT_METHODS,
  TransactionDetail,
  updateTransaction,
} from "@/features/transactions/api";
import { confirmAsync } from "@/shared/lib/confirm";
import { formatINR, parseAmount } from "@/shared/lib/format";
import { fromDateOnly } from "@/shared/lib/dateInput";
import { friendlyErrorMessage } from "@/shared/lib/errors";
import { AppModal } from "@/shared/ui/AppModal";
import { Button } from "@/shared/ui/Button";
import { DateField } from "@/shared/ui/DateField";
import { ErrorNotice } from "@/shared/ui/ErrorNotice";
import { SegmentedControl } from "@/shared/ui/SegmentedControl";
import { SelectField } from "@/shared/ui/SelectField";
import { TextField } from "@/shared/ui/TextField";
import { alertMessage } from "@/shared/lib/alert";
import { LoadState } from "@/shared/ui/LoadState";
import { RemoteImage } from "@/shared/ui/RemoteImage";
import { useTranslation } from "react-i18next";
import { dataLabel } from "@/shared/i18n/dataLabels";
import { dateLocale } from "@/shared/i18n/instance";
import { useTheme } from "@/shared/ui/theme";
import { holdLabel } from "@/shared/ui/HoldLabel";

function formatDay(dateStr: string) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(dateLocale(), { weekday: "short", day: "numeric", month: "long", year: "numeric" });
}

/** Details of a transaction, including its receipt / screenshot. Every
 * field but the linked client/case can be corrected after the fact — e.g. a
 * mistyped amount. Pending fees open the "receive payment" page instead. */
export default function TransactionDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, spacing, radius, typography } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [tx, setTx] = useState<TransactionDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [receiptFailed, setReceiptFailed] = useState(false);
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);
  const [viewerOpen, setViewerOpen] = useState(false);

  const [isEditing, setIsEditing] = useState(false);
  const [amount, setAmount] = useState("");
  const [isRefund, setIsRefund] = useState(false);
  const [category, setCategory] = useState("");
  const [date, setDate] = useState<Date | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<string | null>(null);
  const [referenceNumber, setReferenceNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [amountTouched, setAmountTouched] = useState(false);

  useEffect(() => {
    getTransaction(id)
      .then((t) => {
        if (t.type === "income" && t.status === "pending") {
          router.replace(`/(app)/transactions/receive?id=${t.id}`);
          return;
        }
        setTx(t);
        if (t.receipt_path)
          getReceiptUrl(t.receipt_path)
            .then(setReceiptUrl)
            .catch(() => setReceiptFailed(true));
      })
      .catch((err) => setError(friendlyErrorMessage(err)));
  }, [id, attempt]);

  const retryLoad = () => {
    setError(null);
    setReceiptFailed(false);
    setAttempt((n) => n + 1);
  };

  if (!tx) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <Stack.Screen options={{ title: t("header.paymentDetails") }} />
        <LoadState error={error} onRetry={retryLoad} />
      </View>
    );
  }

  const isExpense = tx.type === "expense";
  // While editing, the sign/tone track the toggle the advocate is currently
  // choosing, not the saved value, so it updates live.
  const showingRefund = isExpense && (isEditing ? isRefund : tx.is_refund);
  const tone = isExpense && !showingRefund ? colors.danger : colors.success;
  const categories = isExpense ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;

  const startEditing = () => {
    setAmount(String(tx.amount));
    setIsRefund(tx.is_refund);
    setCategory(tx.category);
    setDate(fromDateOnly(tx.transaction_date));
    setPaymentMethod(tx.payment_method);
    setReferenceNumber(tx.reference_number ?? "");
    setNotes(tx.notes ?? "");
    setError(null);
    setAmountTouched(false);
    setIsEditing(true);
  };

  const amountFormatError =
    amountTouched && (!amount.trim() || Number.isNaN(parseAmount(amount)) || parseAmount(amount) <= 0) ? t("caseForm.validAmount") : null;

  const saveEdit = async () => {
    setAmountTouched(true);
    const amountValue = parseAmount(amount);
    if (!amount.trim() || Number.isNaN(amountValue) || amountValue <= 0) {
      setError(t("txn.amountInvalid"));
      return;
    }
    if (!date) {
      setError(t("txn.selectDate"));
      return;
    }
    setError(null);
    setIsSaving(true);
    try {
      const updated = await updateTransaction(tx.id, {
        category,
        amount: amountValue,
        transactionDate: date,
        paymentMethod,
        referenceNumber,
        notes,
        isRefund: isExpense && isRefund,
      });
      setTx({ ...tx, ...updated });
      setIsEditing(false);
    } catch (err) {
      setError(friendlyErrorMessage(err));
    } finally {
      setIsSaving(false);
    }
  };

  const confirmDelete = async () => {
    const confirmed = await confirmAsync(
      t("txn.deleteTitle"),
      t("txn.deleteBody"),
      t("common.delete")
    );
    if (!confirmed) return;
    setIsDeleting(true);
    try {
      await deleteTransaction(tx);
      router.back();
    } catch (err) {
      setIsDeleting(false);
      alertMessage(t("txn.deleteFailed"), friendlyErrorMessage(err));
    }
  };

  const rows: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string | null }[] = [
    { icon: "person-outline", label: t("caseForm.client"), value: tx.clients?.full_name ?? null },
    { icon: "briefcase-outline", label: t("caseForm.case"), value: tx.cases?.title ?? null },
  ];

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xxl }}>
      <Stack.Screen
        options={{
          title: isExpense ? t("txn.expenseDetails") : t("header.paymentDetails"),
          headerRight: () =>
            isEditing ? (
              <Pressable
                onPress={() => setIsEditing(false)}
                hitSlop={10}
                accessibilityLabel={t("txn.cancelEditing")}
                style={{ paddingRight: spacing.sm }}
              >
                <Text style={[typography.body, { color: colors.textSecondary }]}>{t("common.cancel")}</Text>
              </Pressable>
            ) : (
              <View style={[styles.headerActions, { paddingRight: spacing.sm }]}>
                <Pressable onLongPress={holdLabel(t("txn.editEntry"))} onPress={startEditing} hitSlop={10} accessibilityLabel={t("txn.editEntry")} disabled={isDeleting}>
                  <Ionicons name="create-outline" size={22} color={colors.brand} />
                </Pressable>
                <Pressable onLongPress={holdLabel(t("txn.deleteEntry"))} onPress={confirmDelete} hitSlop={10} accessibilityLabel={t("txn.deleteEntry")} disabled={isDeleting}>
                  {isDeleting ? <ActivityIndicator size="small" color={colors.danger} /> : <Ionicons name="trash-outline" size={22} color={colors.danger} />}
                </Pressable>
              </View>
            ),
        }}
      />

      <View style={[styles.card, styles.hero, { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg }]}>
        <View style={[styles.badge, { backgroundColor: `${tone}1F` }]}>
          <Ionicons name={isExpense ? (showingRefund ? "arrow-down" : "arrow-up") : "checkmark-circle"} size={14} color={tone} />
          <Text style={[typography.label, { color: tone }]}>{isExpense ? (showingRefund ? t("ledger.refund") : t("ledger.expense")) : t("ledger.received")}</Text>
        </View>
        {isEditing ? (
          <>
            {isExpense ? (
              <SegmentedControl
                segments={[
                  { key: "expense", label: t("txn.expense") },
                  { key: "refund", label: t("txn.refundReceived") },
                ]}
                value={isRefund ? "refund" : "expense"}
                onChange={(key) => setIsRefund(key === "refund")}
                style={{ marginTop: spacing.sm }}
              />
            ) : null}
            <View
              style={[
                styles.amountEdit,
                { borderColor: amountFormatError ? colors.danger : colors.brand, borderRadius: radius.md, marginTop: spacing.sm },
              ]}
            >
              <Text style={[typography.display, { color: tone, fontSize: 28 }]}>{isExpense ? (showingRefund ? "+₹" : "−₹") : "₹"}</Text>
              <TextInput
                value={amount}
                onChangeText={setAmount}
                onBlur={() => setAmountTouched(true)}
                placeholder="e.g. 5000"
                keyboardType="decimal-pad"
                autoFocus
                style={[typography.display, { color: tone, fontSize: 28, flex: 1 }]}
              />
            </View>
            {amountFormatError ? (
              <Text style={[typography.caption, { color: colors.danger, marginTop: spacing.xs }]}>{amountFormatError}</Text>
            ) : null}
          </>
        ) : (
          <Text style={[typography.display, { color: tone, fontSize: 34, marginTop: spacing.sm }]}>
            {isExpense ? (showingRefund ? "+" : "−") : ""}
            {formatINR(Number(tx.amount))}
          </Text>
        )}
      </View>

      {isEditing ? (
        <View style={[styles.card, { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.md }]}>
          <SelectField label={t("txn.category")} icon="pricetag-outline" value={category} options={categories.map((c) => ({ value: c, label: dataLabel(c) }))} onChange={setCategory} />
          <DateField label={isExpense ? t("txn.date") : t("txn.receivedOn")} value={date} onChange={setDate} maximumDate={new Date()} />
          <SelectField
            label={t("txn.paymentMethod")}
            icon="wallet-outline"
            placeholder={t("txn.selectPaymentMethod")}
            value={paymentMethod}
            options={PAYMENT_METHODS.map((m) => ({ value: m, label: dataLabel(m) }))}
            onChange={setPaymentMethod}
          />
          <TextField label={t("txn.reference")} placeholder={t("txn.referencePlaceholder")} value={referenceNumber} onChangeText={setReferenceNumber} />
          <TextField label={t("clientForm.notes")} placeholder={t("txn.notesShortPlaceholder")} value={notes} onChangeText={setNotes} multiline />

          {error ? <ErrorNotice message={error} style={{ marginBottom: spacing.sm }} /> : null}
          <Button label={t("caseForm.saveChanges")} onPress={saveEdit} loading={isSaving} pill />
        </View>
      ) : (
        <View style={[styles.card, { backgroundColor: colors.surface, borderRadius: radius.lg, paddingHorizontal: spacing.md }]}>
          {[
            { icon: "pricetag-outline" as const, label: t("txn.category"), value: dataLabel(tx.category) },
            { icon: "calendar-outline" as const, label: isExpense ? t("txn.date") : t("txn.receivedOn"), value: formatDay(tx.transaction_date) },
            ...rows,
            { icon: "wallet-outline" as const, label: t("txn.paymentMethod"), value: tx.payment_method && dataLabel(tx.payment_method) },
            { icon: "document-text-outline" as const, label: t("txn.reference"), value: tx.reference_number },
            { icon: "reader-outline" as const, label: t("clientForm.notes"), value: tx.notes },
          ]
            .filter((r) => r.value)
            .map((r, i) => (
              <View key={r.label} style={[styles.row, { borderTopColor: colors.border, borderTopWidth: i ? StyleSheet.hairlineWidth : 0 }]}>
                <Ionicons name={r.icon} size={18} color={colors.textSecondary} />
                <Text style={[typography.body, { color: colors.textSecondary, width: 120 }]}>{r.label}</Text>
                <Text style={[typography.bodyStrong, { color: colors.textPrimary, flex: 1, textAlign: "right" }]}>{r.value}</Text>
              </View>
            ))}
        </View>
      )}

      {!isEditing ? (
        <View style={[styles.card, { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.md }]}>
          <Text style={[typography.subtitle, { color: colors.textPrimary, marginBottom: spacing.sm }]}>{t("txn.receiptTitle")}</Text>
          {!tx.receipt_path ? (
            <Text style={[typography.body, { color: colors.textSecondary }]}>{t("txn.noReceipt")}</Text>
          ) : receiptUrl ? (
            <Pressable onPress={() => setViewerOpen(true)} accessibilityLabel={t("txn.viewFullScreen")}>
              <RemoteImage uri={receiptUrl} style={{ width: "100%", height: 260, borderRadius: radius.md }} />
              <Text style={[typography.caption, { color: colors.brand, textAlign: "center", marginTop: spacing.xs }]}>{t("txn.tapFullScreen")}</Text>
            </Pressable>
          ) : (
            <LoadState error={receiptFailed ? t("txn.receiptLoadFailed") : null} onRetry={retryLoad} />
          )}
        </View>
      ) : null}

      <AppModal visible={viewerOpen} transparent animationType="fade" onRequestClose={() => setViewerOpen(false)}>
        <Pressable style={styles.viewer} onPress={() => setViewerOpen(false)} accessibilityLabel={t("txn.closeReceipt")}>
          {receiptUrl ? <RemoteImage uri={receiptUrl} style={{ width: "100%", height: "85%" }} contentFit="contain" /> : null}
          <View style={[styles.viewerClose, { top: insets.top + 12 }]}>
            <Ionicons name="close" size={28} color="#FFFFFF" />
          </View>
        </Pressable>
      </AppModal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 16 },
  card: {
    shadowColor: "#0F172A",
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  hero: { alignItems: "center" },
  badge: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  amountEdit: { flexDirection: "row", alignItems: "center", borderWidth: 1.5, paddingHorizontal: 12, minWidth: 180, justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 14 },
  viewer: { flex: 1, backgroundColor: "rgba(0,0,0,0.95)", alignItems: "center", justifyContent: "center" },
  viewerClose: { position: "absolute", right: 20 },
});
