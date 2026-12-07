import Ionicons from "@expo/vector-icons/Ionicons";
import * as Crypto from "expo-crypto";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { Pressable } from "@/shared/ui/Pressable";
import { CaseSummary, listCases, updateCase } from "@/features/cases/api";
import { createTransaction, EXPENSE_CATEGORIES, INCOME_CATEGORIES, PAYMENT_METHODS, TransactionType } from "@/features/transactions/api";
import { ReceiptPicker } from "@/shared/ui/ReceiptPicker";
import { Button } from "@/shared/ui/Button";
import { ErrorNotice } from "@/shared/ui/ErrorNotice";
import { ScreenContainer } from "@/shared/ui/ScreenContainer";
import { SegmentedControl } from "@/shared/ui/SegmentedControl";
import { SelectField } from "@/shared/ui/SelectField";
import { TextField } from "@/shared/ui/TextField";
import { formatINR, parseAmount } from "@/shared/lib/format";
import { friendlyErrorMessage } from "@/shared/lib/errors";
import { useTranslation } from "react-i18next";
import { dataLabel } from "@/shared/i18n/dataLabels";
import { useTheme } from "@/shared/ui/theme";
import { holdLabel } from "@/shared/ui/HoldLabel";

const PAYMENT_ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  Cash: "cash-outline",
  UPI: "phone-portrait-outline",
  "Bank transfer (NEFT/RTGS/IMPS)": "business-outline",
  Cheque: "document-text-outline",
  Card: "card-outline",
  "Demand draft": "reader-outline",
  Other: "ellipsis-horizontal-circle-outline",
};

