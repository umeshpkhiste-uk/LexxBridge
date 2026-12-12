/**
 * "Something was saved" signal. The Supabase fetch wrapper calls
 * notifyDataChanged() after every successful write, and screens reload
 * through useReloadOnChange — so a change made in a menu, sheet or popup
 * shows up everywhere on screen at once, not only after leaving and coming back.
 */

type Listener = () => void;

const listeners = new Set<Listener>();
let timer: ReturnType<typeof setTimeout> | null = null;

// A save is often several writes (a payment plus its case's fee): one reload for the lot.
const BATCH_MS = 300;

export function notifyDataChanged() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    listeners.forEach((listener) => listener());
  }, BATCH_MS);
}

export function subscribeDataChanged(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// Writes that must not reload every screen: chat traffic (each sent message
// and read tick), notification read marks (the list marks them read when
// opened, which would reload it again) and device bookkeeping.
const QUIET_TABLES = new Set(["messages", "notifications", "push_tokens", "messaging_key_backups", "user_consents"]);

// RPCs are POST even when they only read, so only these count as saves.
const WRITE_RPCS = new Set(["record_partial_payment", "submit_verification_request", "admin_set_verification_status", "admin_set_report_status"]);

/** True for a database request that changes data the screens show. */
export function isDataWrite(url: string, method: string | undefined): boolean {
  const verb = (method ?? "GET").toUpperCase();
  if (verb === "GET" || verb === "HEAD") return false;
  const match = url.match(/\/rest\/v1\/(rpc\/)?([a-z_]+)/);
  if (!match) return false;
  return match[1] ? WRITE_RPCS.has(match[2]) : !QUIET_TABLES.has(match[2]);
}
