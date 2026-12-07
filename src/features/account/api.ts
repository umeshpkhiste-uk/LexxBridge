import { disableBiometric, forgetSavedLogin } from "@/features/biometric/biometric";
import { forgetMessagingKey } from "@/features/messaging/encryption";
import { clearAppLock } from "@/features/applock/appLock";
import { clearDeviceNotifications } from "@/features/notifications/device";
import { cancelSubscription, getMyPlan } from "@/features/subscription/api";
import { UserFacingError } from "@/shared/lib/errors";
import { supabase } from "@/shared/lib/supabase";
import { t } from "@/shared/i18n/instance";

async function currentUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error(error?.message ?? "Not signed in");
  return data.user.id;
}

type Page = PromiseLike<{ data: unknown; error: { message: string } | null }>;

/** Every row of one export section, a page at a time (Supabase returns at
 * most 1000 rows per request). A section that fails stops the export: a
 * silently incomplete copy of someone's data is worse than an error. */
async function allRows(page: (from: number, to: number) => Page): Promise<unknown[]> {
  const rows: unknown[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...((data as unknown[]) ?? []));
    if (((data as unknown[]) ?? []).length < 1000) return rows;
  }
}

/**
 * Everything the advocate owns, as one JSON object — spec §35's "data
 * export" (DPDP Act §11). Deliberately excludes other advocates' data even
 * where a table join might reach it — this is an export of *your* data, not
 * a data-processing loophole. Row-level security limits every read below to
 * the caller's own rows.
 */
export async function exportMyData(): Promise<Record<string, unknown>> {
  const me = await currentUserId();
  const table = (name: string, columns = "*") => supabase.from(name).select(columns);

  const profile = await supabase.from("advocate_profiles").select("*").eq("id", me).maybeSingle();
  if (profile.error) throw new Error(profile.error.message);

  const sections = {
    clients: (f: number, t: number) => table("clients").eq("advocate_id", me).order("created_at").range(f, t),
    cases: (f: number, t: number) => table("cases").eq("advocate_id", me).order("created_at").range(f, t),
    // Parties and counsel recorded on your cases (RLS: your cases only).
    case_participants: (f: number, t: number) => table("case_participants", "case_id, name, role, notes, created_at").order("created_at").range(f, t),
    hearings: (f: number, t: number) => table("hearings").eq("advocate_id", me).order("created_at").range(f, t),
    meetings: (f: number, t: number) => table("meetings").eq("advocate_id", me).order("created_at").range(f, t),
    communications: (f: number, t: number) => table("communications").eq("advocate_id", me).order("created_at").range(f, t),
    tasks: (f: number, t: number) => table("tasks").eq("advocate_id", me).order("created_at").range(f, t),
    transactions: (f: number, t: number) => table("transactions").eq("advocate_id", me).order("created_at").range(f, t),
    documents: (f: number, t: number) => table("documents", "id, file_name, category, case_id, client_id, created_at").eq("advocate_id", me).order("created_at").range(f, t),
    posts: (f: number, t: number) => table("posts").eq("author_id", me).order("created_at").range(f, t),
    connections: (f: number, t: number) => table("connections").or(`requester_id.eq.${me},addressee_id.eq.${me}`).order("created_at").range(f, t),
    comments: (f: number, t: number) => table("comments", "id, post_id, content, created_at, updated_at").eq("author_id", me).order("created_at").range(f, t),
    reactions: (f: number, t: number) => table("reactions", "post_id, kind, created_at").eq("user_id", me).order("created_at").range(f, t),
    comment_reactions: (f: number, t: number) => table("comment_reactions", "comment_id, kind, created_at").eq("user_id", me).order("created_at").range(f, t),
    follows: (f: number, t: number) => table("follows").or(`follower_id.eq.${me},following_id.eq.${me}`).order("created_at").range(f, t),
    blocks: (f: number, t: number) => table("blocks", "blocked_id, created_at").eq("blocker_id", me).order("created_at").range(f, t),
    communities_created: (f: number, t: number) => table("communities", "id, name, created_at").eq("creator_id", me).order("created_at").range(f, t),
    community_memberships: (f: number, t: number) => table("community_members", "community_id, added_at").eq("advocate_id", me).order("added_at").range(f, t),
    notifications: (f: number, t: number) => table("notifications", "type, title, body, is_read, created_at").eq("recipient_id", me).order("created_at").range(f, t),
    verification_requests: (f: number, t: number) =>
      table("verification_requests", "bar_registration_number, bar_council_state, status, review_notes, reviewed_at, created_at").eq("advocate_id", me).order("created_at").range(f, t),
    privacy_grievances: (f: number, t: number) =>
      table("data_grievances", "reference, category, description, status, created_at, resolved_at").eq("user_id", me).order("created_at").range(f, t),
    nominee: (f: number, t: number) => table("data_nominees", "full_name, relationship, email, phone, updated_at").eq("user_id", me).range(f, t),
    consent_records: (f: number, t: number) => table("user_consents", "policy_version, age_confirmed, source, accepted_at").eq("user_id", me).order("accepted_at").range(f, t),
    subscription: (f: number, t: number) => table("subscriptions", "status, current_period_end, created_at").eq("user_id", me).order("created_at").range(f, t),
    reports_you_made: (f: number, t: number) => table("reports", "target_type, target_id, reason, status, created_at").eq("reporter_id", me).order("created_at").range(f, t),
    feedback_sent: (f: number, t: number) => table("feedback_submissions", "created_at").eq("user_id", me).order("created_at").range(f, t),
    // Sign-ins, password/email changes and similar account events.
    security_log: (f: number, t: number) => table("audit_logs", "action, resource_type, resource_id, metadata, created_at").eq("user_id", me).order("created_at").range(f, t),
    // Phones registered for notifications (never the push token itself).
    devices: (f: number, t: number) => table("push_tokens", "platform, updated_at").eq("user_id", me).order("updated_at").range(f, t),
  };

  const entries = await Promise.all(Object.entries(sections).map(async ([key, page]) => [key, await allRows(page)] as const));
  const data: Record<string, unknown> = Object.fromEntries(entries);
  // One nominee at most: keep the object shape the export always had.
  data.nominee = (data.nominee as unknown[])[0] ?? null;

  return {
    exported_at: new Date().toISOString(),
    profile: profile.data,
    ...data,
    messages_note: "Messages are end-to-end encrypted, so we cannot read or export them. They stay readable in your app.",
  };
}