export default function NewTransactionScreen() {
  const { caseId, clientId } = useLocalSearchParams<{ caseId?: string; clientId?: string }>();
  const { colors, spacing, radius, typography } = useTheme();
  const { t } = useTranslation();

  const [entryId] = useState(() => Crypto.randomUUID());
  const [type, setType] = useState<TransactionType>("income");
  const [isRefund, setIsRefund] = useState(false);
  const [category, setCategory] = useState(INCOME_CATEGORIES[0]);
  const [amount, setAmount] = useState("");
  const [cases, setCases] = useState<CaseSummary[]>([]);
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(caseId ?? null);
  const [feeDraft, setFeeDraft] = useState("");
  const [isEditingFee, setIsEditingFee] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{ uri: string; mimeType: string } | null>(null);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [touched, setTouched] = useState<{ amount?: boolean; fee?: boolean }>({});

  const categories = type === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  const selectedCase = cases.find((c) => c.id === selectedCaseId) ?? null;
  const currentFee = selectedCase?.agreed_fee === null || selectedCase?.agreed_fee === undefined ? null : Number(selectedCase.agreed_fee);
  const amountFormatError =
    touched.amount && amount.trim() && (Number.isNaN(parseAmount(amount)) || parseAmount(amount) <= 0) ? t("caseForm.validAmount") : null;
  const feeFormatError =
    touched.fee && feeDraft.trim() && (Number.isNaN(parseAmount(feeDraft)) || parseAmount(feeDraft) < 0) ? t("txn.validFee") : null;

  // The client's cases: to pick which case a payment is for, and to read and
  // update that case's agreed total fees.
  useEffect(() => {
    if (!clientId && !caseId) return;
    listCases(clientId ? { clientId, includeArchived: true } : {})
      .then((rows) => {
        setCases(rows);
        setSelectedCaseId((prev) => prev ?? rows[0]?.id ?? null);
      })
      .catch(() => {});
  }, [clientId, caseId]);

  const selectCase = (id: string) => {
    setSelectedCaseId(id);
    setIsEditingFee(false);
    setFeeDraft("");
  };

  const startEditingFee = () => {
    setFeeDraft(currentFee !== null ? String(currentFee) : "");
    setIsEditingFee(true);
  };

  const handleTypeChange = (nextType: TransactionType) => {
    setType(nextType);
    setCategory(nextType === "income" ? INCOME_CATEGORIES[0] : EXPENSE_CATEGORIES[0]);
    setIsRefund(false);
  };

  const handleSave = async () => {
    setTouched({ amount: true, fee: true });
    const feeEditing = type === "income" && !!selectedCase && (isEditingFee || currentFee === null) && feeDraft.trim() !== "";
    const feeValue = feeEditing ? parseAmount(feeDraft) : null;
    if (feeEditing && (Number.isNaN(feeValue) || (feeValue ?? 0) < 0)) {
      setError(t("caseForm.feeInvalid"));
      return;
    }
    const feeChanged = feeEditing && feeValue !== currentFee;
    const amountValue = parseAmount(amount);
    const hasAmount = amount.trim() !== "";
    if (!hasAmount && !feeChanged) {
      setError(type === "income" ? t("txn.enterReceived") : t("txn.enterAmount"));
      return;
    }
    if (hasAmount && (Number.isNaN(amountValue) || amountValue <= 0)) {
      setError(t("txn.amountInvalid"));
      return;
    }
    setError(null);
    setIsSubmitting(true);
    try {
      if (feeChanged && selectedCase) await updateCase(selectedCase.id, { agreedFee: feeValue });
      if (hasAmount) {
        await createTransaction({
          id: entryId,
          caseId: selectedCaseId ?? undefined,
          clientId: clientId ?? selectedCase?.client_id,
          type,
          category,
          amount: amountValue,
          // Income is always money received; what's still due comes from the total fees.
          status: "completed",
          paymentMethod: paymentMethod ?? undefined,
          notes,
          receipt,
          isRefund: type === "expense" && isRefund,
        });
      }
      router.back();
    } catch (err) {
      setError(friendlyErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ScreenContainer scroll>
      <SegmentedControl
        segments={[
          { key: "income", label: t("txn.income") },
          { key: "expense", label: t("txn.expense") },
        ]}
        value={type}
        onChange={(key) => handleTypeChange(key as TransactionType)}
      />

      {type === "expense" ? (
        <SegmentedControl
          segments={[
            { key: "expense", label: t("txn.expense") },
            { key: "refund", label: t("txn.refundReceived") },
          ]}
          value={isRefund ? "refund" : "expense"}
          onChange={(key) => setIsRefund(key === "refund")}
        />
      ) : null}

      <SelectField
        label={t("txn.category")}
        icon="pricetag-outline"
        value={category}
        options={categories.map((c) => ({ value: c, label: dataLabel(c) }))}
        onChange={setCategory}
      />

      {!caseId && cases.length > 1 ? (
        <SelectField
          label={t("caseForm.case")}
          icon="briefcase-outline"
          value={selectedCaseId}
          options={cases.map((c) => ({ value: c.id, label: c.title }))}
          onChange={selectCase}
        />
      ) : null}

      {type === "income" && selectedCase ? (
        <View style={{ marginBottom: spacing.md }}>
          <Text style={[typography.label, { color: colors.textSecondary, marginBottom: spacing.xs }]}>
            {cases.length > 1 && !caseId ? t("caseForm.fee") : t("txn.feesFor", { case: selectedCase.title })}
          </Text>
          {isEditingFee || currentFee === null ? (
            <View
              style={[
                styles.feeRow,
                { borderColor: colors.brand, borderRadius: radius.lg, backgroundColor: colors.surface, paddingHorizontal: spacing.md },
              ]}
            >
              <Ionicons name="cash-outline" size={20} color={colors.brand} />
              <TextInput
                value={feeDraft}
                onChangeText={setFeeDraft}
                onBlur={() => setTouched((t) => ({ ...t, fee: true }))}
                placeholder={currentFee === null ? t("txn.feePlaceholder") : t("txn.newTotal")}
                placeholderTextColor={colors.textSecondary}
                keyboardType="decimal-pad"
                autoFocus={isEditingFee}
                style={[typography.body, { flex: 1, color: colors.textPrimary, height: 52 }]}
              />
              {isEditingFee ? (
                <Pressable onLongPress={holdLabel(t("txn.cancelEditFee"))} onPress={() => setIsEditingFee(false)} hitSlop={10} accessibilityLabel={t("txn.cancelEditFee")}>
                  <Ionicons name="close-circle" size={20} color={colors.textSecondary} />
                </Pressable>
              ) : null}
            </View>
          ) : null}
          {feeFormatError ? (
            <Text style={[typography.caption, { color: colors.danger, marginTop: spacing.xs }]}>{feeFormatError}</Text>
          ) : !(isEditingFee || currentFee === null) ? (
            <View
              style={[
                styles.feeRow,
                { borderColor: colors.border, borderRadius: radius.lg, backgroundColor: colors.surfaceAlt, paddingHorizontal: spacing.md },
              ]}
              accessibilityLabel={t("txn.feeLocked", { amount: formatINR(currentFee) })}
            >
              <Ionicons name="lock-closed-outline" size={18} color={colors.textSecondary} />
              <Text style={[typography.bodyStrong, { flex: 1, color: colors.textSecondary }]}>{formatINR(currentFee)}</Text>
              <Pressable onLongPress={holdLabel(t("txn.editFee"))} onPress={startEditingFee} hitSlop={10} style={styles.feeEdit} accessibilityLabel={t("txn.editFee")}>
                <Ionicons name="create-outline" size={20} color={colors.brand} />
              </Pressable>
            </View>
          ) : null}
          <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 4 }]}>
            {currentFee === null
              ? t("txn.feeHintNew")
              : isEditingFee
                ? t("txn.feeHintEditing")
                : t("txn.feeHintLocked")}
          </Text>
        </View>
      ) : null}

      <TextField
        label={type === "income" ? t("txn.amountReceived") : isRefund ? t("txn.amountRefunded") : t("txn.amount")}
        placeholder={t("txn.amountPlaceholder")}
        value={amount}
        onChangeText={setAmount}
        onBlur={() => setTouched((t) => ({ ...t, amount: true }))}
        keyboardType="decimal-pad"
        error={amountFormatError ?? undefined}
      />

      <SelectField
        label={t("txn.paymentMethod")}
        icon="wallet-outline"
        placeholder={t("txn.selectPaymentMethod")}
        value={paymentMethod}
        options={PAYMENT_METHODS.map((m) => ({ value: m, label: dataLabel(m), icon: PAYMENT_ICONS[m] }))}
        onChange={setPaymentMethod}
      />

      <ReceiptPicker value={receipt} onChange={setReceipt} />

      <TextField label={t("clientForm.notes")} placeholder={t("txn.notesPlaceholder")} value={notes} onChangeText={setNotes} multiline />

      {error ? <ErrorNotice message={error} style={{ marginBottom: spacing.md }} /> : null}

      <Button label={t("txn.save")} onPress={handleSave} loading={isSubmitting} pill />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  feeRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52, borderWidth: StyleSheet.hairlineWidth * 2 },
  feeEdit: { padding: 4 },
});
