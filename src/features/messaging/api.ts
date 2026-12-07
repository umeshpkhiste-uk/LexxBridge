import { decode, encode } from "base64-arraybuffer";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { Linking, Platform } from "react-native";
import { fileUriToBase64 } from "@/shared/lib/fileBase64";
import { UserFacingError } from "@/shared/lib/errors";
import { supabase } from "@/shared/lib/supabase";
import { decryptAttachment, decryptFromParty, encryptAttachment, encryptForRecipient, getPublicKey } from "./encryption";
import { t } from "@/shared/i18n/instance";

const ATTACHMENT_BUCKET = "message-attachments";

/** A message row exactly as stored: `content` is ciphertext once `nonce` is
 * set (null `nonce` means a legacy plaintext message, sent before
 * encryption existed). Never exposed outside this file. */
type EncryptedMessageRow = Message & { nonce: string | null };

type DecryptResult = { content: string; undecryptable: boolean };

/** Decrypts `content` for display, given the sealed text and its nonce.
 * Encryption stays entirely internal to this module, so the rest of the
 * app only ever sees real text — plus a flag so the UI can tell a genuine
 * message apart from an explanatory placeholder (different device/key,
 * or the other person hasn't enabled secure messaging yet) instead of
 * rendering the placeholder text as if it were normal content. */
async function decryptText(content: string, nonce: string | null, otherPartyPublicKey: string | null): Promise<DecryptResult> {
  if (!nonce || !content) return { content, undecryptable: false };
  if (!otherPartyPublicKey) {
    return { content: "This message isn't available yet — ask the other person to open the app once.", undecryptable: true };
  }
  const plaintext = await decryptFromParty({ content, nonce }, otherPartyPublicKey);
  if (plaintext !== null) return { content: plaintext, undecryptable: false };
  return { content: "Message is encrypted and can not see on this device.", undecryptable: true };
}

/** Decrypts a full message row for display. */
async function decryptRow(row: EncryptedMessageRow, otherPartyPublicKey: string | null): Promise<Message> {
  const { nonce, ...message } = row;
  const { content, undecryptable } = await decryptText(message.content, nonce, otherPartyPublicKey);
  return { ...message, ...(await openAttachmentEnvelope(message.attachment_name, otherPartyPublicKey)), content, is_undecryptable: undecryptable };
}

/** Marks an attachment_name that holds the sealed {name, key, nonce} of an
 * encrypted file. Without it, the name is plain and the file unencrypted
 * (sent before attachments were encrypted). */
const ENVELOPE_PREFIX = "e2e1:";
type AttachmentSecret = { name: string; key: string; nonce: string };

async function sealAttachmentEnvelope(secret: AttachmentSecret, otherPartyPublicKey: string): Promise<string> {
  const sealed = await encryptForRecipient(JSON.stringify(secret), otherPartyPublicKey);
  return ENVELOPE_PREFIX + JSON.stringify({ c: sealed.content, n: sealed.nonce });
}

async function openAttachmentEnvelope(
  stored: string | null,
  otherPartyPublicKey: string | null,
): Promise<Pick<Message, "attachment_name" | "attachment_key">> {
  if (!stored?.startsWith(ENVELOPE_PREFIX)) return { attachment_name: stored, attachment_key: null };
  // Can't be opened on this device (other key): never fall back to treating
  // the ciphertext as a plain file.
  const locked = { attachment_name: null, attachment_key: "locked" as const };
  try {
    const { c, n } = JSON.parse(stored.slice(ENVELOPE_PREFIX.length)) as { c: string; n: string };
    const plain = otherPartyPublicKey ? await decryptFromParty({ content: c, nonce: n }, otherPartyPublicKey) : null;
    if (!plain) return locked;
    const { name, key, nonce } = JSON.parse(plain) as AttachmentSecret;
    return { attachment_name: name, attachment_key: { key, nonce } };
  } catch {
    return locked;
  }
}

async function currentUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error(error?.message ?? "Not signed in");
  return data.user.id;
}

export type ConversationSummary = {
  id: string;
  last_message_at: string;
  otherParty: { id: string; full_name: string; profile_photo_url: string | null; phone: string | null };
  lastMessage: {
    content: string;
    is_undecryptable: boolean;
    is_deleted: boolean;
    sender_id: string;
    read_at: string | null;
    created_at: string;
    attachment_kind: AttachmentKind | null;
  } | null;
  unreadCount: number;
  /** When the signed-in user pinned this chat to the top of their list. */
  pinned_at: string | null;
};

