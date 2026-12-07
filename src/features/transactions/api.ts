import { decode } from "base64-arraybuffer";
import * as Crypto from "expo-crypto";
import { toDateOnly } from "@/shared/lib/dateInput";
import { fileUriToBase64 } from "@/shared/lib/fileBase64";
import { supabase } from "@/shared/lib/supabase";

const RECEIPT_BUCKET = "documents";

export type TransactionType = "income" | "expense";
export type TransactionStatus = "completed" | "pending";

export const INCOME_CATEGORIES = ["Professional fee", "Consultation fee", "Retainer", "Other income"];
export const EXPENSE_CATEGORIES = ["Court fee", "Filing expense", "Travel", "Documentation", "Clerk expense", "Miscellaneous"];
export const PAYMENT_METHODS = ["Cash", "UPI", "Bank transfer (NEFT/RTGS/IMPS)", "Cheque", "Card", "Demand draft", "Other"];

export type Transaction = {
  id: string;
  case_id: string | null;
  client_id: string | null;
  type: TransactionType;
  category: string;
  amount: number;
  currency: string;
  status: TransactionStatus;
  transaction_date: string;
  payment_method: string | null;
  reference_number: string | null;
  notes: string | null;
  /** Private storage path of the receipt / payment screenshot, if any. */
  receipt_path: string | null;
  /** A refund of a past expense (money that came back) — always false for
   * income; nets against the running expense total instead of adding to it. */
  is_refund: boolean;
  /** When the row was created — used only to break ties between entries
   * recorded on the same transaction_date, so the most recently added one
   * lists first instead of in arbitrary database order. */
  created_at: string;
};

const COLUMNS =
  "id, case_id, client_id, type, category, amount, currency, status, transaction_date, payment_method, reference_number, notes, receipt_path, is_refund, created_at";

const PAGE = 1000;

/** Every row, a page at a time. Ledger totals and statements are computed
 * from these lists, so a capped list (Supabase returns at most 1000 rows
 * per request) would silently drop older payments from the totals. */
async function allPages<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data as T[]));
    if ((data as T[]).length < PAGE) return rows;
  }
}

export async function listTransactionsForCase(caseId: string): Promise<Transaction[]> {
  return allPages<Transaction>((from, to) =>
    supabase
      .from("transactions")
      .select(COLUMNS)
      .eq("case_id", caseId)
      .order("transaction_date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id") // stable order across pages
      .range(from, to),
  );
}

export type ClientTransaction = Transaction & { cases: { title: string } | null };

export async function listTransactionsForClient(clientId: string): Promise<ClientTransaction[]> {
  return allPages<ClientTransaction>((from, to) =>
    supabase
      .from("transactions")
      .select(`${COLUMNS}, cases(title)`)
      .eq("client_id", clientId)
      .order("transaction_date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id") // stable order across pages
      .range(from, to),
  );
}

export async function createTransaction(input: {
  /** Fixed per screen, so a resend after a lost reply (the save reached the
   * server, the answer didn't) returns that entry instead of adding it twice. */
  id?: string;
  caseId?: string;
  clientId?: string;
  type: TransactionType;
  category: string;
  amount: number;
  status?: TransactionStatus;
  transactionDate?: Date;
  paymentMethod?: string;
  referenceNumber?: string;
  notes?: string;
  receipt?: { uri: string; mimeType: string } | null;
  /** Money that came back for a past expense — only meaningful when
   * type is "expense"; ignored (stored as false) for income. */
  isRefund?: boolean;
}): Promise<Transaction> {
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) throw new Error(userError?.message ?? "Not signed in");

  const receiptPath = input.receipt ? await uploadReceipt(userData.user.id, input.receipt) : null;

  const { data, error } = await supabase
    .from("transactions")
    .insert({
      ...(input.id ? { id: input.id } : {}),
      advocate_id: userData.user.id,
      case_id: input.caseId ?? null,
      client_id: input.clientId ?? null,
      type: input.type,
      category: input.category,
      amount: input.amount,
      status: input.status ?? "completed",
      transaction_date: toDateOnly(input.transactionDate ?? new Date()),
      payment_method: input.paymentMethod?.trim() || null,
      reference_number: input.referenceNumber?.trim() || null,
      notes: input.notes?.trim() || null,
      receipt_path: receiptPath,
      is_refund: input.type === "expense" && !!input.isRefund,
    })
    .select(COLUMNS)
    .single();

  if (error) {
    if (receiptPath) await supabase.storage.from(RECEIPT_BUCKET).remove([receiptPath]);
    if (error.code === "23505" && input.id) {
      const { data: saved, error: readError } = await supabase.from("transactions").select(COLUMNS).eq("id", input.id).single();
      if (!readError) return saved as Transaction;
    }
    throw new Error(error.message);
  }
  return data as Transaction;
}

/** Uploads a receipt image into the advocate's private folder (the first
 * folder = their id, which the documents bucket policies check). */
