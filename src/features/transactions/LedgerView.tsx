import * as Crypto from "expo-crypto";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect } from "expo-router";
import { useReloadOnChange } from "@/shared/hooks/useReloadOnChange";
import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { KeyboardAvoidingView, Linking, ScrollView, StyleSheet, Text, TextInput, View, type ViewInstance } from "react-native";
import { Pressable, PressableText } from "@/shared/ui/Pressable";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CaseDetail, getCase, listCases } from "@/features/cases/api";
import { Client, getClient } from "@/features/clients/api";
import { getMyProfile } from "@/features/profile/api";
import { formatINR, parseAmount } from "@/shared/lib/format";
import { friendlyErrorMessage } from "@/shared/lib/errors";
import { canUseMoneyTools } from "@/features/subscription/paywall";
import { SheetAction } from "@/shared/ui/ActionSheet";
import { AppModal } from "@/shared/ui/AppModal";
import { ContextMenu, measureAnchor, MenuAnchor } from "@/shared/ui/ContextMenu";
import { Button } from "@/shared/ui/Button";
import { DateField, toDateOnly } from "@/shared/ui/DateField";
import { DonutChart } from "@/shared/ui/DonutChart";
import { TextField } from "@/shared/ui/TextField";
import { alertMessage } from "@/shared/lib/alert";
import { LoadState } from "@/shared/ui/LoadState";
import { useTranslation } from "react-i18next";
import { dateLocale, t as tr } from "@/shared/i18n/instance";
import { dataLabel } from "@/shared/i18n/dataLabels";
import { useTheme } from "@/shared/ui/theme";
import { ClientTransaction, createTransaction, getReceiptUrl, listTransactionsForCase, listTransactionsForClient } from "./api";
import { computeFeeTotals } from "./feeTotals";
import { buildStatement, downloadStatementPdf, shareStatementViaWhatsApp, shareViaEmail, shareViaSms, shareViaSystem, StatementRange } from "./shareStatement";
import { holdLabel } from "@/shared/ui/HoldLabel";

type SharePeriod = { label: string; range?: StatementRange };

/** Inclusive first/last day of a "YYYY-MM" month key, as YYYY-MM-DD strings. */
function monthRange(monthKey: string): StatementRange {
  const [y, m] = monthKey.split("-").map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  return { from: `${monthKey}-01`, to: `${monthKey}-${String(lastDay).padStart(2, "0")}` };
}

type Filter = "all" | "received" | "pending" | "expenses";

type Props = {
  clientId: string;
  /** When set, only this case's transactions are shown. */
  caseId?: string;
  /** "screen" draws a full-bleed header with a back arrow; "embedded" is
   * for use inside another screen (e.g. the case Financials tab). */
  variant?: "screen" | "embedded";
};

function kindOf(t: ClientTransaction): Exclude<Filter, "all"> {
  if (t.type === "expense") return "expenses";
  return t.status === "pending" ? "pending" : "received";
}

