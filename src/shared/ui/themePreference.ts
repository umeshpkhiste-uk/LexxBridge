import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";
import { Appearance, Platform } from "react-native";

export type ThemePreference = "system" | "light" | "dark";

const STORAGE_KEY = "theme.preference";

export const themePreferenceLabel: Record<ThemePreference, string> = {
  system: "System default",
  light: "Light",
  dark: "Dark",
};

let current: ThemePreference = "system";
const listeners = new Set<() => void>();

/** The advocate's choice, live — useTheme() reads it, so every screen
 * re-renders when it changes, on the web as well as on phones. */
export function useThemePreference(): ThemePreference {
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    () => current,
    () => current,
  );
}

function apply(preference: ThemePreference) {
  current = preference;
  listeners.forEach((l) => l());
  // Phones: also tell the OS, so native pickers and alerts match. (Not
  // available on the web, where the store above is all that's needed.)
  if (Platform.OS !== "web") Appearance.setColorScheme(preference === "system" ? "unspecified" : preference);
  // Web: browser scrollbars and form controls follow the choice too.
  else if (typeof document !== "undefined") document.documentElement.style.colorScheme = preference === "system" ? "" : preference;
}

export async function getThemePreference(): Promise<ThemePreference> {
  try {
    const stored = await AsyncStorage.getItem(STORAGE_KEY);
    return stored === "light" || stored === "dark" ? stored : "system";
  } catch {
    return "system";
  }
}

export async function setThemePreference(preference: ThemePreference): Promise<void> {
  apply(preference);
  try {
    await AsyncStorage.setItem(STORAGE_KEY, preference);
  } catch {
    // Non-critical: the choice still applies for this session.
  }
}

/** Call once at startup to restore the saved choice. */
export async function restoreThemePreference(): Promise<void> {
  apply(await getThemePreference());
}
