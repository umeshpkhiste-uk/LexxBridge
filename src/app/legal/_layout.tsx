import { Stack } from "expo-router";
import { HeaderBackButton } from "@/shared/ui/HeaderBackButton";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/shared/ui/theme";

/** Public legal pages — reachable at /legal/* without signing in, so the
 * Vercel-hosted URLs work as the Privacy Policy / account-deletion links
 * Google Play requires. */
export default function LegalLayout() {
  const { colors } = useTheme();
  const { t } = useTranslation();

  return (
    <Stack
      screenOptions={{
        headerShown: true,
        headerLeft: () => <HeaderBackButton />,
        headerStyle: { backgroundColor: colors.background },
        headerShadowVisible: false,
        headerTintColor: colors.textPrimary,
      }}
    >
      <Stack.Screen name="privacy" options={{ title: t("profile.privacyPolicy") }} />
      <Stack.Screen name="terms" options={{ title: t("profile.terms") }} />
      <Stack.Screen name="refund" options={{ title: t("legal.refundShort") }} />
      <Stack.Screen name="delete-account" options={{ title: t("profile.deleteAccount") }} />
    </Stack>
  );
}
