import Ionicons from "@expo/vector-icons/Ionicons";
import Constants from "expo-constants";
import * as WebBrowser from "expo-web-browser";
import { ScrollView, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { SettingsGroup, SettingsRow } from "@/shared/ui/SettingsGroup";
import { AppLogo } from "@/shared/ui/AppLogo";
import { useTheme } from "@/shared/ui/theme";

const FEATURES: { icon: keyof typeof Ionicons.glyphMap; text: string }[] = [
  { icon: "briefcase-outline", text: "about.f1" },
  { icon: "calendar-outline", text: "about.f2" },
  { icon: "cash-outline", text: "about.f3" },
  { icon: "people-outline", text: "about.f4" },
  { icon: "lock-closed-outline", text: "about.f5" },
];

export default function AboutScreen() {
  const { colors, spacing, typography } = useTheme();
  const { t } = useTranslation();
  const version = Constants.expoConfig?.version ?? "1.0.0";

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ padding: spacing.md, gap: spacing.lg, paddingBottom: spacing.xxl }}
    >
      <View style={{ alignItems: "center", paddingVertical: spacing.lg }}>
        <AppLogo size={96} />
        <Text style={[typography.title, { color: colors.textPrimary, marginTop: spacing.md }]}>LexxBridge</Text>
        <Text style={[typography.caption, { color: colors.textSecondary, marginTop: spacing.xs }]}>Version {version}</Text>
        <Text
          style={[typography.body, { color: colors.textSecondary, textAlign: "center", marginTop: spacing.md, paddingHorizontal: spacing.lg }]}
        >
          {t("about.tagline")}
        </Text>
      </View>

      <SettingsGroup title={t("about.whatYouCanDo")}>
        {FEATURES.map((f) => (
          <SettingsRow key={f.text} icon={f.icon} label={t(f.text)} />
        ))}
      </SettingsGroup>

      <SettingsGroup>
        {/* MIT / BSD / Apache require shipping their notices (scripts/third-party-notices.mjs). */}
        <SettingsRow icon="document-text-outline" label={t("about.licenses")} onPress={() => WebBrowser.openBrowserAsync("https://lexxbridge.com/licenses.txt")} />
      </SettingsGroup>

      <Text style={[typography.caption, { color: colors.textSecondary, textAlign: "center" }]}>
        © {new Date().getFullYear()} LexxBridge. All rights reserved.
      </Text>
    </ScrollView>
  );
}
