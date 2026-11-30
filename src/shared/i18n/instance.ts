// i18next's default export re-exposes its own instance methods as named
// exports too (for module-splitting setups this app doesn't use); calling
// them on the default import, as the library's own docs show, is intentional.
/* eslint-disable import/no-named-as-default-member */
import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import bn from "./resources/bn.json";
import en from "./resources/en.json";
import gu from "./resources/gu.json";
import hi from "./resources/hi.json";
import kn from "./resources/kn.json";
import ml from "./resources/ml.json";
import mr from "./resources/mr.json";
import pa from "./resources/pa.json";
import ta from "./resources/ta.json";
import te from "./resources/te.json";

// The initialised instance alone, with no storage: plain helpers (dates,
// alerts) import this, so they and their tests don't pull in AsyncStorage.
i18next.use(initReactI18next).init({
  compatibilityJSON: "v4",
  resources: {
    en: { translation: en },
    hi: { translation: hi },
    mr: { translation: mr },
    gu: { translation: gu },
    ta: { translation: ta },
    te: { translation: te },
    kn: { translation: kn },
    bn: { translation: bn },
    ml: { translation: ml },
    pa: { translation: pa },
  },
  lng: "en",
  fallbackLng: "en",
  interpolation: { escapeValue: false },
});

/** For text outside React components (alerts, helpers). Inside a component
 * use useTranslation(), so it re-renders when the language changes. */
export const t = i18next.t.bind(i18next);

/** Locale for dates, times and numbers in the app language ("hi-IN"), with
 * Western digits: Marathi would otherwise default to Devanagari numerals,
 * which reads badly next to case numbers and amounts. */
export function dateLocale(): string {
  return `${i18next.language || "en"}-IN-u-nu-latn`;
}

export default i18next;