async function uploadReceipt(userId: string, receipt: { uri: string; mimeType: string }): Promise<string> {
  const path = `${userId}/receipts/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const base64 = await fileUriToBase64(receipt.uri);
  const { error } = await supabase.storage.from(RECEIPT_BUCKET).upload(path, decode(base64), { contentType: receipt.mimeType });
  if (error) throw new Error(error.message);
  return path;
}

export type TransactionDetail = Transaction & {
  cases: { title: string } | null;
  clients: { full_name: string } | null;
};

export async function getTransaction(id: string): Promise<TransactionDetail> {
  const { data, error } = await supabase
    .from("transactions")
    .select(`${COLUMNS}, cases(title), clients(full_name)`)
    .eq("id", id)
    .single();
  if (error) throw new Error(error.message);
  return data as unknown as TransactionDetail;
}

/** Edits a still-pending entry's category. */
export async function updateTransactionCategory(id: string, category: string): Promise<void> {
  const { error } = await supabase.from("transactions").update({ category }).eq("id", id);
  if (error) throw new Error(error.message);
}

/** Corrects a recorded entry — e.g. a mistyped amount — after the fact.
 * Case/client-wise totals are views over this table, so they pick up the
 * change automatically. */
export async function updateTransaction(
  id: string,
  input: {
    category: string;
    amount: number;
    transactionDate: Date;
    paymentMethod?: string | null;
    referenceNumber?: string | null;
    notes?: string | null;
    /** Only meaningful for an expense entry; omit (or pass false) for income. */
    isRefund?: boolean;
  }
): Promise<Transaction> {
  const { data, error } = await supabase
    .from("transactions")
    .update({
      category: input.category,
      amount: input.amount,
      transaction_date: toDateOnly(input.transactionDate),
      payment_method: input.paymentMethod?.trim() || null,
      reference_number: input.referenceNumber?.trim() || null,
      notes: input.notes?.trim() || null,
      is_refund: !!input.isRefund,
    })
    .eq("id", id)
    .select(COLUMNS)
    .single();
  if (error) throw new Error(error.message);
  return data as Transaction;
}

/** Deletes a recorded entry (and its receipt file, if any) — e.g. one added
 * by mistake. Case/client-wise totals recompute automatically since they're
 * views over this table. */
export async function deleteTransaction(transaction: Pick<Transaction, "id" | "receipt_path">): Promise<void> {
  const { error } = await supabase.from("transactions").delete().eq("id", transaction.id);
  if (error) throw new Error(error.message);
  if (transaction.receipt_path) await supabase.storage.from(RECEIPT_BUCKET).remove([transaction.receipt_path]);
}

/** Short-lived signed URL for a transaction's receipt image. */
export async function getReceiptUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from(RECEIPT_BUCKET).createSignedUrl(path, 60 * 10);
  if (error) throw new Error(error.message);
  return data.signedUrl;
}

/** Pending (unpaid) income per case, keyed by case id — for showing dues on
 * case cards without opening each case. `case_financial_summary.total_pending`
 * folds in expenses, but the card (and the Ledger tab's "Pending" figure)
 * shows agreed fees still owed only, with expenses broken out separately —
 * so expenses are subtracted back out here to keep the two in sync. */
export async function getPendingByCase(): Promise<Record<string, number>> {
  const { data, error } = await supabase
    .from("case_financial_summary")
    .select("case_id, total_pending, total_expenses")
    .gt("total_pending", 0);
  if (error) throw new Error(error.message);
  return Object.fromEntries(
    (data as { case_id: string; total_pending: number; total_expenses: number }[]).map((r) => [
      r.case_id,
      Number(r.total_pending) - Number(r.total_expenses),
    ])
  );
}

/** Outstanding (unreimbursed) expenses per case, keyed by case id — the
 * counterpart to `getPendingByCase`'s fee-only figure, so the two can be
 * shown and paid separately (e.g. in a payment reminder). */
export async function getExpensePendingByCase(): Promise<Record<string, number>> {
  const { data, error } = await supabase.from("case_financial_summary").select("case_id, total_expenses").gt("total_expenses", 0);
  if (error) throw new Error(error.message);
  return Object.fromEntries((data as { case_id: string; total_expenses: number }[]).map((r) => [r.case_id, Number(r.total_expenses)]));
}

/**
 * Records a payment against a pending income transaction. If amountReceived
 * is less than the pending amount, the difference stays pending (as its own
 * transaction row) rather than being silently dropped — see migration 0012.
 */
/** Marks a pending fee (fully or partly) as received, optionally with how it
 * was paid and a receipt / screenshot.
 *
 * Sends an idempotency key: the caller's (one per screen visit, so tapping
 * Save again after a lost reply is the same payment) or a fresh one. The
 * server uses that key to make a
 * replayed/duplicated request — a resent network call, a double-tap, or a
 * captured-and-resent request — a no-op instead of recording the same
 * payment twice. See migration 0058 for why this mattered: a partial
 * payment leaves the transaction "pending" (just with a reduced amount), so
 * without this a replay could keep crediting the same payment repeatedly. */
export async function recordPartialPayment(
  transactionId: string,
  amountReceived: number,
  options: {
    paymentMethod?: string | null;
    receipt?: { uri: string; mimeType: string } | null;
    /** The same for every retry from one screen, so a resend after a lost reply isn't recorded twice. */
    idempotencyKey?: string;
  } = {},
): Promise<void> {
  let receiptPath: string | null = null;
  if (options.receipt) {
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData.user) throw new Error(userError?.message ?? "Not signed in");
    receiptPath = await uploadReceipt(userData.user.id, options.receipt);
  }
  const { error } = await supabase.rpc("record_partial_payment", {
    p_transaction_id: transactionId,
    p_amount_received: amountReceived,
    p_payment_method: options.paymentMethod ?? null,
    p_receipt_path: receiptPath,
    p_idempotency_key: options.idempotencyKey ?? Crypto.randomUUID(),
  });
  if (error) {
    if (receiptPath) await supabase.storage.from(RECEIPT_BUCKET).remove([receiptPath]);
    throw new Error(error.message);
  }
}