export async function listConversations(): Promise<ConversationSummary[]> {
  return (await listConversationsWithHidden()).conversations;
}

/** The chat list, plus the people whose chat the user deleted with nothing
 * new since. The Messages tab leaves those people out of "Start a
 * conversation" too — a deleted chat is simply gone from the list, and can
 * be restarted from Connections or the person's profile. */
export async function listConversationsWithHidden(): Promise<{ conversations: ConversationSummary[]; hiddenPartnerIds: string[] }> {
  const me = await currentUserId();

  // Each chat's newest message comes embedded (limit 1 per chat). Fetching
  // every message of every chat hit the 1000-row cap, so older chats lost
  // their preview and a deleted chat with new messages could stay hidden.
  const { data: rows, error } = await supabase
    .from("conversations")
    .select(
      "id, participant_one_id, participant_two_id, last_message_at, messages(conversation_id, content, nonce, is_deleted, sender_id, read_at, created_at, attachment_kind)",
    )
    .or(`participant_one_id.eq.${me},participant_two_id.eq.${me}`)
    .order("last_message_at", { ascending: false })
    .order("created_at", { referencedTable: "messages", ascending: false })
    .limit(1, { referencedTable: "messages" })
    .limit(100);
  if (error) throw new Error(error.message);
  if (!rows.length) return { conversations: [], hiddenPartnerIds: [] };

  const otherIds = rows.map((r) => (r.participant_one_id === me ? r.participant_two_id : r.participant_one_id));
  const conversationIds = rows.map((r) => r.id);

  const [profilesResult, phonesResult, unreadResult, clearedAtById, pinnedAtById] = await Promise.all([
    supabase.from("public_advocate_profiles").select("id, full_name, profile_photo_url, messaging_public_key").in("id", otherIds),
    supabase.rpc("connection_phone_numbers", { p_ids: otherIds }),
    supabase
      .from("messages")
      .select("conversation_id, created_at")
      .in("conversation_id", conversationIds)
      .is("read_at", null)
      .neq("sender_id", me),
    getMyClearedAt(conversationIds),
    getMyPinnedAt(conversationIds),
  ]);
  if (profilesResult.error) throw new Error(profilesResult.error.message);
  if (phonesResult.error) throw new Error(phonesResult.error.message);
  if (unreadResult.error) throw new Error(unreadResult.error.message);

  const phoneById = new Map((phonesResult.data as { id: string; phone: string }[]).map((p) => [p.id, p.phone]));

  const profileById = new Map(profilesResult.data.map((p) => [p.id, p]));
  // Messages at or before the user's "Delete chat" time don't count for
  // anything in their list: not the preview, not the unread badge.
  const isVisible = (m: { conversation_id: string; created_at: string }) => {
    const clearedAt = clearedAtById.get(m.conversation_id);
    return !clearedAt || new Date(m.created_at).getTime() > new Date(clearedAt).getTime();
  };
  // The newest message is visible exactly when any message after the
  // "Delete chat" time exists, so checking just it is enough.
  const lastMessageByConversation = new Map<string, (typeof rows)[number]["messages"][number]>();
  for (const r of rows) {
    const m = r.messages[0];
    if (m && isVisible(m)) lastMessageByConversation.set(r.id, m);
  }
  const unreadCountByConversation = new Map<string, number>();
  for (const m of unreadResult.data) {
    if (!isVisible(m)) continue;
    unreadCountByConversation.set(m.conversation_id, (unreadCountByConversation.get(m.conversation_id) ?? 0) + 1);
  }
  // Public keys came back in the same batched profile query above — no
  // per-partner round trip needed.
  const publicKeyByOtherId = new Map(profilesResult.data.map((p) => [p.id, p.messaging_public_key ?? null]));

  const hiddenPartnerIds: string[] = [];
  const conversations = await Promise.all(
    rows.map(async (r) => {
      const otherId = r.participant_one_id === me ? r.participant_two_id : r.participant_one_id;
      const profile = profileById.get(otherId);
      if (!profile) return null;
      // Deleted from my list and nothing new since → stays hidden. The
      // person shows under "Start a conversation" instead, for a fresh start.
      if (clearedAtById.has(r.id) && !lastMessageByConversation.has(r.id)) {
        hiddenPartnerIds.push(otherId);
        return null;
      }
      const { messaging_public_key: _messagingPublicKey, ...otherPartyBase } = profile;
      const otherParty = { ...otherPartyBase, phone: phoneById.get(otherId) ?? null };
      const lastMessage = lastMessageByConversation.get(r.id) ?? null;
      const decrypted = lastMessage
        ? await decryptText(lastMessage.content, lastMessage.nonce, publicKeyByOtherId.get(otherId) ?? null)
        : null;
      return {
        id: r.id,
        last_message_at: r.last_message_at,
        pinned_at: pinnedAtById.get(r.id) ?? null,
        otherParty,
        lastMessage: lastMessage && decrypted
          ? {
              content: decrypted.content,
              is_undecryptable: decrypted.undecryptable,
              is_deleted: lastMessage.is_deleted,
              sender_id: lastMessage.sender_id,
              read_at: lastMessage.read_at,
              created_at: lastMessage.created_at,
              attachment_kind: lastMessage.attachment_kind as AttachmentKind | null,
            }
          : null,
        unreadCount: unreadCountByConversation.get(r.id) ?? 0,
      };
    })
  ).then((list) => sortPinnedFirst(list.filter((c): c is ConversationSummary => c !== null)));
  return { conversations, hiddenPartnerIds };
}

