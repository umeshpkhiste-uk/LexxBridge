import i18next from "./instance";
import { getLanguagePreference, setLanguagePreference } from "./languagePreference";
import { APP_LANGUAGES, type LanguageCode } from "./languages";

/** Call once at startup to restore the advocate's saved app-language choice
 * (only the language setting itself — which languages are offered still
 * comes from their profile). */
export async function restoreLanguagePreference(): Promise<void> {
  const saved = await getLanguagePreference();
  if (saved && APP_LANGUAGES.includes(saved as LanguageCode)) await i18next.changeLanguage(saved);
  else {
    // No choice yet (e.g. the sign-in screen on a new install): follow the
    // phone's language, for the languages the app is translated into.
    const device = Intl.DateTimeFormat().resolvedOptions().locale.split("-")[0];
    if (APP_LANGUAGES.includes(device as LanguageCode)) await i18next.changeLanguage(device);
  }
}

export async function changeAppLanguage(code: LanguageCode): Promise<void> {
  await i18next.changeLanguage(code);
  await setLanguagePreference(code);
}

export function currentLanguageCode(): LanguageCode {
  return (i18next.language as LanguageCode) || "en";
}

export default i18next;
