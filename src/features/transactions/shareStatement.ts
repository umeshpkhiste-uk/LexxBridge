import * as Clipboard from "expo-clipboard";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Linking, Platform, Share } from "react-native";
import { getCase } from "@/features/cases/api";
import { getClient } from "@/features/clients/api";
import { getMyProfile } from "@/features/profile/api";
import { alertMessage } from "@/shared/lib/alert";
import { errorCodeSuffix, friendlyErrorMessage } from "@/shared/lib/errors";
import { formatINR } from "@/shared/lib/format";
import { printHtmlOnWeb } from "@/shared/lib/printHtml";
import { listTransactionsForCase, type Transaction } from "./api";
import { computeFeeTotals } from "./feeTotals";

export type StatementRange = { from: string; to: string };

type StatementInput = {
  clientName: string;
  clientPhone?: string | null;
  clientEmail?: string | null;
  clientAddress?: string | null;
  caseTitle?: string | null;
  caseNumber?: string | null;
  caseType?: string | null;
  court?: string | null;
  /** The agreed fee for this specific case, when scoped to one. */
  agreedFee?: number | null;
  /** When not scoped to one case, every case this client has with its own
   * agreed fee — so the decided amount per case is still visible. */
  cases?: { title: string; caseNumber: string | null; agreedFee: number | null }[];
  advocateName?: string | null;
  /** Shown under the advocate's name in the sign-off — never the bar
   * registration number, which stays out of a client-facing document. */
  advocatePhone?: string | null;
  advocateAddress?: string | null;
  /** When set and a balance is due, a "Pay now" UPI link is included. */
  advocateUpiId?: string | null;
  transactions: (Transaction & { cases?: { title: string } | null })[];
  /** Fee position from the agreed fees; defaults to summing the entries.
   * Always the running, all-time position — a period statement still shows
   * the real outstanding balance, not a balance scoped to that period.
   * `expenses` folds into both `totalFees` and `pending` (see feeTotals.ts)
   * — expenses are treated as reimbursable, so "Balance due" / "Client
   * owes" includes them, not just the agreed fee balance. */
  totals?: { totalFees: number; received: number; pending: number; expenses?: number };
  /** Restricts the listed entries (and the "received in period" figure) to
   * this inclusive date range (YYYY-MM-DD). Omit for the complete history. */
  range?: StatementRange | null;
  /** Shown on the statement, e.g. "September 2026" or "1 Jan – 31 Mar 2026".
   * Defaults to "Complete transaction history" when `range` is omitted. */
  periodLabel?: string;
};

/** Most recent fee entry's date — "the decided amount as of last
 * transaction" is this running position evaluated as of that date. */
function lastTransactionDate(fees: { transaction_date: string }[]): string | null {
  return fees.reduce<string | null>((latest, t) => (!latest || t.transaction_date > latest ? t.transaction_date : latest), null);
}

/** A tappable UPI "pay now" link, so the client's UPI app opens ready to
 * pay. `amount` is optional — when omitted, the client's UPI app leaves
 * the amount blank for them to fill in rather than pre-filling it. Returns
 * null when there's no UPI ID on file. */
export function buildUpiPayLink(opts: { upiId: string; payeeName: string; amount?: number; note: string }): string | null {
  if (!opts.upiId) return null;
  const params = [
    ["pa", opts.upiId],
    ["pn", opts.payeeName],
    ...(opts.amount != null && opts.amount > 0 ? [["am", opts.amount.toFixed(2)]] : []),
    ["cu", "INR"],
    ["tn", opts.note],
  ];
  return `upi://pay?${params.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&")}`;
}

/** The UPI ID in plain text, next to every pay-now link. Some UPI apps
 * (notably Google Pay) decline a tapped pay link to a personal UPI ID "for
 * security reasons" and ask the payer to use the UPI ID, number or QR
 * instead — this line gives the client that route without a phone call.
 * A business/merchant UPI ID avoids the decline altogether. */
export function upiIdFallbackLine(upiId: string): string {
  return `Or pay to UPI ID: ${upiId}`;
}

