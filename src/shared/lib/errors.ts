import { t } from "@/shared/i18n/instance";

/** Thrown with a message that's already written to be read by a user
 * (validation, business rules, e.g. "Message can't be empty"). Everything
 * else — a raw Postgres/Supabase/network error — must never reach the UI
 * verbatim, so it's replaced with GENERIC_ERROR_MESSAGE at display time. */
export class UserFacingError extends Error {}

export const GENERIC_ERROR_MESSAGE = "Something went wrong. This will resolve soon.";

export const NETWORK_ERROR_MESSAGE = "Your network is slow or offline. Check your connection and try again.";

/** Money columns are numeric(12,2): an extra zero past ₹9,99,99,99,999 (₹999 crore) was "Something went wrong". */
export const AMOUNT_TOO_LARGE_MESSAGE = "That amount is too large. Check it and try again.";

/** Every platform words a dropped, refused or timed-out request differently
 * (browsers, iOS, Android, Supabase's own wrappers). Phrases are kept specific
 * so a database error that merely mentions e.g. the "connections" table never
 * counts as a network problem. */
export function isNetworkErrorMessage(message: string): boolean {
  return /network request failed|failed to fetch|fetch failed|load failed|networkerror|request timed out|check your connection|internet connection appears|network connection was lost|could not connect to the server|unable to resolve host|failed to send a request to the edge function|hostname could not be found/i.test(
    message,
  );
}

/** The database's rate-limit triggers (migrations 0055, 0056, 0085) raise
 * messages written for the user, all containing "please wait" or "please
 * slow down" — showing those verbatim tells someone why their post or
 * message didn't go through, instead of a vague "something went wrong". */
export function isRateLimitMessage(message: string): boolean {
  return /please (wait|slow down)/i.test(message);
}

/** Database refusals written for the user (raise exception in SQL): shown
 * as they are, translated by localizeMessage, instead of the generic error. */
const DATABASE_MESSAGES: Record<string, string> = {
  "Messages can only be edited within 15 minutes of sending": "errors.editWindow",
  "Messages can only be deleted for everyone within 24 hours of sending": "errors.deleteWindow",
  "You can't edit messages in this chat": "errors.cantEditChat",
  "This payment is already being recorded — try again in a moment": "errors.paymentInProgress",
  "You already have a pending verification request.": "errors.verificationPending",
};

export function friendlyErrorMessage(err: unknown): string {
  if (err instanceof UserFacingError) return err.message;
  if (err instanceof Error && isRateLimitMessage(err.message)) return err.message;
  if (err instanceof Error && isNetworkErrorMessage(err.message)) return NETWORK_ERROR_MESSAGE;
  if (err instanceof Error && /numeric field overflow/i.test(err.message)) return AMOUNT_TOO_LARGE_MESSAGE;
  if (err instanceof Error && DATABASE_MESSAGES[err.message]) return err.message;
  return GENERIC_ERROR_MESSAGE;
}

/** " (ERR_…)" for a native module error's code, else "". For alert titles of
 * device-only failures (PDF, sharing): the code names the cause without
 * exposing any data, so a report like "Couldn't create PDF (ERR_X)" is
 * diagnosable. */
export function errorCodeSuffix(err: unknown): string {
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === "string" && /^[A-Z][A-Z0-9_]+$/.test(code) ? ` (${code})` : "";
}

/** Supabase Auth failures the user can act on, by error code. */
const AUTH_MESSAGES: Record<string, string> = {
  invalid_credentials: "Incorrect email or password.",
  email_not_confirmed: "Please confirm your email first. Check your inbox for the link.",
  user_already_exists: "An account with this email already exists. Please sign in instead.",
  email_exists: "An account with this email already exists. Please sign in instead.",
  email_address_invalid: "Enter a valid email address.",
  same_password: "Choose a password that's different from your current one.",
  over_request_rate_limit: "Too many attempts. Please wait a few minutes and try again.",
  over_email_send_rate_limit: "Too many emails requested. Please wait a few minutes and try again.",
  user_banned: "This account has been disabled. Please contact support.",
  signup_disabled: "Sign-up isn't available right now.",
  otp_expired: "That code is wrong or has expired. Request a new one.",
  sms_send_failed: "The code couldn't be sent. Please try again in a few minutes.",
  over_sms_send_rate_limit: "Too many codes requested. Please wait a few minutes and try again.",
  phone_exists: "This number is already used by another account.",
  phone_provider_disabled: "Mobile sign-in isn't available yet.",
  session_not_found: "Your session has ended. Please sign in again.",
  session_expired: "Your session has ended. Please sign in again.",
};

