import { router } from "expo-router";
import { Text } from "react-native";
import { useTranslation } from "react-i18next";
import { sendLoginCode, verifyLoginCode } from "@/features/auth/phone";
import { PhoneCodeForm } from "@/features/auth/PhoneCodeForm";
import { Button } from "@/shared/ui/Button";
import { ScreenContainer } from "@/shared/ui/ScreenContainer";
import { useTheme } from "@/shared/ui/theme";

/** Sign in with a code texted to a number verified in Settings. On success
 * AuthProvider sees the session and the root navigator opens the app. */
export default function PhoneLoginScreen() {
  const { colors, spacing, typography } = useTheme();
  const { t } = useTranslation();
  return (
    <ScreenContainer scroll>
      <Text style={[typography.title, { color: colors.textPrimary, marginBottom: spacing.xs }]}>{t("phone.signInMobile")}</Text>
      <Text style={[typography.body, { color: colors.textSecondary, marginBottom: spacing.lg }]}>
        Use the number you verified in Settings → Security → Mobile number login. We&apos;ll text you a code.
      </Text>
      <PhoneCodeForm
        onSend={sendLoginCode}
        onVerify={verifyLoginCode}
        // Neutral on purpose: never says whether the number is registered.
        sentText={(phone) => t("phone.codeOnWay", { phone })}
        verifyLabel={t("phone.signIn")}
      />
      <Button label={t("forgot.back")} variant="ghost" onPress={() => (router.canGoBack() ? router.back() : router.replace("/(auth)"))} />
    </ScreenContainer>
  );
}