/** Finds or creates the 1-to-1 conversation with a connected advocate. */
export async function getOrCreateConversation(otherId: string): Promise<string> {
  const me = await currentUserId();

  const { data: existing, error: existingError } = await supabase
    .from("conversations")
    .select("id")
    .or(
      `and(participant_one_id.eq.${me},participant_two_id.eq.${otherId}),and(participant_one_id.eq.${otherId},participant_two_id.eq.${me})`
    )
    .maybeSingle();
  if (existingError) throw new Error(existingError.message);
  if (existing) return existing.id;

  const { data: created, error: createError } = await supabase
    .from("conversations")
    .insert({ participant_one_id: me, participant_two_id: otherId })
    .select("id")
    .single();
  if (createError) throw new Error(createError.message);
  return created.id;
}

export async function getConversationOtherParty(conversationId: string): Promise<string> {
  const me = await currentUserId();
  const { data, error } = await supabase
    .from("conversations")
    .select("participant_one_id, participant_two_id")
    .eq("id", conversationId)
    .single();
  if (error) throw new Error(error.message);
  return data.participant_one_id === me ? data.participant_two_id : data.participant_one_id;
}

export type AttachmentKind = "image" | "file";

export type Message = {
  id: string;
  conversation_id: string;
  sender_id: string;
  content: string;
  /** True when `content` is an explanatory placeholder (a different key/
   * device decrypted it, or the other person hasn't enabled secure
   * messaging), not the real message — the UI must never treat this as
   * normal chat content. Always false for a message sent from this device. */
  is_undecryptable: boolean;
  is_deleted: boolean;
  read_at: string | null;
  created_at: string;
  edited_at: string | null;
  reply_to_id: string | null;
  attachment_path: string | null;
  attachment_kind: AttachmentKind | null;
  attachment_name: string | null;
  attachment_size: number | null;
  attachment_mime: string | null;
  /** Key of an encrypted attachment, opened from attachment_name; "locked"
   * when it can't be opened on this device; null for an old unencrypted
   * file. Never stored as such: only ever in memory. */
  attachment_key?: { key: string; nonce: string } | "locked" | null;
};

const MESSAGE_COLUMNS =
  "id, conversation_id, sender_id, content, nonce, is_deleted, read_at, created_at, edited_at, reply_to_id, attachment_path, attachment_kind, attachment_name, attachment_size, attachment_mime";

/** When the signed-in user last used "Delete chat" on each of these
 * conversations. Anything sent at or before that time is hidden from them
 * (only them — the other person's chat is untouched). */
export async function getMyClearedAt(conversationIds: string[]): Promise<Map<string, string>> {
  if (!conversationIds.length) return new Map();
  const { data, error } = await supabase.from("conversation_clears").select("conversation_id, cleared_at").in("conversation_id", conversationIds);
  // Fail open: if the lookup fails (or the table isn't there yet), show the
  // chat as before rather than hiding it.
  if (error) return new Map();
  return new Map(data.map((row) => [row.conversation_id, row.cleared_at]));
}

