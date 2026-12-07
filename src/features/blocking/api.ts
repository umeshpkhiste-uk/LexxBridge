import { supabase } from "@/shared/lib/supabase";

async function currentUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error(error?.message ?? "Not signed in");
  return data.user.id;
}

export async function isBlocked(targetId: string): Promise<boolean> {
  const me = await currentUserId();
  const { data, error } = await supabase
    .from("blocks")
    .select("blocker_id")
    .eq("blocker_id", me)
    .eq("blocked_id", targetId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data !== null;
}

/** True when this advocate has blocked me (RLS lets me see blocks involving me). */
export async function hasBlockedMe(targetId: string): Promise<boolean> {
  const me = await currentUserId();
  const { data, error } = await supabase.from("blocks").select("blocker_id").eq("blocker_id", targetId).eq("blocked_id", me).maybeSingle();
  if (error) throw new Error(error.message);
  return data !== null;
}

export async function blockAdvocate(targetId: string): Promise<void> {
  const me = await currentUserId();
  const { error } = await supabase.from("blocks").insert({ blocker_id: me, blocked_id: targetId });
  if (error) throw new Error(error.message);
  // A block only stops new requests: an existing connection kept giving them
  // my phone number (connection_phone_numbers), so end it, and my follow.
  const pair = `and(requester_id.eq.${me},addressee_id.eq.${targetId}),and(requester_id.eq.${targetId},addressee_id.eq.${me})`;
  const [connection, follow] = await Promise.all([
    supabase.from("connections").delete().or(pair),
    supabase.from("follows").delete().eq("follower_id", me).eq("following_id", targetId),
  ]);
  if (connection.error) throw new Error(connection.error.message);
  if (follow.error) throw new Error(follow.error.message);
}

export async function unblockAdvocate(targetId: string): Promise<void> {
  const me = await currentUserId();
  const { error } = await supabase.from("blocks").delete().eq("blocker_id", me).eq("blocked_id", targetId);
  if (error) throw new Error(error.message);
}
