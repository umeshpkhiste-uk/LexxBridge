import { supabase } from "@/shared/lib/supabase";
import { likeContains } from "@/shared/lib/validation";

export type CasePriority = "low" | "medium" | "high";

export type CaseSummary = {
  id: string;
  title: string;
  case_number: string | null;
  case_type: string | null;
  court: string | null;
  /** Total fees agreed with the client for this case (₹), if set. */
  agreed_fee: number | null;
  priority: CasePriority;
  next_hearing_at: string | null;
  client_id: string;
  clients: { full_name: string } | null;
  created_at: string;
  is_archived: boolean;
  /** Set when the client has ended the engagement / moved to another
   * advocate — distinct from winning/losing the case. Marking this also
   * archives the case (see markCaseDiscontinued). */
  discontinued_at: string | null;
  discontinuation_reason: string | null;
};

export type CaseDetail = CaseSummary & {
  bench: string | null;
  description: string | null;
  internal_notes: string | null;
  tags: string[];
};

const CASE_SUMMARY_COLUMNS =
  "id, title, case_number, case_type, court, agreed_fee, priority, next_hearing_at, client_id, created_at, clients(full_name), is_archived, discontinued_at, discontinuation_reason";

const CASE_DETAIL_COLUMNS = `
  id, title, case_number, case_type, court, bench,
  priority, agreed_fee, description, internal_notes, tags,
  next_hearing_at, is_archived, client_id, created_at, clients(full_name),
  discontinued_at, discontinuation_reason
`;

export async function listCases(
  params: {
    search?: string;
    clientId?: string;
    includeArchived?: boolean;
    limit?: number;
  } = {}
): Promise<CaseSummary[]> {
  let query = supabase
    .from("cases")
    .select(CASE_SUMMARY_COLUMNS)
    .order("created_at", { ascending: false })
    // Spec §43: never load unbounded record sets. The cap is the server's
    // per-request maximum: at 100, Home (sorted by next hearing) and its
    // search silently missed every older case, hearing tomorrow or not.
    // shortcut: no "load more" past 1000 cases; add paging if anyone gets near it.
    .limit(params.limit ?? 1000);

  if (!params.includeArchived) query = query.eq("is_archived", false);
  if (params.clientId) query = query.eq("client_id", params.clientId);
  if (params.search?.trim()) query = query.ilike("title", likeContains(params.search.trim()));

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data as unknown as CaseSummary[];
}

export async function getCase(id: string): Promise<CaseDetail> {
  const { data, error } = await supabase.from("cases").select(CASE_DETAIL_COLUMNS).eq("id", id).single();
  if (error) throw new Error(error.message);
  return data as unknown as CaseDetail;
}

export async function createCase(input: {
  /** Fixed per form, so a resend after a lost reply returns the saved case instead of adding it twice. */
  id?: string;
  clientId: string;
  title: string;
  caseNumber?: string;
  caseType?: string;
  court?: string;
  bench?: string;
  priority?: CasePriority;
  description?: string;
  internalNotes?: string;
  agreedFee?: number | null;
}): Promise<CaseDetail> {
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) throw new Error(userError?.message ?? "Not signed in");

  const { data, error } = await supabase
    .from("cases")
    .insert({
      ...(input.id ? { id: input.id } : {}),
      advocate_id: userData.user.id,
      client_id: input.clientId,
      title: input.title.trim(),
      case_number: input.caseNumber?.trim() || null,
      case_type: input.caseType?.trim() || null,
      court: input.court?.trim() || null,
      bench: input.bench?.trim() || null,
      priority: input.priority ?? "medium",
      description: input.description?.trim() || null,
      internal_notes: input.internalNotes?.trim() || null,
      agreed_fee: input.agreedFee ?? null,
    })
    .select(CASE_DETAIL_COLUMNS)
    .single();

  if (error) {
    // Already saved by an earlier attempt whose reply was lost.
    const saved = input.id ? await supabase.from("cases").select(CASE_DETAIL_COLUMNS).eq("id", input.id).maybeSingle() : null;
    if (saved?.data) return saved.data as unknown as CaseDetail;
    throw new Error(error.message);
  }

  await supabase.rpc("log_audit_event", {
    p_action: "case_created",
    p_resource_type: "case",
    p_resource_id: data.id,
  });

  return data as unknown as CaseDetail;
}

