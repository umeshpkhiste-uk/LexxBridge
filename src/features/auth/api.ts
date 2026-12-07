import { onPasswordSignIn } from "@/features/biometric/biometric";
import { CURRENT_POLICY_VERSION, SIGNUP_CONSENT_METADATA_KEY } from "@/features/legal/consent";
import { clearDeviceNotifications, unregisterPushToken } from "@/features/notifications/device";
import { Platform } from "react-native";
import { authErrorMessage } from "@/shared/lib/errors";
import { supabase } from "@/shared/lib/supabase";

export type AuthResult = { error: string | null };

/** Where email links (confirm sign-up, reset password) send people back to:
 * the app on phones, or the site they signed up on in a browser. */
function authRedirect(path: "verify-email" | "reset-password"): string {
  if (Platform.OS === "web" && typeof window !== "undefined") return `${window.location.origin}/${path}`;
  // The reset email is often opened on a computer, where a lexxbridge://
  // link can't open anything (it left a blank Gmail redirect page). The web
  // reset screen works on any device; the user then signs in on the phone.
  if (path === "reset-password") return "https://lexxbridge.app/reset-password";
  return `lexxbridge://${path}`;
}

export async function signUpWithEmail(params: {
  fullName: string;
  email: string;
  password: string;
}): Promise<AuthResult> {
  const { fullName, email, password } = params;
  const { error } = await supabase.auth.signUp({
    email: email.trim().toLowerCase(),
    password,
    options: {
      // The sign-up form's consent box is required to submit, so this
      // records which policy version was agreed to; it's copied into
      // user_consents on first sign-in (no session exists before that).
      data: { full_name: fullName.trim(), [SIGNUP_CONSENT_METADATA_KEY]: CURRENT_POLICY_VERSION },
      // Without this, Supabase falls back to the project's Site URL, which
      // has nothing to do with this app (see docs/BACKEND_SETUP.md).
      emailRedirectTo: authRedirect("verify-email"),
    },
  });
  return { error: authErrorMessage(error) };
}

export async function signInWithEmail(params: { email: string; password: string }): Promise<AuthResult> {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: params.email.trim().toLowerCase(),
    password: params.password,
  });
  if (data.user) await onPasswordSignIn(data.user.id);
  return { error: authErrorMessage(error) };
}

/** "global" (default) ends every session, e.g. after a password change;
 * "local" only this device's, like a normal log out. */
export async function signOut(scope: "global" | "local" = "global"): Promise<AuthResult> {
  // Stop this phone's pushes and reminders for the account while still signed in.
  await unregisterPushToken().catch(() => {});
  await clearDeviceNotifications().catch(() => {});
  const { error } = await supabase.auth.signOut({ scope });
  return { error: authErrorMessage(error) };
}

/** Revokes every session's refresh token except this one — the self-service
 * "I think someone else is signed in" action, and also run automatically
 * after a password change (see updatePassword below). A revoked refresh
 * token can no longer renew a session, but an already-issued access token
 * on another device stays valid until it expires on its own (Supabase's
 * default JWT lifetime is 1 hour) — there's no way to invalidate an
 * already-issued access token from the client. The app closes that gap
 * itself: AuthProvider re-checks the session every minute and on focus, and
 * a revoked device drops to the sign-in screen. */
export async function signOutOtherSessions(): Promise<AuthResult> {
  const { error } = await supabase.auth.signOut({ scope: "others" });
  return { error: authErrorMessage(error) };
}

export async function requestPasswordReset(email: string): Promise<AuthResult> {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
    redirectTo: authRedirect("reset-password"),
  });
  return { error: authErrorMessage(error) };
}

export async function updatePassword(newPassword: string): Promise<AuthResult> {
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) return { error: authErrorMessage(error) };
  // If a hacked password is being changed to lock an intruder out, their
  // existing session shouldn't just sit there — revoke every other
  // session's refresh token so none of them can keep renewing.
  await signOutOtherSessions();
  return { error: null };
}

/** Re-authenticates with the account's current password to confirm "this is
 * really you" before an in-app password change — unlike signInWithEmail,
 * this has none of the biometric-login side effects of a normal sign-in. */
export async function verifyCurrentPassword(email: string, password: string): Promise<AuthResult> {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
  return { error: authErrorMessage(error) };
}