/**
 * Deletes every uploaded file (documents + post images) before deleting the
 * account — the DB cascade (see migration 0020) removes every row that
 * references this user, but it can't reach into Storage, so orphaned files
 * would otherwise survive account deletion.
 */
/** Every file path under a folder, including sub-folders (Storage's list()
 * is one level deep; entries without an id are folders). */
async function listAllFiles(bucket: string, folder: string): Promise<string[]> {
  const paths: string[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase.storage.from(bucket).list(folder, { limit: 1000, offset });
    // A failed listing must stop the deletion, not count as "no files":
    // after the account is gone nothing points at what was left behind.
    if (error) throw new Error(error.message);
    if (!data?.length) break;
    for (const entry of data) {
      const path = `${folder}/${entry.name}`;
      if (entry.id) paths.push(path);
      else paths.push(...(await listAllFiles(bucket, path)));
    }
    if (data.length < 1000) break;
  }
  return paths;
}

async function removeAll(bucket: string, paths: string[]) {
  for (let i = 0; i < paths.length; i += 100) {
    const { error } = await supabase.storage.from(bucket).remove(paths.slice(i, i + 100));
    if (error) throw new Error(error.message);
  }
}

/** Removes every file the user uploaded: documents, client photos and
 * receipts (documents/<me>/…), post images, profile photos, the Bar Council
 * ID photo (verification-documents/<me>/…), and the photos /
 * files they sent in chats. Storage files can't be deleted from SQL, so this
 * runs before the account row is removed. */
async function deleteMyStorageFiles(): Promise<void> {
  const me = await currentUserId();

  for (const bucket of ["documents", "post-images", "post-videos", "post-attachments", "profile-photos", "verification-documents"] as const) {
    await removeAll(bucket, await listAllFiles(bucket, me));
  }

  // Chat attachments live under each conversation's folder; only the files
  // this user uploaded can (and will) be removed.
  const { data: conversations, error } = await supabase
    .from("conversations")
    .select("id")
    .or(`participant_one_id.eq.${me},participant_two_id.eq.${me}`);
  // Like listAllFiles: a failed lookup must stop the deletion, not skip the chat files.
  if (error) throw new Error(error.message);
  for (const c of conversations ?? []) {
    await removeAll("message-attachments", await listAllFiles("message-attachments", c.id));
  }
}

/** Razorpay can still charge a subscription in these states (the ones the
 * cancel action looks for). Decided by status, not plan: one set up during
 * the trial ("authenticated") shows as "trial", and an active one whose
 * renewal webhook is late can show as "free" — both would keep billing. */
export const isStillBilling = (status: string | null | undefined) => !!status && ["active", "pending", "authenticated"].includes(status);

export async function deleteMyAccount(): Promise<void> {
  const me = await currentUserId();
  // Stop Razorpay charging first: once the account is gone there's no way
  // left to cancel from the app. If cancelling fails, don't delete — a
  // deleted account that keeps being billed is the worse outcome.
  const plan = await getMyPlan().catch(() => null);
  if (isStillBilling(plan?.status)) {
    await cancelSubscription().catch(() => {
      throw new UserFacingError(t("ufe.cancelBeforeDelete"));
    });
  }
  await deleteMyStorageFiles();
  const { error } = await supabase.rpc("delete_my_account");
  if (error) throw new Error(error.message);

  // The account — including its auth.users row — is already gone at this
  // point, so every step below is local-only cleanup and must never surface
  // as a "deletion failed" error. In particular, signOut() must use the
  // "local" scope: its default ("global") calls GoTrue's logout endpoint,
  // which looks the user up by the JWT's sub claim and fails with "User
  // from sub claim in JWT does not exist" now that the row is gone.
  await disableBiometric().catch(() => {});
  await forgetSavedLogin().catch(() => {});
  await clearAppLock(me).catch(() => {});
  await forgetMessagingKey(me).catch(() => {});
  await clearDeviceNotifications().catch(() => {});
  await supabase.auth.signOut({ scope: "local" });
}
