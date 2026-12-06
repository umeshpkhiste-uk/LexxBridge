export type LanguageCode = "en" | "hi" | "mr" | "gu" | "ta" | "te" | "kn" | "bn" | "ml" | "pa";

/** The languages the app has translations for. Also doubles as the
 * suggestion list an advocate picks from when listing the languages they
 * speak on their profile (features/profile/ProfileEditForm.tsx) — the
 * in-app Language setting only ever offers languages from that list that
 * also appear on the signed-in advocate's own profile.
 * `native` is the name in its own script, shown in the Language setting so
 * someone who can't read English can still find theirs. */
export const SUPPORTED_LANGUAGES: { code: LanguageCode; name: string; native: string }[] = [
  { code: "en", name: "English", native: "English" },
  { code: "hi", name: "Hindi", native: "हिन्दी" },
  { code: "mr", name: "Marathi", native: "मराठी" },
  { code: "gu", name: "Gujarati", native: "ગુજરાતી" },
  { code: "ta", name: "Tamil", native: "தமிழ்" },
  { code: "te", name: "Telugu", native: "తెలుగు" },
  { code: "kn", name: "Kannada", native: "ಕನ್ನಡ" },
  { code: "bn", name: "Bengali", native: "বাংলা" },
  { code: "ml", name: "Malayalam", native: "മലയാളം" },
  { code: "pa", name: "Punjabi", native: "ਪੰਜਾਬੀ" },
];

/** Languages the app is fully translated into: the only ones the Language
 * setting offers or the app follows (the others translate only a few labels,
 * so choosing one left the app almost all English). */
export const APP_LANGUAGES: LanguageCode[] = ["en", "hi", "mr"];

export function codeForLanguageName(name: string): LanguageCode | null {
  const needle = name.trim().toLowerCase();
  return SUPPORTED_LANGUAGES.find((l) => l.name.toLowerCase() === needle)?.code ?? null;
}

export function nameForLanguageCode(code: string): string {
  // In its own script (मराठी): the row is read by someone using that language.
  return SUPPORTED_LANGUAGES.find((l) => l.code === code)?.native ?? "English";
}
