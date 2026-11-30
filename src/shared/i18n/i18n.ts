import i18next from "./instance";
import { getLanguagePreference, setLanguagePreference } from "./languagePreference";
import type { LanguageCode } from "./languages";

/** Call once at startup to restore the advocate's saved app-language choice
 * (only the language setting itself — which languages are offered still
 * comes from their profile). */
export async function restoreLanguagePreference(): Promise<void> {
  const saved = await getLanguagePreference();
  if (saved) await i18next.changeLanguage(saved);
}

export async function changeAppLanguage(code: LanguageCode): Promise<void> {
  await i18next.changeLanguage(code);
  await setLanguagePreference(code);
}

export function currentLanguageCode(): LanguageCode {
  return (i18next.language as LanguageCode) || "en";
}

export default i18next;
