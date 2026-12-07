// Security-sensitive account-change notices (password/email/phone changed)
// that Supabase Auth has no email-template slot for — it only emails for
// the *request* to change something, never for the change completing.
// Called only by the three database triggers in
// supabase/migrations/0051_account_change_notices.sql / 0054 (net.http_post,
// no caller JWT, since this is never invoked by the client). Instead, the
// trigger proves it's really us by sending the shared secret kept in
// Supabase Vault (`internal_function_secret`) — this function checks it
// against the same value set as its own INTERNAL_FUNCTION_SECRET env
// var. Without this, anyone who found this function's URL could call it
// directly to send a LexxBridge-branded "security notice" email to any
// address of their choosing.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const RESEND_API_URL = "https://api.resend.com/emails";
/** admin_alert always goes here — never to an address taken from the request. */
const ADMIN_EMAIL = "deepomeshcreation@gmail.com";

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function isEmail(value: unknown): value is string {
  return typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function escapeHtml(value: string): string {
  const map: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return value.replace(/[&<>"']/g, (c) => map[c]);
}

function brandWrap(title: string, bodyHtml: string): string {
  return `<div style="background-color:#F8FAFC;padding:32px 16px;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" style="max-width:480px;margin:0 auto;background-color:#FFFFFF;border-radius:12px;overflow:hidden;">
    <tr>
      <td style="background-color:#1E3A5F;padding:24px 32px;">
        <span style="color:#FFFFFF;font-size:20px;font-weight:700;letter-spacing:0.3px;">LexxBridge</span>
      </td>
    </tr>
    <tr>
      <td style="padding:32px;">
        <h1 style="margin:0 0 16px;color:#0F172A;font-size:20px;">${title}</h1>
        ${bodyHtml}
      </td>
    </tr>
  </table>
</div>`;
}

const SECURITY_NOTICE =
  '<p style="margin:0 0 24px;color:#B3261E;font-size:14px;line-height:1.5;background-color:#FEF2F2;border-radius:8px;padding:14px 16px;">' +
  // Said "contact us" with no way to: same address as the Privacy Policy (legalContent.ts SUPPORT_EMAIL).
  'If this wasn\'t you, your account may be compromised — reset your password at <a href="https://lexxbridge.app/forgot-password" style="color:#B3261E;">lexxbridge.app</a> and write to <a href="mailto:support@lexxbridge.app" style="color:#B3261E;">support@lexxbridge.app</a> immediately so we can help secure it.</p>' +
  '<p style="margin:0;color:#64748B;font-size:13px;line-height:1.5;">If you made this change yourself, no action is needed.</p>';

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

  const expectedSecret = Deno.env.get("INTERNAL_FUNCTION_SECRET");
  const providedSecret = req.headers.get("x-internal-secret");
  if (!expectedSecret || !providedSecret || !timingSafeEqual(providedSecret, expectedSecret)) {
    return new Response("Unauthorized", { status: 401 });
  }

  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  if (typeof payload !== "object" || payload === null) return new Response("Bad request", { status: 400 });
  const body = payload as Record<string, unknown>;

  let subject: string;
  let html: string;
  let to: string;

  // New verification request / report (migration 0090), so the admin
  // doesn't have to check the Admin screen every day.
  if (body.type === "admin_alert") {
    if (typeof body.subject !== "string" || typeof body.text !== "string") return new Response("Bad request", { status: 400 });
    to = ADMIN_EMAIL;
    subject = `[LexxBridge admin] ${body.subject.slice(0, 150)}`;
    html = brandWrap(
      escapeHtml(body.subject.slice(0, 150)),
      `<p style="margin:0 0 24px;color:#334155;font-size:15px;line-height:1.5;white-space:pre-line;">${escapeHtml(body.text.slice(0, 4000))}</p>` +
        '<p style="margin:0;color:#64748B;font-size:13px;line-height:1.5;">Review it at <a href="https://lexxbridge.app/admin">lexxbridge.app/admin</a>.</p>',
    );
  } else if (!isEmail(body.email)) {
    return new Response("Bad request", { status: 400 });
  } else if (body.type === "password_changed") {
    to = body.email;
    subject = "Your LexxBridge password was changed";
    html = brandWrap(
      "Your password was changed",
      `<p style="margin:0 0 24px;color:#334155;font-size:15px;line-height:1.5;">This is a confirmation that the password for your LexxBridge account (<strong>${escapeHtml(body.email)}</strong>) was just changed.</p>${SECURITY_NOTICE}`,
    );
  } else if (body.type === "email_changed" && isEmail(body.old_email) && isEmail(body.new_email)) {
    to = body.email;
    subject = "Your LexxBridge email address was changed";
    html = brandWrap(
      "Your email address was changed",
      `<p style="margin:0 0 24px;color:#334155;font-size:15px;line-height:1.5;">This is a confirmation that the email on your LexxBridge account was changed from <strong>${escapeHtml(body.old_email)}</strong> to <strong>${escapeHtml(body.new_email)}</strong>.</p>${SECURITY_NOTICE}`,
    );
  } else if (body.type === "phone_changed" && typeof body.old_phone === "string" && typeof body.new_phone === "string") {
    to = body.email;
    subject = "Your LexxBridge phone number was changed";
    html = brandWrap(
      "Your phone number was changed",
      `<p style="margin:0 0 24px;color:#334155;font-size:15px;line-height:1.5;">This is a confirmation that the phone number on your LexxBridge account was changed from <strong>${escapeHtml(body.old_phone)}</strong> to <strong>${escapeHtml(body.new_phone)}</strong>.</p>${SECURITY_NOTICE}`,
    );
  } else {
    return new Response("Bad request", { status: 400 });
  }

  const resendKey = Deno.env.get("RESEND_API_KEY");
  if (!resendKey) return new Response(JSON.stringify({ error: "Email service not configured" }), { status: 500 });

  const send = (from: string) =>
    fetch(RESEND_API_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [to], subject, html }),
    });
  // Resend's test sender (onboarding@resend.dev) only delivers to the Resend
  // account owner, so user notices must come from our own verified domain.
  // 403 = domain not verified: fall back so admin alerts still get through.
  let res = await send("LexxBridge <notifications@lexxbridge.app>");
  if (res.status === 403) res = await send("LexxBridge <onboarding@resend.dev>");

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    return new Response(JSON.stringify({ error: `Failed to send: ${errText}` }), { status: 502 });
  }

  return Response.json({ sent: true });
});
