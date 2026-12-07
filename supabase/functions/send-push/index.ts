// Sends one row of public.notifications to the recipient's phones via the
// Expo push service. Called by the notifications_send_push database trigger
// with { notification_id }.
//
// It needs no caller JWT — it only ever sends a notification that already
// exists, was created in the last few minutes and hasn't been pushed yet
// (claimed atomically via pushed_at), so calling it can't forge content or
// resend old notifications. It does need the shared secret the trigger
// sends (kept in Supabase Vault as `internal_function_secret`), checked
// against this function's own INTERNAL_FUNCTION_SECRET env var — without
// that, anyone who found this URL could at least trigger a real push send
// to whatever notification id they guessed, for free, repeatedly.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { log } from "../_shared/log.ts";

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

  const expectedSecret = Deno.env.get("INTERNAL_FUNCTION_SECRET");
  const providedSecret = req.headers.get("x-internal-secret");
  if (!expectedSecret || !providedSecret || !timingSafeEqual(providedSecret, expectedSecret)) {
    return new Response("Unauthorized", { status: 401 });
  }

  let notificationId: unknown;
  try {
    ({ notification_id: notificationId } = await req.json());
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  if (typeof notificationId !== "string" || !/^[0-9a-f-]{36}$/i.test(notificationId)) {
    return new Response("Bad request", { status: 400 });
  }

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });

  // Claim it: only a fresh, not-yet-pushed notification gets through.
  const since = new Date(Date.now() - 5 * 60 * 1000).toISOString();
  const { data: notification, error } = await admin
    .from("notifications")
    .update({ pushed_at: new Date().toISOString() })
    .eq("id", notificationId)
    .is("pushed_at", null)
    .gte("created_at", since)
    .select("id, recipient_id, type, title, body, data")
    .maybeSingle();
  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500 });
  if (!notification) return Response.json({ skipped: true });

  const { data: tokens } = await admin.from("push_tokens").select("token").eq("user_id", notification.recipient_id);
  if (!tokens?.length) return Response.json({ sent: 0 });

  // Sent as stored, in English (the default language) for every user, by
  // decision — see docs/TASK.md "Deferred by design". Don't translate here.
  const channelId = notification.type === "new_message" ? "messages" : "default";
  const messages = tokens.map(({ token }) => ({
    to: token,
    title: notification.title,
    body: notification.body ?? "",
    data: { ...(notification.data ?? {}), type: notification.type, notification_id: notification.id },
    sound: "default",
    channelId,
    priority: "high",
    // A phone that's off or offline gets it when it reconnects: Firebase
    // holds it this long (the maximum, 28 days) instead of its default.
    ttl: 2_419_200,
  }));

  let res: Response | null = null;
  try {
    res = await fetch(EXPO_PUSH_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(messages),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    // Network error or timeout: handled below with !res.
  }
  if (!res?.ok) {
    // Release the claim so the retry job (0089) sends it again; after 5
    // minutes it stays unpushed, which is the dead-letter list.
    await admin.from("notifications").update({ pushed_at: null }).eq("id", notification.id);
    log("error", "push_send_failed", { notification_id: notification.id, status: res?.status ?? "network" });
    return Response.json({ error: "Push service failed" }, { status: 502 });
  }
  const result = await res.json().catch(() => null);

  // Forget devices Expo says are no longer registered (app removed, etc.).
  const tickets: { status: string; details?: { error?: string } }[] = result?.data ?? [];
  const stale = tickets
    .map((t, i) => (t.status === "error" && t.details?.error === "DeviceNotRegistered" ? tokens[i].token : null))
    .filter((t): t is string => !!t);
  if (stale.length) await admin.from("push_tokens").delete().in("token", stale);
  const otherErrors = tickets.filter((t) => t.status === "error" && t.details?.error !== "DeviceNotRegistered");
  if (otherErrors.length) {
    log("warn", "push_ticket_errors", {
      notification_id: notification.id,
      errors: otherErrors.map((t) => t.details?.error ?? "unknown"),
    });
  }

  return Response.json({ sent: messages.length, removed: stale.length });
});
