import { Platform } from "react-native";

/** A phone's browser, opened from an email link: it should hand over to the app, not carry on in the browser. */
export const isMobileWeb =
  Platform.OS === "web" && typeof navigator !== "undefined" && /Android|iPhone|iPad/i.test(navigator.userAgent);

export function openApp() {
  // Android: the intent link opens the installed app, or its Play Store page if it isn't installed.
  window.location.href = /Android/i.test(navigator.userAgent)
    ? "intent://#Intent;scheme=lexxbridge;package=com.lexxbridge.app;end"
    : "lexxbridge://";
}