/** "YYYY-MM-DD" for today, matching the app's date-only convention. */
function todayDateOnly(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Shape the statement's merged entries list actually needs — real
 * transactions satisfy this structurally, and it's also what the synthetic
 * "outstanding balance" row below is built as, since that one has no real
 * transaction id/case_id/etc. behind it. */
type LedgerEntry = {
  transaction_date: string;
  category: string;
  type: "income" | "expense";
  status: "completed" | "pending";
  amount: number;
  cases?: { title: string } | null;
  /** A refund of a past expense (money that came back) — nets against the
   * expense total rather than adding to it. */
  is_refund?: boolean;
};

/**
 * Most cases here track fees via an agreed amount minus what's been
 * received (see feeTotals.ts), not by logging an explicit "pending"
 * transaction for the rest — so a statement that only lists real
 * transactions can under-represent (often show zero for) the pending
 * balance even though the client genuinely still owes it. This fills that
 * gap with one synthetic row for whatever part of `overallPending` isn't
 * already accounted for by actual pending-status entries.
 */
/** The agreed-fee part of "Balance due" not shown as its own line. Expenses
 * are part of the balance but are already listed one by one, so they are
 * subtracted too — otherwise each expense was counted twice on the statement. */
function unitemizedPendingBalance(fees: { status: "completed" | "pending"; amount: number }[], overallPending: number, expenses: number): number {
  const itemizedPending = fees.filter((t) => t.status === "pending").reduce((s, t) => s + Number(t.amount), 0);
  return Math.max(0, overallPending - itemizedPending - expenses);
}

function formatDay(dateStr: string) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

/** "04 Jun" — the ledger table's per-row date cell. */
function formatShortDay(dateStr: string) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
}

/** "August 2025" — a month group's header, from its "YYYY-MM" key. */
function formatMonth(monthKey: string) {
  const [y, m] = monthKey.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
}

/**
 * Plain-text statement for the client: fee entries plus expenses, which are
 * treated as reimbursable and included in "Balance due" (see feeTotals.ts).
 */