/** When the signed-in user pinned each of these conversations. */
export async function getMyPinnedAt(conversationIds: string[]): Promise<Map<string, string>> {
  if (!conversationIds.length) return new Map();
  const { data, error } = await supabase.from("conversation_pins").select("conversation_id, pinned_at").in("conversation_id", conversationIds);
  // Fail open: no pins rather than no chat list.
  if (error) return new Map();
  return new Map(data.map((row) => [row.conversation_id, row.pinned_at]));
}

/** Pin a chat to the top of the signed-in user's own list, or unpin it. */
export async function setConversationPinned(conversationId: string, pinned: boolean): Promise<void> {
  const me = await currentUserId();
  const { error } = pinned
    ? // Already pinned (e.g. on another device) is fine as it is; pins have no
      // update policy, so a conflicting upsert would fail.
      await supabase.from("conversation_pins").upsert({ user_id: me, conversation_id: conversationId }, { onConflict: "user_id,conversation_id", ignoreDuplicates: true })
    : await supabase.from("conversation_pins").delete().eq("user_id", me).eq("conversation_id", conversationId);
  if (error) throw new Error(error.message);
}

/** When the chat last had activity: its newest visible message, falling
 * back to the conversation's own last_message_at. */
function lastActivityTime(c: ConversationSummary): number {
  return new Date(c.lastMessage?.created_at ?? c.last_message_at).getTime();
}

/** Pinned chats first (most recently pinned on top), then everyone else by
 * their latest message, newest first — so whoever just messaged (or was
 * just messaged) moves to the top. Sorted here from the messages
 * themselves rather than trusting the server's last_message_at alone. */
export function sortPinnedFirst(conversations: ConversationSummary[]): ConversationSummary[] {
  const pinned = conversations.filter((c) => c.pinned_at).sort((a, b) => new Date(b.pinned_at!).getTime() - new Date(a.pinned_at!).getTime());
  const rest = conversations.filter((c) => !c.pinned_at).sort((a, b) => lastActivityTime(b) - lastActivityTime(a));
  return [...pinned, ...rest];
}

/** "Delete chat" from the chat list: hides this conversation and all its
 * messages so far, for the signed-in user only. The server stamps the time
 * (see migration 0083). A later message from either side starts it afresh. */
export async function clearConversationForMe(conversationId: string): Promise<void> {
  const me = await currentUserId();
  const { error } = await supabase
    .from("conversation_clears")
    .upsert({ user_id: me, conversation_id: conversationId }, { onConflict: "user_id,conversation_id" });
  if (error) throw new Error(error.message);
}

export async function listMessages(conversationId: string): Promise<Message[]> {
  const clearedAt = (await getMyClearedAt([conversationId])).get(conversationId);
  let query = supabase.from("messages").select(MESSAGE_COLUMNS).eq("conversation_id", conversationId);
  if (clearedAt) query = query.gt("created_at", clearedAt);
  // The latest 500, shown oldest first: ascending + limit kept the FIRST 500,
  // so a longer chat never showed its new messages when reopened.
  const { data, error } = await query.order("created_at", { ascending: false }).limit(500);
  if (error) throw new Error(error.message);
  const rows = (data as EncryptedMessageRow[]).reverse();
  if (!rows.length) return [];
  const otherPartyPublicKey = await getPublicKey(await getConversationOtherParty(conversationId));
  return Promise.all(rows.map((row) => decryptRow(row, otherPartyPublicKey)));
}

export type Attachment = {
  uri: string;
  name: string;
  mimeType: string;
  size?: number;
  kind: AttachmentKind;
};

/** Uploads only the encrypted file, under a random name (the real name
 * travels sealed in the message). */
