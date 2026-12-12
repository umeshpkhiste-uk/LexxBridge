import * as Linking from "expo-linking";
import { Platform } from "react-native";
import { authErrorMessage, NETWORK_ERROR_MESSAGE } from "./errors";
import { supabase } from "./supabase";

const EXPIRED = "That link has expired or already been used. Please request a new one.";

/** Offline isn't an expired link: the token is only used up once the server
 * accepts it, so the same link works again when back online. */
const linkFailure = (error: Parameters<typeof authErrorMessage>[0]) =>
  authErrorMessage(error) === NETWORK_ERROR_MESSAGE ? NETWORK_ERROR_MESSAGE : EXPIRED;

/**
 * Both the email-confirmation link (sign-up) and the password-reset link
 * redirect back into the app as `lexxbridge://<path>?code=...` (PKCE).
 * Clicking the link only verifies the token server-side; it does NOT log the
 * device in by itself — supabase-js needs the `code` exchanged for a real
 * session, which normally happens automatically via detectSessionInUrl on
 * web, but has no native equivalent. This does that exchange manually.
 *
 * Safe to call with any URL, including ones with no `code` param (e.g. a
 * plain cold start) — those are silently ignored (returns null).
 *
 * Returns a user-facing message when the exchange fails (expired/already-
 * used link, wrong browser/profile for a web PKCE code, etc.) so the caller
 * can show it — previously this only logged a console warning, which left
 * the user looking at the sign-in screen with no idea why the link they
 * just clicked "did nothing".
 */
export async function consumeAuthDeepLink(url: string | null): Promise<string | null> {
  if (!url) return null;

  const { path, queryParams } = Linking.parse(url);
  // A sign-up confirmation link opened in a browser: confirm the email, but
  // never sign the browser in — the account is used in the app, and the
  // verify-email screen says so.
  const browserConfirm = Platform.OS === "web" && path === "verify-email";

  // Supabase redirects here with ?error_code=otp_expired (etc.) when the
  // token was already used or expired — say so instead of showing nothing.
  if (typeof queryParams?.error_code === "string" || typeof queryParams?.error === "string") {
    return EXPIRED;
  }

  // Password-reset email links point straight at the app with
  // ?token_hash=...&type=recovery (see the "Reset Password" email template).
  // Unlike a PKCE `code`, this verifies in any browser or device — not only
  // the one that requested the reset — and nothing on the way (Gmail's link
  // redirect, a mail scanner prefetching supabase.co) can burn the token,
  // because it is only consumed by this call.
  const tokenHash = queryParams?.token_hash;
  const type = queryParams?.type;
  if (typeof tokenHash === "string" && (type === "recovery" || type === "email" || type === "signup")) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (error) {
      console.warn("Failed to verify auth deep link token:", error.message);
      return linkFailure(error);
    }
    if (browserConfirm) await supabase.auth.signOut({ scope: "local" });
    return null;
  }

  // The server already confirmed the email before redirecting here with a
  // code; exchanging it would only sign the browser in (and fails anyway
  // when the sign-up started on another device).
  if (browserConfirm) return null;

  const code = queryParams?.code;
  if (typeof code !== "string") return null;

  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    console.warn("Failed to exchange auth deep link code for a session:", error.message);
    return linkFailure(error);
  }
  return null;
}