export async function updateCase(
  id: string,
  patch: Partial<{
    title: string;
    caseNumber: string | null;
    caseType: string | null;
    court: string | null;
    bench: string | null;
    description: string | null;
    internalNotes: string | null;
    priority: CasePriority;
    agreedFee: number | null;
  }>
): Promise<void> {
  const { error } = await supabase
    .from("cases")
    .update({
      ...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
      ...(patch.caseNumber !== undefined ? { case_number: patch.caseNumber } : {}),
      ...(patch.caseType !== undefined ? { case_type: patch.caseType } : {}),
      ...(patch.court !== undefined ? { court: patch.court } : {}),
      ...(patch.bench !== undefined ? { bench: patch.bench } : {}),
      ...(patch.description !== undefined ? { description: patch.description } : {}),
      ...(patch.internalNotes !== undefined ? { internal_notes: patch.internalNotes } : {}),
      ...(patch.priority !== undefined ? { priority: patch.priority } : {}),
      ...(patch.agreedFee !== undefined ? { agreed_fee: patch.agreedFee } : {}),
    })
    .eq("id", id);

  if (error) throw new Error(error.message);
}

/** Marks a case as discontinued — the client has ended the engagement or
 * moved to another advocate, not a win/loss outcome. Also archives the case:
 * there's nothing more to do on it, same meaning is_archived already
 * carries elsewhere. */
export async function markCaseDiscontinued(id: string, reason?: string): Promise<void> {
  const { error } = await supabase
    .from("cases")
    .update({ discontinued_at: new Date().toISOString(), discontinuation_reason: reason?.trim() || null, is_archived: true })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

/** Undoes markCaseDiscontinued — restores the case to active. */
export async function clearCaseDiscontinued(id: string): Promise<void> {
  const { error } = await supabase
    .from("cases")
    .update({ discontinued_at: null, discontinuation_reason: null, is_archived: false })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

/** Permanently deletes a case and everything attached to it: hearings,
 * meetings, tasks, case participants and documents cascade in the
 * database; transactions linked to this case cascade too (case_id's FK
 * was changed to ON DELETE CASCADE for this). Storage files (case
 * documents and any transaction receipts, both in the `documents` bucket)
 * don't get cleaned up by a Postgres cascade, so they're removed
 * explicitly first. Irreversible — callers must confirm with the user
 * before calling this. */
export async function deleteCase(id: string): Promise<void> {
  const [{ data: docs, error: docsError }, { data: txReceipts, error: receiptsError }] = await Promise.all([
    supabase.from("documents").select("storage_path").eq("case_id", id),
    supabase.from("transactions").select("receipt_path").eq("case_id", id).not("receipt_path", "is", null),
  ]);
  // Once the case is gone nothing points at its files any more, so don't
  // delete it without knowing which files to remove.
  if (docsError || receiptsError) throw new Error((docsError ?? receiptsError)!.message);
  const paths = [...(docs ?? []).map((d) => d.storage_path), ...(txReceipts ?? []).map((t) => t.receipt_path as string)];
  // The case first: removing the files first and then failing to delete it
  // left a case whose documents and receipts no longer opened.
  const { error } = await supabase.from("cases").delete().eq("id", id);
  if (error) throw new Error(error.message);
  if (paths.length) {
    // Best-effort: a stray orphaned file is recoverable manually later.
    await supabase.storage.from("documents").remove(paths).catch(() => {});
  }
}