async function uploadAttachment(conversationId: string, file: Attachment): Promise<{ path: string; key: string; nonce: string }> {
  // First folder = conversation id: that's what the storage policies check.
  const path = `${conversationId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const { data, key, nonce } = encryptAttachment(new Uint8Array(decode(await fileUriToBase64(file.uri))));
  // The bucket only accepts the listed document/image types, so the
  // ciphertext keeps the file's declared type.
  const { error } = await supabase.storage.from(ATTACHMENT_BUCKET).upload(path, data.buffer as ArrayBuffer, { contentType: file.mimeType });
  if (error) throw new Error(error.message);
  return { path, key, nonce };
}

export async function sendMessage(
  conversationId: string,
  content: string,
  /** id: fixed per queued message, so a retry of a send that did reach the
   * server is recognised instead of creating a duplicate. */
  options: { replyToId?: string | null; attachment?: Attachment | null; id?: string } = {}
): Promise<Message> {
  const me = await currentUserId();
  const attachment = options.attachment ?? null;
  const trimmed = content.trim();

  // Text and attachments are both end-to-end encrypted, so either needs the
  // recipient's key — checked before anything is uploaded.
  const otherPartyPublicKey = await getPublicKey(await getConversationOtherParty(conversationId));
  if (!otherPartyPublicKey) {
    throw new UserFacingError(t("ufe.noSecureMessagingAsk"));
  }
  const upload = attachment ? await uploadAttachment(conversationId, attachment) : null;
  const path = upload?.path ?? null;

  let sealedContent = "";
  let nonce: string | null = null;
  let sealedName: string | null = null;
  try {
    if (trimmed) {
      const sealed = await encryptForRecipient(trimmed, otherPartyPublicKey);
      sealedContent = sealed.content;
      nonce = sealed.nonce;
    }
    if (attachment && upload) {
      sealedName = await sealAttachmentEnvelope({ name: attachment.name, key: upload.key, nonce: upload.nonce }, otherPartyPublicKey);
    }
  } catch (err) {
    if (path) await supabase.storage.from(ATTACHMENT_BUCKET).remove([path]);
    throw err;
  }

  const { data, error } = await supabase
    .from("messages")
    .insert({
      ...(options.id ? { id: options.id } : {}),
      conversation_id: conversationId,
      sender_id: me,
      content: sealedContent,
      nonce,
      reply_to_id: options.replyToId ?? null,
      attachment_path: path,
      attachment_kind: attachment?.kind ?? null,
      attachment_name: sealedName,
      attachment_size: attachment?.size ?? null,
      attachment_mime: attachment?.mimeType ?? null,
    })
    .select(MESSAGE_COLUMNS)
    .single();
  if (error) {
    if (path) await supabase.storage.from(ATTACHMENT_BUCKET).remove([path]);
    // Unique violation on our own id: an earlier attempt was saved but its
    // reply never arrived. That message is the delivered one.
    if (error.code === "23505" && options.id) {
      const { data: existing, error: readError } = await supabase.from("messages").select(MESSAGE_COLUMNS).eq("id", options.id).single();
      if (readError) throw new Error(readError.message);
      return decryptRow(existing as EncryptedMessageRow, otherPartyPublicKey);
    }
    throw new Error(error.message);
  }
  // We already know the plaintext we just sent — no need to decrypt our own message.
  const { nonce: _nonce, ...saved } = data as EncryptedMessageRow;
  return {
    ...saved,
    content: trimmed,
    is_undecryptable: false,
    attachment_name: attachment?.name ?? null,
    attachment_key: upload ? { key: upload.key, nonce: upload.nonce } : null,
  };
}

/** conversationId is needed to look up the recipient's public key to
 * re-encrypt the edited text. */
export async function editMessage(conversationId: string, id: string, content: string): Promise<void> {
  const trimmed = content.trim();
  const otherPartyPublicKey = await getPublicKey(await getConversationOtherParty(conversationId));
  if (!otherPartyPublicKey) throw new UserFacingError(t("ufe.noSecureMessaging"));
  const sealed = await encryptForRecipient(trimmed, otherPartyPublicKey);
  const { error } = await supabase
    .from("messages")
    .update({ content: sealed.content, nonce: sealed.nonce, edited_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

const signedUrlCache = new Map<string, { url: string; expires: number }>();

/** Short-lived signed URL for a stored chat file (the bucket is private). */
async function signedAttachmentUrl(path: string): Promise<string> {
  const cached = signedUrlCache.get(path);
  if (cached && cached.expires > Date.now()) return cached.url;
  const { data, error } = await supabase.storage.from(ATTACHMENT_BUCKET).createSignedUrl(path, 60 * 60);
  if (error) throw new Error(error.message);
  signedUrlCache.set(path, { url: data.signedUrl, expires: Date.now() + 50 * 60 * 1000 });
  return data.signedUrl;
}

const decryptedCache = new Map<string, Promise<string>>();

/** Downloads an encrypted attachment and decrypts it on this device: a
 * file in the app cache on phones, an in-memory blob: URL on the web. */
async function decryptedAttachmentUri(path: string, secret: { key: string; nonce: string }, mime: string | null): Promise<string> {
  const url = await signedAttachmentUrl(path);
  let encrypted: Uint8Array;
  let local: string | null = null;
  if (Platform.OS === "web") {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Download failed (${res.status})`);
    encrypted = new Uint8Array(await res.arrayBuffer());
  } else {
    local = `${FileSystem.cacheDirectory}chat-${path.replace(/\W+/g, "_")}`;
    const res = await FileSystem.downloadAsync(url, local);
    if (res.status !== 200) throw new Error(`Download failed (${res.status})`);
    encrypted = new Uint8Array(decode(await FileSystem.readAsStringAsync(local, { encoding: "base64" })));
  }
  const plain = decryptAttachment(encrypted, secret.key, secret.nonce);
  if (!plain) throw new Error("Attachment couldn't be decrypted");
  if (Platform.OS === "web") return URL.createObjectURL(new Blob([plain.buffer as ArrayBuffer], { type: mime ?? "application/octet-stream" }));
  // Same file, now holding the readable copy (only on this device).
  await FileSystem.writeAsStringAsync(local!, encode(plain.buffer as ArrayBuffer), { encoding: "base64" });
  return local!;
}

