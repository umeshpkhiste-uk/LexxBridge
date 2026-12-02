import { Platform, useColorScheme } from "react-native";
import { useThemePreference } from "./themePreference";

// Ink navy on warm paper neutrals — a document/chambers feel rather than
// the cool blue-grey of a stock UI kit.
const palette = {
  ink900: "#14181F",
  ink800: "#171B22",
  ink500: "#5C6370",
  line: "#DEDBD3",
  paper100: "#F0EEE8",
  paper50: "#F7F6F2",
  white: "#FFFFFF",
  brand: "#1C2E4A",
  brandDark: "#122036",
  gold: "#83663A", // darkened from #9C7A45 for WCAG AA text contrast (4.6:1)
  success: "#1E6B45",
  danger: "#A8322A",
  warning: "#8A5A0B",
};

export const lightColors = {
  background: palette.paper50,
  surface: palette.white,
  surfaceAlt: palette.paper100,
  border: palette.line,
  textPrimary: palette.ink900,
  textSecondary: palette.ink500,
  textInverse: palette.white,
  brand: palette.brand,
  /** Button / badge fills (white text on top). Same as brand in light mode. */
  brandFill: palette.brand,
  brandPressed: palette.brandDark,
  accent: palette.gold,
  success: palette.success,
  danger: palette.danger,
  warning: palette.warning,
};

export const darkColors = {
  background: "#0F1216",
  surface: palette.ink800,
  surfaceAlt: "#1F242C",
  border: "#2B313B",
  textPrimary: "#ECECEA",
  textSecondary: "#9BA1AB",
  textInverse: palette.white,
  // Text/icons need a lighter blue on dark surfaces (4.6:1), but white button
  // labels need a darker one (6:1), so dark mode splits brand from brandFill.
  brand: "#668EC2",
  brandFill: "#3D6599",
  brandPressed: "#4E78AE",
  accent: "#B8955C",
  success: "#4CA373",
  danger: "#E0675E",
  warning: "#D4A04A",
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
};

// Tight corners read as a professional tool; large ones as a consumer app.
export const radius = {
  sm: 6,
  md: 8,
  lg: 10,
  pill: 999,
};

// System serifs (no font download): Georgia on iOS/web, Noto Serif on Android.
const serif = Platform.select({ ios: "Georgia", android: "serif", default: "Georgia, 'Times New Roman', serif" });

export const typography = {
  display: { fontFamily: serif, fontSize: 28, fontWeight: "700" as const, lineHeight: 34 },
  title: { fontFamily: serif, fontSize: 22, fontWeight: "700" as const, lineHeight: 28 },
  subtitle: { fontSize: 17, fontWeight: "600" as const, lineHeight: 22 },
  body: { fontSize: 15, fontWeight: "400" as const, lineHeight: 22 },
  bodyStrong: { fontSize: 15, fontWeight: "600" as const, lineHeight: 22 },
  caption: { fontSize: 13, fontWeight: "400" as const, lineHeight: 18 },
  label: { fontSize: 13, fontWeight: "500" as const, lineHeight: 16, letterSpacing: 0.1 },
};

export function useTheme() {
  const system = useColorScheme();
  const preference = useThemePreference();
  const scheme = preference === "system" ? system : preference;
  const colors = scheme === "dark" ? darkColors : lightColors;
  return { colors, spacing, radius, typography, scheme: scheme ?? "light" };
}