export function buildStatement({
  clientName,
  clientPhone,
  clientEmail,
  caseTitle,
  caseNumber,
  caseType,
  court,
  agreedFee,
  cases,
  advocateName,
  advocatePhone,
  advocateAddress,
  advocateUpiId,
  transactions,
  totals,
  range,
  periodLabel,
}: StatementInput): string {
  const fees = transactions.filter((t) => t.type === "income");
  const periodFees = range ? fees.filter((t) => t.transaction_date >= range.from && t.transaction_date <= range.to) : fees;
  const expensesList = transactions.filter((t) => t.type === "expense");
  const periodExpenses = range ? expensesList.filter((t) => t.transaction_date >= range.from && t.transaction_date <= range.to) : expensesList;

  const overallExpenses = totals?.expenses ?? expensesList.reduce((s, t) => s + (t.is_refund ? -Number(t.amount) : Number(t.amount)), 0);
  const overallReceived = totals?.received ?? fees.filter((t) => t.status === "completed").reduce((s, t) => s + Number(t.amount), 0);
  const overallPending =
    totals?.pending ?? fees.filter((t) => t.status === "pending").reduce((s, t) => s + Number(t.amount), 0) + overallExpenses;
  const overallTotal = totals?.totalFees ?? overallReceived + overallPending;
  const periodReceived = periodFees.filter((t) => t.status === "completed").reduce((s, t) => s + Number(t.amount), 0);
  const asOf = lastTransactionDate(fees);
  const unitemizedPending = unitemizedPendingBalance(fees, overallPending, overallExpenses);
  const upiLink =
    advocateUpiId && overallPending > 0
      ? buildUpiPayLink({
          upiId: advocateUpiId,
          payeeName: advocateName ?? clientName,
          amount: overallPending,
          note: `Payment for ${caseTitle ?? clientName}`,
        })
      : null;

  const lines = [
    `Payment statement — ${clientName}`,
    clientPhone ? `Phone: ${clientPhone}` : null,
    clientEmail ? `Email: ${clientEmail}` : null,
    caseTitle ? `Case: ${caseTitle}${caseNumber ? ` (${caseNumber})` : ""}` : null,
    caseTitle && caseType ? `Type: ${caseType}` : null,
    caseTitle && court ? `Court: ${court}` : null,
    caseTitle && agreedFee != null ? `Agreed fee: ${formatINR(agreedFee)}` : null,
    caseTitle && agreedFee != null && overallExpenses > 0 ? `Total (agreed fee + expenses): ${formatINR(agreedFee + overallExpenses)}` : null,
    !caseTitle && cases?.length ? "Cases:" : null,
    ...(!caseTitle && cases?.length
      ? cases.map((c) => `  • ${c.title}${c.caseNumber ? ` (${c.caseNumber})` : ""} — agreed fee: ${c.agreedFee != null ? formatINR(c.agreedFee) : "not set"}`)
      : []),
    `Period: ${periodLabel ?? "Complete transaction history"}`,
    `Date: ${new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}`,
    "",
    `Total (fees${overallExpenses > 0 ? " + expenses" : ""}): ${formatINR(overallTotal)}`,
    ...(overallExpenses > 0
      ? [`  Agreed fees: ${formatINR(overallTotal - overallExpenses)}`, `  Expenses: ${formatINR(overallExpenses)}`]
      : []),
    `Received so far: ${formatINR(overallReceived)}`,
    `Balance due: ${formatINR(overallPending)}`,
    upiLink ? `Pay now via UPI: ${upiLink}` : null,
    upiLink && advocateUpiId ? upiIdFallbackLine(advocateUpiId) : null,
    asOf ? `As of last transaction (${formatDay(asOf)})` : null,
    ...(range ? ["", `Received in this period: ${formatINR(periodReceived)}`] : []),
    "",
    "Details:",
    ...(periodFees.length === 0 && periodExpenses.length === 0 && unitemizedPending === 0
      ? [range ? "No entries in this period." : "No entries yet."]
      : [...periodFees, ...periodExpenses]
          .sort((a, b) => a.transaction_date.localeCompare(b.transaction_date))
          .map((t) => {
            const statusLabel = t.type === "expense" ? (t.is_refund ? "(refund)" : "(expense)") : t.status === "pending" ? "(due)" : "(received)";
            return `• ${formatDay(t.transaction_date)} — ${t.category}${!caseTitle && t.cases?.title ? ` (${t.cases.title})` : ""}: ${formatINR(Number(t.amount))} ${statusLabel}`;
          })),
    // The part of "Balance due" above that isn't covered by an explicit
    // pending entry — this app tracks most fees as agreed-amount-minus-
    // received, so this is usually the whole balance, not itemized above.
    ...(unitemizedPending > 0
      ? [`• As of today — Outstanding balance (per agreed fee): ${formatINR(unitemizedPending)} (due)`]
      : []),
    "",
    advocateName ? `Regards,` : null,
    advocateName ? advocateName : null,
    advocateName && advocatePhone ? `Phone: ${advocatePhone}` : null,
    advocateName && advocateAddress ? `Address: ${advocateAddress}` : null,
    "",
    "This is an electronically generated statement — no signature required.",
  ];
  return lines.filter((l) => l !== null).join("\n");
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Same statement, laid out as a printable HTML document for the PDF. */
export function buildStatementHtml({
  clientName,
  clientPhone,
  clientEmail,
  clientAddress,
  caseTitle,
  caseNumber,
  caseType,
  court,
  agreedFee,
  cases,
  advocateName,
  advocatePhone,
  advocateAddress,
  advocateUpiId,
  transactions,
  totals,
  range,
  periodLabel,
}: StatementInput): string {
  const fees = transactions.filter((t) => t.type === "income");
  const sortedFees = [...fees].sort((a, b) => a.transaction_date.localeCompare(b.transaction_date));
  const periodFees = range ? sortedFees.filter((t) => t.transaction_date >= range.from && t.transaction_date <= range.to) : sortedFees;
  const expensesList = transactions.filter((t) => t.type === "expense");
  const sortedExpenses = [...expensesList].sort((a, b) => a.transaction_date.localeCompare(b.transaction_date));
  const periodExpenses = range ? sortedExpenses.filter((t) => t.transaction_date >= range.from && t.transaction_date <= range.to) : sortedExpenses;

  const overallExpenses = totals?.expenses ?? expensesList.reduce((s, t) => s + (t.is_refund ? -Number(t.amount) : Number(t.amount)), 0);
  const overallReceived = totals?.received ?? fees.filter((t) => t.status === "completed").reduce((s, t) => s + Number(t.amount), 0);
  const overallPending =
    totals?.pending ?? fees.filter((t) => t.status === "pending").reduce((s, t) => s + Number(t.amount), 0) + overallExpenses;
  const overallTotal = totals?.totalFees ?? overallReceived + overallPending;
  const asOf = lastTransactionDate(fees);
  const unitemizedPending = unitemizedPendingBalance(fees, overallPending, overallExpenses);
  const upiLink =
    advocateUpiId && overallPending > 0
      ? buildUpiPayLink({
          upiId: advocateUpiId,
          payeeName: advocateName ?? clientName,
          amount: overallPending,
          note: `Payment for ${caseTitle ?? clientName}`,
        })
      : null;

  // Ledger-style running balance: starts at the total owed (fees + any
  // unreimbursed expenses, nothing paid down yet) and is reduced by each
  // fee payment actually received. A period statement's opening balance
  // already accounts for payments made before that period, so the closing
  // balance still lines up with the real, current balance due.
  const priorReceived = range
    ? sortedFees.filter((t) => t.status === "completed" && t.transaction_date < range.from).reduce((s, t) => s + Number(t.amount), 0)
    : 0;
  const openingBalance = overallTotal - priorReceived;
  const periodReceived = periodFees.filter((t) => t.status === "completed").reduce((s, t) => s + Number(t.amount), 0);
  // Includes unitemizedPending — most cases here track fees as agreed
  // amount minus received, with no explicit pending transaction logged for
  // the rest, so limiting this to itemized entries alone would understate
  // (often show ₹0 for) a real, substantial balance the client still owes.
  const periodPending = periodFees.filter((t) => t.status === "pending").reduce((s, t) => s + Number(t.amount), 0) + unitemizedPending;
  const closingBalance = openingBalance - periodReceived;

  // Expenses are merged into the same chronological ledger as fee entries
  // (not a separate table) so they're not easy to miss — they just don't
  // move the running balance themselves, since it already started out
  // including every logged expense (see openingBalance above). The
  // synthetic "outstanding balance" row (see unitemizedPendingBalance)
  // makes the usually-implicit pending position visible too, dated today
  // since it isn't tied to any one transaction.
  let runningBalance = openingBalance;
  const combinedEntries: LedgerEntry[] = [...periodFees, ...periodExpenses].sort((a, b) =>
    a.transaction_date.localeCompare(b.transaction_date),
  );
  if (unitemizedPending > 0) {
    combinedEntries.push({
      transaction_date: todayDateOnly(),
      category: "Outstanding balance (per agreed fee)",
      type: "income",
      status: "pending",
      amount: unitemizedPending,
      cases: null,
    });
  }
  const ledgerRows = combinedEntries.map((t) => {
    if (t.type === "income" && t.status === "completed") runningBalance -= Number(t.amount);
    return { t, balance: runningBalance };
  });

  const monthGroups = new Map<string, { rows: typeof ledgerRows; received: number; pending: number; expenses: number }>();
  for (const row of ledgerRows) {
    const key = row.t.transaction_date.slice(0, 7);
    if (!monthGroups.has(key)) monthGroups.set(key, { rows: [], received: 0, pending: 0, expenses: 0 });
    const group = monthGroups.get(key)!;
    group.rows.push(row);
    if (row.t.type === "expense") {
      // A refund is money coming back — shown (and totalled) as a credit
      // alongside receipts, not as a further expense.
      if (row.t.is_refund) group.received += Number(row.t.amount);
      else group.expenses += Number(row.t.amount);
    } else if (row.t.status === "completed") group.received += Number(row.t.amount);
    else group.pending += Number(row.t.amount);
  }

  const summaryCards: [string, string, string | null][] = [
    ["Opening Balance", formatINR(openingBalance), range ? `on ${formatDay(range.from)}` : null],
    ["Total Received(+)", formatINR(periodReceived), null],
    ["Total Pending(-)", formatINR(periodPending), null],
    ["Balance Due", formatINR(closingBalance), closingBalance > 0 ? "Client owes" : "Fully paid"],
  ];

  const clientDetailRows = [
    clientPhone ? ["Phone", clientPhone] : null,
    clientEmail ? ["Email", clientEmail] : null,
    clientAddress ? ["Address", clientAddress] : null,
  ].filter((r): r is [string, string] => r !== null);

  const caseDetailRows = caseTitle
    ? [
        caseNumber ? ["Case number", caseNumber] : null,
        caseType ? ["Type", caseType] : null,
        court ? ["Court", court] : null,
        agreedFee != null ? ["Agreed fee", formatINR(agreedFee)] : null,
        agreedFee != null && overallExpenses > 0 ? ["Total (agreed fee + expenses)", formatINR(agreedFee + overallExpenses)] : null,
      ].filter((r): r is [string, string] => r !== null)
    : [];

  const detailBox = (title: string, rows: [string, string][]) =>
    rows.length
      ? `<div class="box"><div class="box-title">${escapeHtml(title)}</div><table class="box-rows">${rows
          .map(([label, value]) => `<tr><td class="box-label">${escapeHtml(label)}</td><td>${escapeHtml(value)}</td></tr>`)
          .join("")}</table></div>`
      : "";

  const casesTable =
    !caseTitle && cases?.length
      ? `<div class="box"><div class="box-title">Cases &amp; agreed fees</div><table class="cases">
          <thead><tr><th>Case</th><th class="amount">Agreed fee</th></tr></thead>
          <tbody>${cases
            .map(
              (c) =>
                `<tr><td>${escapeHtml(c.title)}${c.caseNumber ? ` <span class="muted">(${escapeHtml(c.caseNumber)})</span>` : ""}</td><td class="amount">${escapeHtml(c.agreedFee != null ? formatINR(c.agreedFee) : "Not set")}</td></tr>`
            )
            .join("")}</tbody>
        </table></div>`
      : "";

  const ledgerTable =
    ledgerRows.length === 0
      ? `<p class="empty">${range ? "No entries in this period." : "No entries yet."}</p>`
      : `<table class="ledger">
          <thead><tr><th>Date</th><th>Details</th><th class="amount">Pending(-)</th><th class="amount">Received(+)</th><th class="amount">Expense</th><th class="amount">Balance</th></tr></thead>
          ${[...monthGroups.entries()]
            .map(
              ([key, group]) => `
            <tbody>
              <tr class="month-header"><td colspan="6">${escapeHtml(formatMonth(key))}</td></tr>
              ${group.rows
                .map(
                  ({ t, balance }) => `<tr>
                    <td>${escapeHtml(formatShortDay(t.transaction_date))}</td>
                    <td>${escapeHtml(t.category)}${t.type === "expense" && t.is_refund ? ` <span class="muted">(refund)</span>` : ""}${!caseTitle && t.cases?.title ? ` <span class="muted">(${escapeHtml(t.cases.title)})</span>` : ""}</td>
                    <td class="amount pending">${t.type === "income" && t.status === "pending" ? escapeHtml(formatINR(Number(t.amount))) : ""}</td>
                    <td class="amount received">${(t.type === "income" && t.status === "completed") || (t.type === "expense" && t.is_refund) ? escapeHtml(formatINR(Number(t.amount))) : ""}</td>
                    <td class="amount expense">${t.type === "expense" && !t.is_refund ? escapeHtml(formatINR(Number(t.amount))) : ""}</td>
                    <td class="amount">${escapeHtml(formatINR(balance))}</td>
                  </tr>`
                )
                .join("")}
              <tr class="month-total">
                <td colspan="2">${escapeHtml(formatMonth(key))} Total</td>
                <td class="amount">${escapeHtml(formatINR(group.pending))}</td>
                <td class="amount">${escapeHtml(formatINR(group.received))}</td>
                <td class="amount">${escapeHtml(formatINR(group.expenses))}</td>
                <td></td>
              </tr>
            </tbody>`
            )
            .join("")}
        </table>`;

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  body { font-family: -apple-system, Helvetica, Arial, sans-serif; color: #0F172A; padding: 32px; }
  h1 { font-size: 20px; margin: 0 0 2px; text-align: center; }
  .doc-type { color: #64748B; font-size: 13px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; margin: 0 0 10px; text-align: center; }
  .subtitle { color: #475569; font-size: 13px; margin: 0 0 4px; text-align: center; }
  .period { color: #64748B; font-size: 12px; margin: 0 0 24px; text-align: center; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  .muted { color: #94A3B8; font-size: 12px; }
  .empty { color: #64748B; padding: 24px 0; text-align: center; }
  .disclaimer { color: #94A3B8; font-size: 11px; margin-top: 12px; font-style: italic; }
  .signoff { margin-top: 32px; font-size: 13px; }
  .as-of { color: #64748B; font-size: 12px; margin: -18px 0 24px; text-align: center; }
  .cards-table { width: 100%; border-collapse: separate; border-spacing: 12px 0; margin: 0 0 24px; }
  .cards-table td { width: 25%; vertical-align: top; padding: 0; border: 1px solid #E2E8F0; border-radius: 8px; }
  .card { padding: 12px 14px; }
  .card-label { display: block; font-size: 11px; color: #64748B; }
  .card-value { display: block; font-size: 17px; font-weight: 700; margin-top: 4px; }
  .card-value.credit { color: #15803D; }
  .card-value.debit { color: #B3261E; }
  .card-note { display: block; font-size: 11px; color: #94A3B8; margin-top: 2px; }
  .entries-count { font-size: 12px; color: #475569; margin: 0 0 8px; }
  table.ledger th { text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: #64748B; padding: 8px 4px; border-bottom: 1px solid #CBD5E1; }
  table.ledger th.amount { text-align: right; }
  table.ledger td { padding: 9px 4px; border-bottom: 1px solid #F1F5F9; }
  table.ledger td.amount { text-align: right; font-variant-numeric: tabular-nums; }
  table.ledger td.pending { color: #B3261E; }
  table.ledger td.received { color: #15803D; }
  table.ledger td.expense { color: #B45309; }
  tr.month-header td { background: #F8FAFC; font-weight: 600; font-size: 12px; padding: 8px 4px; border-bottom: 1px solid #E2E8F0; }
  tr.month-total td { font-weight: 600; background: #FAFAFA; border-bottom: 2px solid #E2E8F0; }
  .boxes-table { width: 100%; border-collapse: separate; border-spacing: 16px 0; margin: 0 0 24px; }
  .boxes-table td { width: 50%; vertical-align: top; padding: 0; border: none; }
  .box { background: #F8FAFC; border-radius: 8px; padding: 14px 16px; }
  .box-title { font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: #64748B; margin-bottom: 8px; }
  table.box-rows { width: 100%; border-collapse: collapse; }
  table.box-rows td { padding: 3px 0; font-size: 13px; border: none; }
  td.box-label { color: #64748B; width: 42%; }
  table.cases { margin-top: 6px; }
  table.cases td { padding: 6px 4px; border-bottom: 1px solid #F1F5F9; }
  table.cases th { text-align: left; font-size: 11px; text-transform: uppercase; color: #64748B; padding: 6px 4px; }
  table.cases td.amount { text-align: right; }
</style>
</head>
<body>
  <h1>${escapeHtml(clientName)}</h1>
  <p class="doc-type">Statement</p>
  <p class="subtitle">${[clientPhone ? `Phone: ${clientPhone}` : null, caseTitle ? `Case: ${caseTitle}${caseNumber ? ` (${caseNumber})` : ""}` : null]
    .filter((s): s is string => s !== null)
    .map(escapeHtml)
    .join(" · ")}</p>
  <p class="period">
    (${escapeHtml(periodLabel ?? "Complete transaction history")}) ·
    ${new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
  </p>
  ${
    overallExpenses > 0
      ? `<p class="as-of">Total (fees + expenses): ${escapeHtml(formatINR(overallTotal))} — Agreed fees ${escapeHtml(formatINR(overallTotal - overallExpenses))}, Expenses ${escapeHtml(formatINR(overallExpenses))}</p>`
      : ""
  }

  <table class="boxes-table"><tr>
    <td>${detailBox("Client details", [["Name", clientName], ...clientDetailRows])}</td>
    <td>${detailBox("Case details", caseDetailRows)}</td>
  </tr></table>
  ${casesTable}

  <table class="cards-table"><tr>
    ${summaryCards
      .map(
        ([label, value, note], i) => `<td><div class="card">
          <span class="card-label">${escapeHtml(label)}</span>
          <span class="card-value ${i === 1 ? "credit" : i === 2 ? "debit" : ""}">${escapeHtml(value)}</span>
          ${note ? `<span class="card-note">${escapeHtml(note)}</span>` : ""}
        </div></td>`
      )
      .join("")}
  </tr></table>
  ${asOf ? `<p class="as-of">Position as of the last transaction, ${escapeHtml(formatDay(asOf))}.</p>` : ""}
  ${upiLink ? `<p class="as-of"><a href="${escapeHtml(upiLink)}">Pay now via UPI</a></p>` : ""}
  ${upiLink && advocateUpiId ? `<p class="as-of">${escapeHtml(upiIdFallbackLine(advocateUpiId))}</p>` : ""}

  <p class="entries-count">No. of entries: ${ledgerRows.length}${periodLabel ? ` (${escapeHtml(periodLabel)})` : ""}</p>
  ${ledgerTable}

  ${
    advocateName
      ? `<p class="signoff">Regards,<br />${escapeHtml(advocateName)}${
          advocatePhone || advocateAddress
            ? `<br /><span class="muted">${[advocatePhone, advocateAddress].filter((s): s is string => !!s).map(escapeHtml).join(" · ")}</span>`
            : ""
        }</p>`
      : ""
  }
  <p class="disclaimer">This is an electronically generated statement — no signature required.</p>
</body>
</html>`;
}

/** Generates the statement as a PDF and hands it to the OS to save or
 * share. On web this opens the statement in a new tab and triggers the
 * browser's print dialog, where "Save as PDF" produces the file; on
 * native it saves a real PDF file and opens the share sheet. */
export async function downloadStatementPdf(input: StatementInput, title: string) {
  const html = buildStatementHtml(input);
  try {
    if (Platform.OS === "web") {
      printHtmlOnWeb(html);
      return;
    }
    const { uri } = await Print.printToFileAsync({ html });
    if (!(await Sharing.isAvailableAsync())) {
      alertMessage("Sharing unavailable", "This device can't share files.");
      return;
    }
    await Sharing.shareAsync(uri, { mimeType: "application/pdf", dialogTitle: title, UTI: "com.adobe.pdf" });
  } catch (err) {
    alertMessage(`Couldn't create PDF${errorCodeSuffix(err)}`, friendlyErrorMessage(err));
  }
}

/** One-tap "Download statement" for a single case — fetches everything
 * `downloadStatementPdf` needs (case, client, transactions, advocate
 * profile) itself, so every entry point (Home quick menu, case header, …)
 * can call this directly instead of duplicating that fetch. Covers the
 * complete transaction history for the case, same as "Complete transaction
 * history" in the existing share sheet. */
export async function downloadCaseStatementPdf(caseId: string): Promise<void> {
  const [caseDetail, transactions, profile] = await Promise.all([
    getCase(caseId),
    listTransactionsForCase(caseId),
    getMyProfile().catch(() => null),
  ]);
  const client = await getClient(caseDetail.client_id);
  const totals = computeFeeTotals([{ id: caseDetail.id, agreed_fee: caseDetail.agreed_fee }], transactions);
  await downloadStatementPdf(
    {
      clientName: client.full_name,
      clientPhone: client.phone,
      clientEmail: client.email,
      clientAddress: client.address,
      caseTitle: caseDetail.title,
      caseNumber: caseDetail.case_number,
      caseType: caseDetail.case_type,
      court: caseDetail.court,
      agreedFee: caseDetail.agreed_fee,
      advocateName: profile?.full_name ?? null,
      advocatePhone: profile?.phone ?? null,
      advocateAddress: profile?.chamber_address ?? profile?.address_line ?? null,
      advocateUpiId: profile?.upi_id ?? null,
      transactions,
      totals,
      periodLabel: "Complete transaction history",
    },
    `Payment statement — ${caseDetail.title}`,
  );
}

/** Indian mobile numbers are stored however the advocate typed them;
 * WhatsApp needs digits with a country code. */
function toWhatsAppNumber(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith("0")) return `91${digits.slice(1)}`;
  return digits.length >= 11 ? digits : null;
}

async function open(url: string, appName: string) {
  try {
    await Linking.openURL(url);
  } catch {
    alertMessage(`Couldn't open ${appName}`, `Make sure ${appName} is installed, or use "More options".`);
  }
}

export function shareViaWhatsApp(text: string, phone?: string | null) {
  const number = toWhatsAppNumber(phone);
  // wa.me works whether or not WhatsApp is installed (falls back to the browser).
  return open(`https://wa.me/${number ?? ""}?text=${encodeURIComponent(text)}`, "WhatsApp");
}

export function shareViaEmail(text: string, subject: string, email?: string | null) {
  return open(
    `mailto:${email ?? ""}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`,
    "your email app"
  );
}

export async function shareViaSms(text: string, phone?: string | null) {
  // Desktop browsers have no registered handler for the sms: scheme at
  // all — Linking.openURL still "succeeds" (it doesn't check whether
  // anything was actually able to open it), so the tap would otherwise
  // look like it did nothing. Copy the text instead of attempting it.
  if (Platform.OS === "web") {
    await Clipboard.setStringAsync(text);
    alertMessage("Copied to clipboard", "Text messaging isn't available in a browser, so the statement text was copied instead.");
    return;
  }
  const separator = Platform.OS === "ios" ? "&" : "?";
  await open(`sms:${phone ?? ""}${separator}body=${encodeURIComponent(text)}`, "Messages");
}

export async function shareViaSystem(text: string, title: string) {
  try {
    await Share.share({ title, message: text });
  } catch (err) {
    // Desktop browsers overwhelmingly don't implement the Web Share API —
    // react-native-web's Share.share rejects outright there, with no
    // native share sheet to fall back to, so copy the text instead of
    // leaving the tap looking like it did nothing.
    if (Platform.OS === "web") {
      await Clipboard.setStringAsync(text);
      alertMessage("Copied to clipboard", "Sharing isn't supported in this browser, so the statement text was copied instead.");
      return;
    }
    alertMessage("Couldn't share", friendlyErrorMessage(err));
  }
}

/**
 * Sends the statement to the client via WhatsApp as a PDF rather than
 * editable plain text. WhatsApp's own deep link (wa.me) only ever supports
 * pre-filled text — there is no link-based way, on any platform, to have a
 * file already attached when the chat opens; that's a WhatsApp limitation,
 * not something an app-level integration can work around. The closest
 * available approximations:
 *  - Native: the PDF is generated and handed to the OS share sheet, where
 *    WhatsApp appears as a destination with the file already attached —
 *    one extra tap (choosing WhatsApp there) versus deep-linking straight
 *    into it, which the platform doesn't allow for files.
 *  - Web: there's no share sheet at all, so this opens the browser's print
 *    dialog to save the PDF, then opens the WhatsApp chat so it's ready —
 *    the file has to be attached by hand from there.
 */
export async function shareStatementViaWhatsApp(input: StatementInput, phone: string | null | undefined, title: string) {
  if (Platform.OS === "web") {
    alertMessage(
      "Save the PDF, then attach it",
      "The print dialog opens next — choose \"Save as PDF\". WhatsApp will then open so you can attach the saved file to the chat."
    );
    printHtmlOnWeb(buildStatementHtml(input));
    await shareViaWhatsApp(`Sending the payment statement PDF for ${input.clientName}.`, phone);
    return;
  }
  try {
    const { uri } = await Print.printToFileAsync({ html: buildStatementHtml(input) });
    if (!(await Sharing.isAvailableAsync())) {
      alertMessage("Sharing unavailable", "This device can't share files.");
      return;
    }
    await Sharing.shareAsync(uri, { mimeType: "application/pdf", dialogTitle: title, UTI: "com.adobe.pdf" });
  } catch (err) {
    alertMessage(`Couldn't create PDF${errorCodeSuffix(err)}`, friendlyErrorMessage(err));
  }
}