/** Deletes the readable copies of chat files kept on this device (and the
 * in-memory links), on sign-out: they stayed in the app's cache after
 * signing out or deleting the account. */
export async function clearChatFiles(): Promise<void> {
  decryptedCache.clear();
  signedUrlCache.clear();
  if (Platform.OS === "web" || !FileSystem.cacheDirectory) return;
  const names = await FileSystem.readDirectoryAsync(FileSystem.cacheDirectory);
  await Promise.all(
    names.filter((n) => n.startsWith("chat-")).map((n) => FileSystem.deleteAsync(`${FileSystem.cacheDirectory}${n}`, { idempotent: true })),
  );
}

/** Where to show or open a chat photo/file. */
export async function getAttachmentUrl(message: Pick<Message, "attachment_path" | "attachment_key" | "attachment_mime">): Promise<string> {
  const { attachment_path: path, attachment_key: secret } = message;
  if (!path) throw new Error("No attachment");
  if (secret === "locked") throw new Error("Attachment can't be opened on this device");
  if (!secret) return signedAttachmentUrl(path); // sent before attachments were encrypted
  let uri = decryptedCache.get(path);
  if (!uri) {
    uri = decryptedAttachmentUri(path, secret, message.attachment_mime);
    decryptedCache.set(path, uri);
    uri.catch(() => decryptedCache.delete(path)); // let a retry download again
  }
  return uri;
}

/** Opens a chat file. A decrypted file on a phone is a local file, which
 * the browser can't open, so it goes to the share sheet ("Open with…"). */
export async function openAttachment(message: Pick<Message, "attachment_path" | "attachment_key" | "attachment_mime">): Promise<void> {
  const uri = await getAttachmentUrl(message);
  if (Platform.OS !== "web" && uri.startsWith("file:")) {
    await Sharing.shareAsync(uri, { mimeType: message.attachment_mime ?? undefined });
    return;
  }
  await Linking.openURL(uri);
}

/** Live updates for one chat: new/edited/read messages from Postgres, plus
 * the other person's typing state over a broadcast channel. */
export function subscribeToConversation(
  conversationId: string,
  handlers: { onUpsert: (message: Message) => void; onTyping: (userId: string, isTyping: boolean) => void }
) {
  // Resolved once and reused for every incoming row on this channel.
  const otherPartyPublicKey = getConversationOtherParty(conversationId).then(getPublicKey);
  // An edit, read receipt or "delete for everyone" on a message from before
  // this user's "Delete chat" must not bring that message back on screen.
  const clearedAt = getMyClearedAt([conversationId]).then((m) => m.get(conversationId) ?? null);

  const channel = supabase
    .channel(`chat:${conversationId}`)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "messages", filter: `conversation_id=eq.${conversationId}` },
      async (payload) => {
        if (payload.new && "id" in payload.new) {
          const row = payload.new as EncryptedMessageRow;
          const cutoff = await clearedAt;
          // Compare as instants: realtime and REST can format timestamps differently.
          if (cutoff && new Date(row.created_at).getTime() <= new Date(cutoff).getTime()) return;
          const decrypted = await decryptRow(row, await otherPartyPublicKey);
          handlers.onUpsert(decrypted);
        }
      }
    )
    .on("broadcast", { event: "typing" }, ({ payload }) => handlers.onTyping(payload.userId, payload.isTyping))
    .subscribe();

  return {
    sendTyping: (userId: string, isTyping: boolean) =>
      channel.send({ type: "broadcast", event: "typing", payload: { userId, isTyping } }),
    unsubscribe: () => {
      supabase.removeChannel(channel);
    },
  };
}