function parseDay(dateStr: string) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function LedgerView({ clientId, caseId, variant = "screen" }: Props) {
  const { colors, spacing, radius, typography } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [client, setClient] = useState<Client | null>(null);
  const [caseDetail, setCaseDetail] = useState<CaseDetail | null>(null);
  const [scopeCases, setScopeCases] = useState<{ id: string; title: string; case_number: string | null; agreed_fee: number | null }[]>([]);
  const [transactions, setTransactions] = useState<ClientTransaction[]>([]);
  const [advocate, setAdvocate] = useState<{ name: string | null; phone: string | null; address: string | null; upiId: string | null }>({
    name: null,
    phone: null,
    address: null,
    upiId: null,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [month, setMonth] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"sharePeriod" | "shareMonth" | "shareChannel" | "month" | null>(null);
  const [sheetAnchor, setSheetAnchor] = useState<MenuAnchor | null>(null);
  const heroShareButtonRef = useRef<ViewInstance>(null);
  const cardShareButtonRef = useRef<ViewInstance>(null);
  const monthFilterButtonRef = useRef<ViewInstance>(null);
  const [sharePeriod, setSharePeriod] = useState<SharePeriod>({ label: "Complete transaction history" });
  const [customRangeOpen, setCustomRangeOpen] = useState(false);
  const [customFrom, setCustomFrom] = useState<Date | null>(null);
  const [customTo, setCustomTo] = useState<Date | null>(null);
  const [markingPaid, setMarkingPaid] = useState<"fee" | "expense" | null>(null);
  const [markPaidRequest, setMarkPaidRequest] = useState<{ kind: "fee" | "expense"; pending: number; id: string } | null>(null);
  const [markAmount, setMarkAmount] = useState("");
  const [markAmountError, setMarkAmountError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let isMounted = true;
      Promise.all([
        getClient(clientId),
        caseId ? getCase(caseId) : Promise.resolve(null),
        caseId ? listTransactionsForCase(caseId) : listTransactionsForClient(clientId),
        getMyProfile().catch(() => null),
        caseId ? Promise.resolve(null) : listCases({ clientId, includeArchived: true }),
      ])
        .then(([clientData, caseData, transactionData, profile, clientCases]) => {
          if (!isMounted) return;
          setClient(clientData);
          setCaseDetail(caseData);
          setScopeCases(caseData ? [caseData] : (clientCases ?? []));
          setTransactions(transactionData as ClientTransaction[]);
          setAdvocate({
            name: profile?.full_name ?? null,
            phone: profile?.phone ?? null,
            address: profile?.chamber_address ?? profile?.address_line ?? null,
            upiId: profile?.upi_id ?? null,
          });
          setError(null);
        })
        .catch((err) => isMounted && setError(friendlyErrorMessage(err)))
        .finally(() => isMounted && setIsLoading(false));
      return () => {
        isMounted = false;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps -- attempt re-runs the load on "Try again"
    }, [clientId, caseId, attempt]),
  );
  useReloadOnChange(() => setAttempt((n) => n + 1));

  const retryLoad = () => {
    setIsLoading(true);
    setAttempt((n) => n + 1);
  };

  const totals = useMemo(() => {
    const sum = (kind: Exclude<Filter, "all">) => transactions.filter((t) => kindOf(t) === kind).reduce((s, t) => s + Number(t.amount), 0);
    const count = (kind: Exclude<Filter, "all">) => transactions.filter((t) => kindOf(t) === kind).length;
    // Totals follow each case's agreed fee: pending = fee − received.
    const fees = computeFeeTotals(scopeCases, transactions);
    return {
      ...fees,
      pendingEntries: sum("pending"),
      counts: { all: transactions.length, received: count("received"), pending: count("pending"), expenses: count("expenses") },
    };
  }, [transactions, scopeCases]);

  const months = useMemo(() => [...new Set(transactions.map((t) => t.transaction_date.slice(0, 7)))].sort().reverse(), [transactions]);

  const groups = useMemo(() => {
    const query = search.trim().toLowerCase();
    const visible = transactions
      .filter((t) => filter === "all" || kindOf(t) === filter)
      .filter((t) => !month || t.transaction_date.startsWith(month))
      .filter(
        (t) =>
          !query ||
          [t.category, t.notes, t.reference_number, t.payment_method, t.cases?.title].some((f) => f?.toLowerCase().includes(query)),
      )
      .sort((a, b) => b.transaction_date.localeCompare(a.transaction_date) || b.created_at.localeCompare(a.created_at));
    const byMonth = new Map<string, ClientTransaction[]>();
    for (const t of visible) {
      const key = t.transaction_date.slice(0, 7);
      if (!byMonth.has(key)) byMonth.set(key, []);
      byMonth.get(key)!.push(t);
    }
    return [...byMonth.entries()];
  }, [transactions, filter, month, search]);

  const monthLabel = (key: string) => parseDay(`${key}-01`).toLocaleDateString(dateLocale(), { month: "short", year: "numeric" });

  // Only before the first load: a failed refresh replaced the ledger with an error page.
  if (!client) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background, padding: spacing.lg }]}>
        <LoadState error={isLoading ? null : (error ?? t("ledger.clientNotFound"))} onRetry={retryLoad} />
      </View>
    );
  }

  const statementInput = () => ({
    clientName: client.full_name,
    clientPhone: client.phone,
    clientEmail: client.email,
    clientAddress: client.address,
    caseTitle: caseDetail?.title,
    caseNumber: caseDetail?.case_number,
    caseType: caseDetail?.case_type,
    court: caseDetail?.court,
    agreedFee: caseDetail?.agreed_fee,
    cases: caseDetail ? undefined : scopeCases.map((c) => ({ title: c.title, caseNumber: c.case_number, agreedFee: c.agreed_fee })),
    advocateName: advocate.name,
    advocatePhone: advocate.phone,
    advocateAddress: advocate.address,
    advocateUpiId: advocate.upiId,
    transactions,
    totals: { totalFees: totals.totalFees, received: totals.received, pending: totals.pending, expenses: totals.expenses },
    range: sharePeriod.range,
    periodLabel: sharePeriod.label,
  });
  const statement = () => buildStatement(statementInput());
  const subject = `Payment statement${caseDetail ? ` — ${caseDetail.title}` : ""}`;

  const choosePeriod = (period: SharePeriod) => {
    setSharePeriod(period);
    setSheet("shareChannel");
  };

  const currentMonthKey = toDateOnly(new Date())!.slice(0, 7);

  // Tapping the share icon asks what to include before which app to send it
  // through: the complete history, the current month, a past month, or a
  // custom range.
  const sharePeriodActions: SheetAction[] = [
    { label: t("ledger.completeHistory"), icon: "infinite-outline", onPress: () => choosePeriod({ label: "Complete transaction history" }) },
    { label: t("ledger.thisMonth", { month: monthLabel(currentMonthKey) }), icon: "today-outline", onPress: () => choosePeriod({ label: monthLabel(currentMonthKey), range: monthRange(currentMonthKey) }) },
    ...(months.length ? [{ label: t("ledger.chooseMonth"), icon: "calendar-outline" as const, onPress: () => setSheet("shareMonth") }] : []),
    { label: t("ledger.customRange"), icon: "options-outline", onPress: () => setCustomRangeOpen(true) },
  ];
  const shareMonthActions: SheetAction[] = months.map((m) => ({
    label: monthLabel(m),
    icon: "calendar-clear-outline",
    onPress: () => choosePeriod({ label: monthLabel(m), range: monthRange(m) }),
  }));
  const shareActions: SheetAction[] = [
    { label: "WhatsApp", icon: "logo-whatsapp", onPress: () => shareStatementViaWhatsApp(statementInput(), client.phone, subject) },
    {
      label: client.email ? t("ledger.emailTo", { email: client.email }) : t("signIn.email"),
      icon: "mail-outline",
      onPress: () => shareViaEmail(statement(), subject, client.email),
    },
    { label: t("ledger.sms"), icon: "chatbox-outline", onPress: () => shareViaSms(statement(), client.phone) },
    {
      label: t("ledger.downloadPdf"),
      icon: "document-outline",
      onPress: () =>
        downloadStatementPdf(statementInput(), subject).catch((err) => alertMessage(t("caseMenu.statementFailed"), friendlyErrorMessage(err))),
    },
    { label: t("ledger.moreOptions"), icon: "share-social-outline", onPress: () => shareViaSystem(statement(), subject) },
  ];
  const monthActions: SheetAction[] = [
    { label: t("ledger.allMonths"), icon: "calendar-outline", onPress: () => setMonth(null) },
    ...months.map((m) => ({ label: monthLabel(m), icon: "calendar-clear-outline" as const, onPress: () => setMonth(m) })),
  ];

  const addTransaction = () =>
    router.push(
      caseDetail
        ? `/(app)/transactions/new?caseId=${caseDetail.id}&clientId=${client.id}`
        : `/(app)/transactions/new?clientId=${client.id}`,
    );

  /** Lets the advocate confirm, once a client says they've paid (e.g. over
   * WhatsApp), that a case's pending fee or expense balance was received —
   * no UPI link can report payment completion back to the app on its own,
   * so this is the one explicit step that turns "client paid" into a real
   * ledger entry and an updated pending figure. Only offered when this
   * view is scoped to a single case (caseDetail set), since a client-wide
   * balance can span several cases with no one case to attach the entry to. */
  const openMarkAsPaid = (kind: "fee" | "expense", pending: number) => {
    if (!caseDetail) return;
    setMarkPaidRequest({ kind, pending, id: Crypto.randomUUID() });
    setMarkAmount(Number.isInteger(pending) ? String(pending) : pending.toFixed(2));
    setMarkAmountError(null);
  };

  /** The amount paid/reimbursed need not be the whole pending balance — the
   * narration reflects that: a smaller amount is recorded as partial, and
   * only an amount that clears the balance is recorded as the total. */
  const confirmMarkAsPaid = async () => {
    if (!markPaidRequest || !caseDetail) return;
    const { kind, pending } = markPaidRequest;
    const amount = parseAmount(markAmount);
    if (!markAmount.trim() || Number.isNaN(amount) || amount <= 0) {
      setMarkAmountError(t("caseForm.validAmount"));
      return;
    }
    if (amount > pending + 0.01) {
      setMarkAmountError(t("ledger.markedPaidError", { amount: formatINR(pending) }));
      return;
    }
    const isFull = amount >= pending - 0.01;
    const category =
      kind === "fee"
        ? isFull
          ? "Total agreed amount paid"
          : "Partial agreed amount paid"
        : isFull
          ? "Total expenses refunded"
          : "Partial expenses refunded";

    setMarkingPaid(kind);
    try {
      await createTransaction({
        id: markPaidRequest.id,
        caseId: caseDetail.id,
        clientId: client.id,
        type: kind === "fee" ? "income" : "expense",
        category,
        amount,
        status: "completed",
        isRefund: kind === "expense",
      });
      // Saved: close first. A failed refresh used to leave the dialog open
      // with an error, and confirming again recorded the payment twice.
      setMarkPaidRequest(null);
      (caseId ? listTransactionsForCase(caseId) : listTransactionsForClient(clientId))
        .then((list) => setTransactions(list as ClientTransaction[]))
        .catch((err) => alertMessage(t("ledger.refreshFailed"), friendlyErrorMessage(err)));
    } catch (err) {
      setMarkAmountError(friendlyErrorMessage(err));
    } finally {
      setMarkingPaid(null);
    }
  };

  const billed = totals.totalFees;
  // Fee-only portion of `billed` — the "Total agreed" legend entry is the
  // pure agreed fee (matching the case Overview tab exactly), not the
  // combined fees+expenses figure the card below shows.
  const agreedFeeOnly = billed - totals.expenses;
  // totals.pending folds in expenses (see feeTotals.ts) — split it back
  // apart here so "Pending" reads as agreed fees still owed, not that plus
  // reimbursable expenses, which is now shown as its own figure instead.
  const pendingDue = totals.pending - totals.expenses;
  const hasAgreedFee = scopeCases.some((c) => c.agreed_fee !== null);
  const isScreen = variant === "screen";
  const onHero = "#FFFFFF";
  const onHeroMuted = "rgba(255,255,255,0.75)";

  const FILTERS: { key: Filter; label: string; color: string }[] = [
    { key: "all", label: t("ledger.all"), color: colors.textPrimary },
    { key: "received", label: t("ledger.received"), color: colors.success },
    { key: "expenses", label: t("ledger.expenses"), color: colors.danger },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView contentContainerStyle={{ paddingBottom: spacing.xxl }} keyboardShouldPersistTaps="handled">
        {/* Header: who and which case this ledger is for. Embedded (client and
            case tabs) already show that above, so the card is only on the
            standalone screen. */}
        {isScreen ? (
          <View
            style={[
              {
                backgroundColor: colors.brandFill,
                paddingHorizontal: spacing.lg,
                paddingBottom: spacing.xl + spacing.lg,
                paddingTop: isScreen ? insets.top + spacing.sm : spacing.lg,
              },
              !isScreen && { margin: spacing.md, marginBottom: 0, borderRadius: radius.lg, paddingBottom: spacing.lg },
            ]}
          >
            <View style={styles.heroTop}>
              {isScreen ? (
                <Pressable
                  onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
                  hitSlop={12}
                  accessibilityLabel={t("ledger.goBack")}
                  style={styles.heroTitleRow}
                >
                  <Ionicons name="chevron-back" size={26} color={onHero} />
                  <Text style={[typography.title, { color: onHero }]}>{t("caseMenu.transactions")}</Text>
                </Pressable>
              ) : (
                <Text style={[typography.label, { color: onHeroMuted, textTransform: "uppercase" }]}>{t("caseMenu.transactions")}</Text>
              )}
              <View style={styles.heroActions}>
                <Pressable onLongPress={holdLabel(t("ledger.addTransaction"))} onPress={addTransaction} hitSlop={10} accessibilityLabel={t("ledger.addTransaction")}>
                  <Ionicons name="add-circle-outline" size={26} color={onHero} />
                </Pressable>
                <Pressable
                  onLongPress={holdLabel(t("ledger.shareStatement"))}
                  ref={heroShareButtonRef}
                  onPress={async () => {
                    if (!(await canUseMoneyTools())) return;
                    measureAnchor(heroShareButtonRef, (anchor) => {
                      setSheetAnchor(anchor);
                      setSheet("sharePeriod");
                    });
                  }}
                  hitSlop={10}
                  accessibilityLabel={t("ledger.shareStatement")}
                >
                  <Ionicons name="share-social-outline" size={24} color={onHero} />
                </Pressable>
              </View>
            </View>

            <View style={{ marginTop: spacing.lg }}>
              <Text style={[typography.caption, { color: onHeroMuted }]}>{t("caseForm.client")}</Text>
              <Text style={[typography.title, { color: onHero }]} numberOfLines={1}>
                {client.full_name}
              </Text>
            </View>
            <View style={[styles.heroMeta, { marginTop: spacing.sm, gap: spacing.md }]}>
              {caseDetail ? (
                <Pressable onPress={() => router.push(`/(app)/cases/${caseDetail.id}`)} style={styles.metaItem}>
                  <Ionicons name="briefcase-outline" size={14} color={onHeroMuted} />
                  <Text style={[typography.caption, { color: onHero }]} numberOfLines={1}>
                    {caseDetail.title}
                    {caseDetail.case_number ? ` · ${caseDetail.case_number}` : ""}
                  </Text>
                </Pressable>
              ) : (
                <View style={styles.metaItem}>
                  <Ionicons name="folder-outline" size={14} color={onHeroMuted} />
                  <Text style={[typography.caption, { color: onHero }]}>{t("ledger.allCases")}</Text>
                </View>
              )}
              {client.phone ? (
                <View style={styles.metaItem}>
                  <Ionicons name="call-outline" size={14} color={onHeroMuted} />
                  <Text style={[typography.caption, { color: onHero }]}>{client.phone}</Text>
                </View>
              ) : null}
            </View>
            {caseDetail?.court || caseDetail?.case_type ? (
              <Text style={[typography.caption, { color: onHeroMuted, marginTop: spacing.xs }]} numberOfLines={1}>
                {[caseDetail.case_type && dataLabel(caseDetail.case_type), caseDetail.court && dataLabel(caseDetail.court)].filter(Boolean).join(" · ")}
              </Text>
            ) : null}
          </View>
        ) : null}

        {/* Donut: received vs pending, balance due in the centre */}
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.surface,
              borderRadius: radius.lg,
              marginHorizontal: spacing.md,
              marginTop: isScreen ? -spacing.xl : spacing.md,
              padding: spacing.lg,
            },
          ]}
        >
          <Text style={[typography.subtitle, { color: colors.textPrimary, marginBottom: spacing.md }]}>{t("ledger.summary")}</Text>
          <View style={styles.donutRow}>
            <DonutChart
              size={164}
              strokeWidth={16}
              trackColor={colors.surfaceAlt}
              segments={[
                { value: totals.received, color: colors.success },
                { value: pendingDue, color: colors.warning },
                { value: totals.expenses, color: colors.danger },
              ]}
            >
              <Text style={[typography.caption, { color: colors.textSecondary }]}>{t("ledger.yetToReceive")}</Text>
              <Text style={[typography.title, { color: pendingDue > 0 ? colors.warning : colors.success, fontSize: 20 }]}>
                {formatINR(pendingDue)}
              </Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>
                {billed > 0 ? t("ledger.percentPaid", { percent: Math.round((totals.received / billed) * 100) }) : t("ledger.noFeesYet")}
              </Text>
              {totals.expenses > 0 ? (
                <Text style={[typography.caption, { color: colors.danger, marginTop: 2 }]}>
                  {t("ledger.expensesAmount", { amount: formatINR(totals.expenses) })}
                </Text>
              ) : null}
            </DonutChart>
            <View style={{ flex: 1, marginLeft: spacing.lg, gap: spacing.md }}>
              <Legend color={colors.brand} label={t("ledger.agreedFees")} value={agreedFeeOnly} />
              <Legend color={colors.success} label={t("ledger.received")} value={totals.received} />
              <Legend
                color={colors.warning}
                label={t("common.pending")}
                value={pendingDue}
                note={t("ledger.pendingNote")}
                action={
                  caseDetail && pendingDue > 0 ? (
                    <Pressable onPress={() => openMarkAsPaid("fee", pendingDue)} disabled={markingPaid !== null} hitSlop={6} style={{ marginTop: 2 }}>
                      <Text style={[typography.label, { color: colors.accent, opacity: markingPaid === "fee" ? 0.5 : 1 }]}>
                        {markingPaid === "fee" ? t("ledger.markingPaid") : t("ledger.markPaid")}
                      </Text>
                    </Pressable>
                  ) : null
                }
              />
            </View>
          </View>
          <View style={[styles.cardFooter, { marginTop: spacing.md, paddingTop: spacing.md, borderTopColor: colors.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>{hasAgreedFee ? t("ledger.agreedFees") : t("ledger.fees")}</Text>
              <Text style={[typography.title, { color: colors.brand, fontSize: 22 }]}>{formatINR(agreedFeeOnly)}</Text>
              {!hasAgreedFee ? (
                <Text style={[typography.caption, { color: colors.textSecondary, fontSize: 11 }]}>
                  {t("ledger.setAgreedFee")}
                </Text>
              ) : null}
            </View>
            {totals.expenses > 0 ? (
              <>
                <View style={{ width: StyleSheet.hairlineWidth, alignSelf: "stretch", backgroundColor: colors.border, marginHorizontal: spacing.md }} />
                <View style={{ flex: 1 }}>
                  <Text style={[typography.caption, { color: colors.textSecondary }]}>{t("ledger.expenses")}</Text>
                  <Text style={[typography.title, { color: colors.danger, fontSize: 22 }]}>{formatINR(totals.expenses)}</Text>
                  {caseDetail ? (
                    <Pressable onPress={() => openMarkAsPaid("expense", totals.expenses)} disabled={markingPaid !== null} hitSlop={6} style={{ marginTop: 2 }}>
                      <Text style={[typography.label, { color: colors.accent, opacity: markingPaid === "expense" ? 0.5 : 1 }]}>
                        {markingPaid === "expense" ? t("ledger.markingReimbursed") : t("ledger.markReimbursed")}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              </>
            ) : null}
          </View>
          {!isScreen ? (
            <View style={[styles.cardActions, { gap: spacing.sm, marginTop: spacing.sm }]}>
              <Pressable
                onLongPress={holdLabel(t("ledger.addTransaction"))}
                onPress={addTransaction}
                accessibilityLabel={t("ledger.addTransaction")}
                style={({ pressed }) => [styles.cardAction, { backgroundColor: colors.brandFill, opacity: pressed ? 0.85 : 1 }]}
              >
                <Ionicons name="add" size={24} color={colors.textInverse} />
              </Pressable>
              <Pressable
                onLongPress={holdLabel(t("ledger.shareStatement"))}
                ref={cardShareButtonRef}
                onPress={async () => {
                  if (!(await canUseMoneyTools())) return;
                  measureAnchor(cardShareButtonRef, (anchor) => {
                    setSheetAnchor(anchor);
                    setSheet("sharePeriod");
                  });
                }}
                accessibilityLabel={t("ledger.shareStatement")}
                style={({ pressed }) => [
                  styles.cardAction,
                  {
                    backgroundColor: colors.surfaceAlt,
                    borderColor: colors.border,
                    borderWidth: StyleSheet.hairlineWidth,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
              >
                <Ionicons name="share-social-outline" size={20} color={colors.brand} />
              </Pressable>
            </View>
          ) : null}
        </View>

        {/* Search + month filter */}
        <View style={[styles.searchRow, { marginHorizontal: spacing.md, marginTop: spacing.lg, gap: spacing.sm }]}>
          <View
            style={[
              styles.search,
              { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: spacing.md },
            ]}
          >
            <Ionicons name="search" size={18} color={colors.textSecondary} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder={t("ledger.search")}
              placeholderTextColor={colors.textSecondary}
              style={[typography.body, { flex: 1, color: colors.textPrimary, paddingVertical: 12, marginLeft: spacing.sm }]}
              clearButtonMode="while-editing"
            />
          </View>
          <Pressable
            onLongPress={holdLabel(t("ledger.filterByMonth"))}
            ref={monthFilterButtonRef}
            onPress={() =>
              measureAnchor(monthFilterButtonRef, (anchor) => {
                setSheetAnchor(anchor);
                setSheet("month");
              })
            }
            accessibilityLabel={t("ledger.filterByMonth")}
            style={[
              styles.calendarButton,
              { backgroundColor: month ? colors.brandFill : colors.surface, borderColor: colors.border, borderRadius: radius.md },
            ]}
          >
            <Ionicons name="calendar-outline" size={22} color={month ? colors.textInverse : colors.brand} />
          </Pressable>
        </View>

        {/* Counts double as filters */}
        <View
          style={[
            styles.counts,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radius.lg,
              marginHorizontal: spacing.md,
              marginTop: spacing.md,
            },
          ]}
        >
          {FILTERS.map((f) => {
            const selected = filter === f.key;
            return (
              <Pressable
                key={f.key}
                onPress={() => setFilter(f.key)}
                style={[
                  styles.countCell,
                  { borderRadius: radius.md, paddingVertical: spacing.sm, backgroundColor: selected ? colors.surfaceAlt : "transparent" },
                ]}
                accessibilityState={{ selected }}
              >
                <Text style={[typography.caption, { color: colors.textSecondary, textTransform: "uppercase", fontSize: 11 }]}>
                  {f.label}
                </Text>
                <Text style={[typography.subtitle, { color: f.color }]}>{totals.counts[f.key]}</Text>
              </Pressable>
            );
          })}
        </View>

        {/* Month-grouped list */}
        {month ? (
          <PressableText
            style={[typography.caption, { color: colors.brand, marginHorizontal: spacing.md, marginTop: spacing.md }]}
            onPress={() => setMonth(null)}
          >
            {t("ledger.showingOnly", { month: monthLabel(month) })}
          </PressableText>
        ) : null}

        {groups.length === 0 ? (
          <Text style={[typography.body, { color: colors.textSecondary, textAlign: "center", marginTop: spacing.xl }]}>
            {transactions.length === 0 ? t("ledger.emptyAll") : t("ledger.emptyMatch")}
          </Text>
        ) : (
          groups.map(([key, items]) => (
            <View key={key} style={{ marginTop: spacing.lg }}>
              <View
                style={[
                  styles.monthHeader,
                  { backgroundColor: colors.surfaceAlt, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
                ]}
              >
                <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>{monthLabel(key)}</Text>
                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                  {t("ledger.txnCount", { count: items.length })}
                </Text>
              </View>
              {items.map((t) => (
                <TransactionRow key={t.id} item={t} showCase={!caseId} />
              ))}
            </View>
          ))
        )}
      </ScrollView>

      <ContextMenu
        visible={sheet !== null}
        anchor={sheetAnchor}
        title={
          sheet === "sharePeriod"
            ? t("ledger.sharePeriodTitle")
            : sheet === "shareMonth"
              ? t("ledger.shareMonthTitle")
              : sheet === "shareChannel"
                ? t("ledger.sendTo", { period: sharePeriod.label, client: client.full_name })
                : t("ledger.filterByMonth")
        }
        actions={
          sheet === "sharePeriod"
            ? sharePeriodActions
            : sheet === "shareMonth"
              ? shareMonthActions
              : sheet === "shareChannel"
                ? shareActions
                : monthActions
        }
        onClose={() => setSheet(null)}
      />

      <CustomRangeSheet
        visible={customRangeOpen}
        from={customFrom}
        to={customTo}
        onChangeFrom={setCustomFrom}
        onChangeTo={setCustomTo}
        onCancel={() => setCustomRangeOpen(false)}
        onConfirm={() => {
          if (!customFrom || !customTo) return;
          // Dates picked the wrong way round: swap them (the label used to show the reversed range).
          const [start, end] = customTo < customFrom ? [customTo, customFrom] : [customFrom, customTo];
          const day = (d: Date) => d.toLocaleDateString(dateLocale(), { day: "numeric", month: "short", year: "numeric" });
          setCustomRangeOpen(false);
          choosePeriod({ label: `${day(start)} – ${day(end)}`, range: { from: toDateOnly(start)!, to: toDateOnly(end)! } });
        }}
      />

      <MarkAsPaidSheet
        request={markPaidRequest}
        amount={markAmount}
        error={markAmountError}
        isSaving={markingPaid !== null}
        onChangeAmount={(t) => {
          setMarkAmount(t);
          setMarkAmountError(null);
        }}
        onCancel={() => setMarkPaidRequest(null)}
        onConfirm={confirmMarkAsPaid}
      />
    </View>
  );
}

/** From/to date pair for a custom statement period, shown as a bottom sheet
 * over whichever ActionSheet triggered it. */
function CustomRangeSheet({
  visible,
  from,
  to,
  onChangeFrom,
  onChangeTo,
  onCancel,
  onConfirm,
}: {
  visible: boolean;
  from: Date | null;
  to: Date | null;
  onChangeFrom: (d: Date | null) => void;
  onChangeTo: (d: Date | null) => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { colors, spacing, radius, typography } = useTheme();
  const { t } = useTranslation();
  return (
    <AppModal visible={visible} transparent animationType="slide" onRequestClose={onCancel}>
      <Pressable style={styles.backdrop} onPress={onCancel}>
        <Pressable
          style={[styles.sheet, { backgroundColor: colors.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: spacing.lg }]}
        >
          <Text style={[typography.subtitle, { color: colors.textPrimary, marginBottom: spacing.md }]}>{t("ledger.customRangeTitle")}</Text>
          <DateField label={t("ledger.from")} value={from} onChange={onChangeFrom} maximumDate={to ?? new Date()} />
          <DateField label={t("ledger.to")} value={to} onChange={onChangeTo} minimumDate={from ?? undefined} maximumDate={new Date()} />
          <Button label={t("ledger.shareRange")} onPress={onConfirm} disabled={!from || !to} pill />
        </Pressable>
      </Pressable>
    </AppModal>
  );
}

/** Amount entry for "Mark as paid"/"Mark as reimbursed" — defaults to the
 * full pending balance, but editable, so a partial payment can be recorded
 * with its own narration (see confirmMarkAsPaid). */
function MarkAsPaidSheet({
  request,
  amount,
  error,
  isSaving,
  onChangeAmount,
  onCancel,
  onConfirm,
}: {
  request: { kind: "fee" | "expense"; pending: number } | null;
  amount: string;
  error: string | null;
  isSaving: boolean;
  onChangeAmount: (text: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { colors, spacing, radius, typography } = useTheme();
  const { t } = useTranslation();
  const isFee = request?.kind === "fee";
  return (
    <AppModal visible={!!request} transparent animationType="slide" onRequestClose={onCancel}>
      {/* Lifts the sheet above the keyboard: with Android's edge-to-edge the
          modal window doesn't resize, and the number pad covered the amount. */}
      <KeyboardAvoidingView behavior="padding" style={styles.flexFill}>
      <Pressable style={styles.backdrop} onPress={onCancel}>
        <Pressable
          style={[styles.sheet, { backgroundColor: colors.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: spacing.lg }]}
        >
          <Text style={[typography.subtitle, { color: colors.textPrimary, marginBottom: spacing.sm }]}>
            {isFee ? t("ledger.markFeesTitle") : t("ledger.markExpensesTitle")}
          </Text>
          <Text style={[typography.caption, { color: colors.textSecondary, marginBottom: spacing.md }]}>
            {t(isFee ? "ledger.markFeesNote" : "ledger.markExpensesNote", { amount: request ? formatINR(request.pending) : "" })}
          </Text>
          <TextField
            label={isFee ? t("ledger.amountReceived") : t("ledger.amountReimbursed")}
            value={amount}
            onChangeText={onChangeAmount}
            keyboardType="decimal-pad"
            error={error ?? undefined}
          />
          <Button label={isSaving ? t("ledger.saving") : t("ledger.markPaid")} onPress={onConfirm} disabled={isSaving} pill />
        </Pressable>
      </Pressable>
      </KeyboardAvoidingView>
    </AppModal>
  );
}

function Legend({
  color,
  label,
  value,
  note,
  action,
}: {
  color: string;
  label: string;
  value: number;
  note?: string;
  action?: ReactNode;
}) {
  const { colors, typography } = useTheme();
  return (
    <View style={styles.legend}>
      <View style={[styles.legendDot, { backgroundColor: color }]} />
      <View style={{ flex: 1 }}>
        <Text style={[typography.caption, { color: colors.textSecondary }]}>{label}</Text>
        {note ? <Text style={[typography.caption, { color: colors.textSecondary }]}>{note}</Text> : null}
        <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>{formatINR(value)}</Text>
        {action}
      </View>
    </View>
  );
}

async function openReceipt(path: string) {
  try {
    await Linking.openURL(await getReceiptUrl(path));
  } catch (err) {
    alertMessage(tr("ledger.receiptFailed"), friendlyErrorMessage(err));
  }
}

function TransactionRow({ item, showCase }: { item: ClientTransaction; showCase: boolean }) {
  const { colors, spacing, typography } = useTheme();
  const { t } = useTranslation();
  const kind = kindOf(item);
  const isRefund = kind === "expenses" && item.is_refund;
  const tone = kind === "received" || isRefund ? colors.success : kind === "pending" ? colors.warning : colors.danger;
  const icon = kind === "received" || isRefund ? "arrow-down" : kind === "pending" ? "time-outline" : "arrow-up";
  const sign = kind === "received" || isRefund ? "+" : kind === "expenses" ? "−" : "";
  const status = kind === "received" ? t("ledger.received") : kind === "pending" ? t("ledger.pendingTapEdit") : isRefund ? t("ledger.refund") : t("ledger.expense");

  // Pending fees open the edit page; everything else opens read-only details.
  const onPress = () =>
    router.push(kind === "pending" ? `/(app)/transactions/receive?id=${item.id}` : `/(app)/transactions/${item.id}`);

  const date = parseDay(item.transaction_date).toLocaleDateString(dateLocale(), { day: "numeric", month: "short", year: "numeric" });

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        {
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.md,
          borderBottomColor: colors.border,
          backgroundColor: pressed ? colors.surfaceAlt : colors.surface,
        },
      ]}
    >
      <View style={[styles.rowIcon, { backgroundColor: `${tone}1F` }]}>
        <Ionicons name={icon} size={18} color={tone} />
      </View>
      <View style={{ flex: 1, marginHorizontal: spacing.md }}>
        <Text style={[typography.bodyStrong, { color: colors.textPrimary }]} numberOfLines={1}>
          {dataLabel(item.category)}
          {showCase && item.cases?.title ? ` · ${item.cases.title}` : ""}
        </Text>
        <Text style={[typography.caption, { color: colors.textSecondary }]} numberOfLines={1}>
          {date}
          {item.payment_method ? ` · ${dataLabel(item.payment_method)}` : ""}
          {item.reference_number ? ` · ${item.reference_number}` : ""}
        </Text>
      </View>
      <View style={{ alignItems: "flex-end" }}>
        <Text style={[typography.bodyStrong, { color: tone }]}>
          {sign}
          {formatINR(Number(item.amount))}
        </Text>
        <Text style={[typography.caption, { color: tone, fontSize: 11 }]}>{status}</Text>
        {item.receipt_path ? (
          <Pressable
            onLongPress={holdLabel(t("ledger.viewReceipt"))}
            onPress={() => openReceipt(item.receipt_path!)}
            hitSlop={8}
            accessibilityLabel={t("ledger.viewReceipt")}
            style={{ marginTop: 2 }}
          >
            <Ionicons name="receipt-outline" size={16} color={colors.brand} />
          </Pressable>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flexFill: { flex: 1 },
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(15, 23, 42, 0.4)" },
  sheet: {},
  cardActions: { flexDirection: "row", justifyContent: "flex-end" },
  cardFooter: { flexDirection: "row", alignItems: "center", borderTopWidth: StyleSheet.hairlineWidth },
  cardAction: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  heroTitleRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  heroActions: { flexDirection: "row", alignItems: "center", gap: 18 },
  heroMeta: { flexDirection: "row", flexWrap: "wrap" },
  metaItem: { flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 1 },
  card: {
    shadowColor: "#0F172A",
    shadowOpacity: 0.08,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  donutRow: { flexDirection: "row", alignItems: "center" },
  legend: { flexDirection: "row", alignItems: "center", gap: 8 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  searchRow: { flexDirection: "row", alignItems: "center" },
  search: { flex: 1, flexDirection: "row", alignItems: "center", borderWidth: 1 },
  calendarButton: { width: 48, height: 48, alignItems: "center", justifyContent: "center", borderWidth: 1 },
  counts: { flexDirection: "row", borderWidth: 1, padding: 4 },
  countCell: { flex: 1, alignItems: "center" },
  monthHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  row: { flexDirection: "row", alignItems: "center", borderBottomWidth: StyleSheet.hairlineWidth },
  rowIcon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
});
