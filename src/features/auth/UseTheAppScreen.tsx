import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { openApp } from "@/shared/lib/openApp";
import { AppLogo } from "@/shared/ui/AppLogo";
import { Button } from "@/shared/ui/Button";
import { ScreenContainer } from "@/shared/ui/ScreenContainer";
import { useTheme } from "@/shared/ui/theme";

/** Shown instead of sign-in (and the app) in a phone's browser: on a phone, LexxBridge is used in the app only. */
export function UseTheAppScreen() {
  const { colors, spacing, typography } = useTheme();
  const { t } = useTranslation();

  return (
    <ScreenContainer style={{ justifyContent: "center", alignItems: "center" }}>
      <AppLogo size={96} />
      <Text style={[typography.title, { color: colors.textPrimary, textAlign: "center", marginTop: spacing.lg }]}>
        {t("mobileWeb.title")}
      </Text>
      <Text
        style={[
          typography.body,
          { color: colors.textSecondary, textAlign: "center", marginTop: spacing.sm, marginBottom: spacing.xl },
        ]}
      >
        {t("mobileWeb.body")}
      </Text>
      <View style={{ alignSelf: "stretch" }}>
        <Button label={t("reset.openApp")} onPress={openApp} />
      </View>
    </ScreenContainer>
  );
}