/** Fires whenever a message in one of the caller's own conversations is
 * added or changes, so the chat list can refresh previews, ticks and
 * unread counts live. Scoped with an `in.(...)` filter to just the
 * caller's conversation ids — subscribing to the whole `messages` table
 * with no filter at all (the previous version) meant the realtime server
 * had to evaluate every message anyone on the platform sent against every
 * connected client, which doesn't hold up under real traffic. A
 * conversation started after this subscribes is caught through the
 * user's own new-message notification instead. */
export function subscribeToMyMessages(onChange: () => void) {
  let channel: ReturnType<typeof supabase.channel> | null = null;
  let cancelled = false;

  currentUserId()
    .then((me) =>
      supabase
        .from("conversations")
        .select("id")
        .or(`participant_one_id.eq.${me},participant_two_id.eq.${me}`)
        // Unordered, past 100 chats it watched an arbitrary 100, not the recent ones.
        .order("last_message_at", { ascending: false })
        .limit(100)
        .then(({ data }) => ({ me, data })),
    )
    .then(({ me, data }) => {
      if (cancelled) return;
      channel = supabase.channel(`chat-list:${Math.random().toString(36).slice(2)}`);
      if (data?.length) {
        const ids = data.map((c) => c.id).join(",");
        channel.on("postgres_changes", { event: "*", schema: "public", table: "messages", filter: `conversation_id=in.(${ids})` }, onChange);
      }
      // A first message from someone new (or in an older chat) arrives with
      // its "new message" notification, so the list still updates live.
      // shortcut: not when the user turned notifications off (none are created); they see it on next visit.
      channel
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `recipient_id=eq.${me}` }, (payload) => {
          if ((payload.new as { type?: string }).type === "new_message") onChange();
        })
        .subscribe();
    })
    .catch(() => {});

  return () => {
    cancelled = true;
    if (channel) supabase.removeChannel(channel);
  };
}

export async function markConversationRead(conversationId: string): Promise<void> {
  const me = await currentUserId();
  const { error } = await supabase
    .from("messages")
    .update({ read_at: new Date().toISOString() })
    .eq("conversation_id", conversationId)
    .neq("sender_id", me)
    .is("read_at", null);
  if (error) throw new Error(error.message);
}

/** Delete for everyone: the bubble stays as "This message was deleted" and
 * any photo/file is removed from storage. */
export async function deleteMessage(message: Pick<Message, "id" | "attachment_path">): Promise<void> {
  const { error } = await supabase
    .from("messages")
    .update({
      is_deleted: true,
      content: "[deleted]",
      nonce: null,
      attachment_path: null,
      attachment_kind: null,
      attachment_name: null,
      attachment_size: null,
      attachment_mime: null,
    })
    .eq("id", message.id);
  if (error) throw new Error(error.message);
  if (message.attachment_path) await supabase.storage.from(ATTACHMENT_BUCKET).remove([message.attachment_path]);
}

export type ChatPartner = { id: string; full_name: string; profile_photo_url: string | null; phone: string | null };

/** The other participant's public name, photo and (if connected) phone, for the chat header. */
export async function getChatPartner(conversationId: string): Promise<ChatPartner> {
  const otherId = await getConversationOtherParty(conversationId);
  const [profileResult, phonesResult] = await Promise.all([
    supabase.from("public_advocate_profiles").select("id, full_name, profile_photo_url").eq("id", otherId).maybeSingle(),
    supabase.rpc("connection_phone_numbers", { p_ids: [otherId] }),
  ]);
  if (profileResult.error) throw new Error(profileResult.error.message);
  if (phonesResult.error) throw new Error(phonesResult.error.message);
  const phone = (phonesResult.data as { id: string; phone: string }[] | null)?.[0]?.phone ?? null;
  const base = profileResult.data ?? { id: otherId, full_name: "Advocate", profile_photo_url: null };
  return { ...base, phone };
}