/** What to show for a Supabase Auth error; null when there was none. */
export function authErrorMessage(error: { message: string; code?: string; name?: string } | null): string | null {
  if (!error) return null;
  // Says which rule the password missed, so it's worth showing as it is.
  if (error.code === "weak_password") return error.message;
  if (error.code && AUTH_MESSAGES[error.code]) return AUTH_MESSAGES[error.code];
  if (error.name === "AuthRetryableFetchError" || isNetworkErrorMessage(error.message)) return NETWORK_ERROR_MESSAGE;
  return GENERIC_ERROR_MESSAGE;
}

/** The keys of the fixed messages above. They stay English inside the app
 * (code compares them, e.g. `error === NETWORK_ERROR_MESSAGE`) and are
 * translated only where they're shown, by localizeMessage. */
export const MESSAGE_KEYS: Record<string, string> = {
  [GENERIC_ERROR_MESSAGE]: "errors.generic",
  [NETWORK_ERROR_MESSAGE]: "errors.network",
  [AMOUNT_TOO_LARGE_MESSAGE]: "errors.amountTooLarge",
  ...DATABASE_MESSAGES,
  [AUTH_MESSAGES.invalid_credentials]: "auth.invalidCredentials",
  [AUTH_MESSAGES.email_not_confirmed]: "auth.emailNotConfirmed",
  [AUTH_MESSAGES.user_already_exists]: "auth.alreadyExists",
  [AUTH_MESSAGES.email_address_invalid]: "auth.invalidEmail",
  [AUTH_MESSAGES.same_password]: "auth.samePassword",
  [AUTH_MESSAGES.over_request_rate_limit]: "auth.tooManyAttempts",
  [AUTH_MESSAGES.over_email_send_rate_limit]: "auth.tooManyEmails",
  [AUTH_MESSAGES.user_banned]: "auth.banned",
  [AUTH_MESSAGES.signup_disabled]: "auth.signupDisabled",
  [AUTH_MESSAGES.otp_expired]: "auth.codeExpired",
  [AUTH_MESSAGES.sms_send_failed]: "auth.smsFailed",
  [AUTH_MESSAGES.over_sms_send_rate_limit]: "auth.tooManyCodes",
  [AUTH_MESSAGES.phone_exists]: "auth.phoneExists",
  [AUTH_MESSAGES.phone_provider_disabled]: "auth.phoneDisabled",
  [AUTH_MESSAGES.session_not_found]: "auth.sessionEnded",
};

/** Fixed English validation messages (zod schemas, validation.ts): kept in
 * English at the source, translated where shown like the ones above. */
export const VALIDATION_KEYS: Record<string, string> = {
  "Enter your full name": "valid.fullName",
  "Enter a valid email address": "valid.email",
  "Password must be at least 8 characters": "valid.password8",
  "Include at least one uppercase letter": "valid.uppercase",
  "Include at least one number": "valid.number",
  "Enter your password": "valid.password",
  "Enter your current password": "valid.currentPassword",
  "Passwords don't match": "valid.noMatch",
  "That's not your current password.": "valid.wrongCurrent",
  "Sign-in didn't go through. Please try again.": "valid.signInFailed",
  "Sign-in didn't return a code. Please try again.": "valid.noCode",
  "Enter a valid 10-digit Indian mobile number starting with 6, 7, 8 or 9": "valid.mobile",
  "Use the format STATE/NUMBER/YEAR, e.g. MAH/1234/2015": "valid.enrolment",
  "Use a CNR (16-character code) or NUMBER/YEAR, e.g. W.P.(C) 1234/2025 or DLST010012342024": "valid.caseNumber",
  "Enter a valid 15-character GSTIN, e.g. 27AAAAA0000A1Z5": "valid.gstin",
  "Enter a valid 10-character PAN, e.g. ABCDE1234F": "valid.pan",
  "Enter a valid UPI ID, e.g. yourname@okaxis": "valid.upi",
  // Expired / used email link (lib/authDeepLink.ts).
  "That link has expired or already been used. Please request a new one.": "auth.linkExpired",
  // App lock rules (applock/rules.ts) a user can actually hit.
  "Avoid a PIN of one repeated digit": "valid.pinRepeated",
  "Avoid a simple sequence like 123456": "valid.pinSequence",
  "Connect at least 4 dots": "lock.connect4",
  // Saved Face ID / fingerprint login (biometric/biometric.ts).
  "Log in with your password first.": "misc.passwordFirst",
  "Your saved login has expired. Please log in with your password.": "misc.savedLoginExpired",
};

/** A fixed message (above, or a form validation message) in the app
 * language; any other text as it is. */
export function localizeMessage(message: string): string {
  const key = MESSAGE_KEYS[message] ?? VALIDATION_KEYS[message];
  return key ? t(key) : message;
}
