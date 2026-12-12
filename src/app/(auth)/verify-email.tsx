import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { Platform, Text, View } from "react-native";
import { Button } from "@/shared/ui/Button";
import { ScreenContainer } from "@/shared/ui/ScreenContainer";
import { useTheme } from "@/shared/ui/theme";
import { t } from "@/shared/i18n/instance";
import { isMobileWeb, openApp } from "@/shared/lib/openApp";

// In a browser this is where the confirmation email's link lands (the email
// is already confirmed by then): send the user to the app, not on into the browser.
const isWeb = Platform.OS === "web";

export default function VerifyEmailScreen() {
  const { colors, spacing, typography } = useTheme();

  return (
    <ScreenContainer style={{ justifyContent: "center", alignItems: "center" }}>
      <Ionicons
        name={isWeb ? "checkmark-circle-outline" : "mail-outline"}
        size={48}
        color={colors.brand}
        style={{ marginBottom: spacing.lg }}
      />
      <Text style={[typography.title, { color: colors.textPrimary, textAlign: "center" }]}>
        {t(isWeb ? "verifyEmail.doneTitle" : "changePw.checkEmail")}
      </Text>
      <Text
        style={[
          typography.body,
          { color: colors.textSecondary, textAlign: "center", marginTop: spacing.sm, marginBottom: spacing.xl },
        ]}
      >
        {t(isWeb ? "verifyEmail.doneBody" : "verifyEmail.body")}
      </Text>
      <View style={{ alignSelf: "stretch" }}>
        {!isWeb ? (
          <Button label={t("verifyEmail.button")} onPress={() => router.replace("/(auth)")} />
        ) : isMobileWeb ? (
          <Button label={t("reset.openApp")} onPress={openApp} />
        ) : null}
      </View>
    </ScreenContainer>
  );
}
