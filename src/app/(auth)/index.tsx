import Ionicons from "@expo/vector-icons/Ionicons";
import { Link, router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, NativeScrollEvent, NativeSyntheticEvent, ScrollView, StyleSheet, Text, View } from "react-native";
import { Pressable } from "@/shared/ui/Pressable";
import { getEnabledProviders, signInWithProvider, SOCIAL_LABEL, SocialProvider } from "@/features/auth/socialLogin";
import { useAuth } from "@/features/auth/AuthProvider";
import { SignInForm } from "@/features/auth/SignInForm";
import { getLastLockedAccountMethod } from "@/features/applock/appLock";
import { getSavedLoginUser } from "@/features/biometric/biometric";
import { BiometricLoginButton } from "@/features/biometric/BiometricLoginButton";
import { ScreenContainer } from "@/shared/ui/ScreenContainer";
import { AppLogo } from "@/shared/ui/AppLogo";
import { useAppWidth } from "@/shared/ui/appFrame";
import { alertMessage } from "@/shared/lib/alert";
import { localizeMessage } from "@/shared/lib/errors";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/shared/ui/theme";
import { holdLabel } from "@/shared/ui/HoldLabel";

// Translation keys; the first title is the brand name, never translated.
const SLIDES = [
  { title: null, body: "welcome.slide1" },
  { title: "welcome.slide2Title", body: "welcome.slide2" },
  { title: "welcome.slide3Title", body: "welcome.slide3" },
  { title: "welcome.slide4Title", body: "welcome.slide4" },
];

const SOCIAL: { provider: SocialProvider; icon: keyof typeof Ionicons.glyphMap; color?: string }[] = [
  { provider: "google", icon: "logo-google", color: "#EA4335" },
];

export default function WelcomeScreen() {
  const { colors, spacing, radius, typography } = useTheme();
  const { t } = useTranslation();
  const { justSignedUp } = useLocalSearchParams<{ justSignedUp?: string }>();
  const { deepLinkError, clearDeepLinkError } = useAuth();
  // Phone width, or the app's centred column on the web.
  const width = useAppWidth();
  const [page, setPage] = useState(0);
  // ScreenContainer pads the content by spacing.lg on each side.
  const slideWidth = width - spacing.lg * 2;

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = Math.round(e.nativeEvent.contentOffset.x / slideWidth);
    if (next !== page) setPage(next);
  };

  const [enabled, setEnabled] = useState<Record<SocialProvider | "phone", boolean> | null>(null);
  const [busy, setBusy] = useState<SocialProvider | null>(null);
  // `busy`-driven `disabled` only takes effect after a re-render, so a fast
  // double-tap can call onSocial twice first — this ref blocks the second
  // call synchronously, same frame.
  const isActingRef = useRef(false);

  // A PIN / pattern is set on this phone but there's no saved sign-in for it
  // to unlock (e.g. the session ended): explain that one password login
  // brings the PIN back.
  const [lockHint, setLockHint] = useState<"pin" | "pattern" | null>(null);

  useEffect(() => {
    getEnabledProviders().then(setEnabled);
    Promise.all([getLastLockedAccountMethod(), getSavedLoginUser()])
      .then(([method, savedUser]) => setLockHint(method && !savedUser ? method : null))
      .catch(() => {});
  }, []);

  const onSocial = async (provider: SocialProvider) => {
    if (isActingRef.current) return;
    isActingRef.current = true;
    try {
      const label = SOCIAL_LABEL[provider];
      // Re-check in case it was switched on after this screen loaded.
      const current = enabled?.[provider] ? enabled : await getEnabledProviders();
      setEnabled(current);
      if (!current[provider]) {
        alertMessage(t("msg.socialUnavailable", { provider: label }), t("msg.socialUnavailableBody", { provider: label }));
        return;
      }
      setBusy(provider);
      const result = await signInWithProvider(provider);
      // On success the auth listener switches the app to the signed-in screens.
      if (result.status === "error") alertMessage(t("msg.socialFailed", { provider: label }), result.message);
    } finally {
      isActingRef.current = false;
      setBusy(null);
    }
  };

  const onPhone = async () => {
    if (isActingRef.current) return;
    isActingRef.current = true;
    try {
      const current = enabled?.phone ? enabled : await getEnabledProviders();
      setEnabled(current);
      if (current.phone) router.push("/(auth)/phone-login");
      else alertMessage(t("welcome.mobileUnavailableTitle"), t("welcome.mobileUnavailable"));
    } finally {
      isActingRef.current = false;
    }
  };

  return (
    <ScreenContainer scroll style={styles.container}>
      <View style={[styles.hero, { marginTop: spacing.lg }]}>
        <View style={{ marginBottom: spacing.md }}>
          <AppLogo size={112} />
        </View>
        {/* Exactly one slide wide: inside the centred column a horizontal
            ScrollView would otherwise grow to fit all slides (on the web it
            then showed the gap between two slides). */}
        <ScrollView
          horizontal
          pagingEnabled
          style={{ width: slideWidth, flexGrow: 0 }}
          showsHorizontalScrollIndicator={false}
          onScroll={onScroll}
          scrollEventThrottle={16}
        >
          {SLIDES.map((slide) => (
            <View key={slide.body} style={[styles.slide, { width: slideWidth }]}>
              <Text style={[typography.title, { color: colors.textPrimary, textAlign: "center" }]}>{slide.title ? t(slide.title) : "LexxBridge"}</Text>
              <Text style={[typography.body, { color: colors.textSecondary, textAlign: "center", marginTop: spacing.xs, maxWidth: 240 }]}>
                {t(slide.body)}
              </Text>
            </View>
          ))}
        </ScrollView>

        {/* Page indicator right under the slides; the current page is a pill. */}
        <View style={[styles.dots, { marginTop: spacing.lg }]} accessibilityLabel={t("welcome.slideOf", { page: page + 1, total: SLIDES.length })}>
          {SLIDES.map((slide, i) => (
            <View
              key={slide.body}
              style={[
                styles.dot,
                {
                  width: i === page ? 22 : 7,
                  backgroundColor: i === page ? colors.brand : colors.border,
                  borderRadius: radius.pill,
                },
              ]}
            />
          ))}
        </View>

        <View style={[styles.swipeHint, { marginTop: spacing.md }]}>
          <Text style={[typography.caption, { color: colors.textSecondary }]}>{t("welcome.swipe")}</Text>
          <Ionicons name="chevron-forward" size={14} color={colors.textSecondary} />
        </View>
      </View>

      <View style={{ gap: spacing.md }}>
        <BiometricLoginButton />
        {lockHint ? (
          <View style={[styles.lockHint, { backgroundColor: colors.surfaceAlt, borderRadius: radius.md, padding: spacing.sm }]}>
            <Ionicons name="lock-closed-outline" size={16} color={colors.brand} />
            <Text style={[typography.caption, { color: colors.textSecondary, flex: 1 }]}>
              {lockHint === "pin" ? t("welcome.lockHintPin") : t("welcome.lockHintPattern")}
            </Text>
          </View>
        ) : null}
        {deepLinkError ? (
          <View
            style={{
              flexDirection: "row",
              alignItems: "flex-start",
              gap: spacing.sm,
              backgroundColor: colors.surfaceAlt,
              borderRadius: radius.lg,
              padding: spacing.md,
            }}
          >
            <Ionicons name="warning-outline" size={20} color={colors.danger} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={[typography.caption, { color: colors.textPrimary }]}>{localizeMessage(deepLinkError)}</Text>
              <Link href="/(auth)/forgot-password" onPress={clearDeepLinkError}>
                <Text style={[typography.caption, { color: colors.accent, fontWeight: "600" }]}>{t("welcome.requestNewLink")}</Text>
              </Link>
            </View>
          </View>
        ) : null}
        {justSignedUp ? (
          <View
            style={{
              flexDirection: "row",
              alignItems: "flex-start",
              gap: spacing.sm,
              backgroundColor: colors.surfaceAlt,
              borderRadius: radius.lg,
              padding: spacing.md,
            }}
          >
            <Ionicons name="mail-outline" size={20} color={colors.brand} />
            <Text style={[typography.caption, { color: colors.textPrimary, flex: 1 }]}>
              {t("welcome.accountCreated")}
            </Text>
          </View>
        ) : null}
        <SignInForm />

        <View
          style={[
            styles.connectCard,
            {
              borderColor: colors.border,
              borderRadius: radius.lg,
              padding: spacing.md,
              marginTop: spacing.sm,
            },
          ]}
        >
          <View style={styles.dividerRow}>
            <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
            <Text style={[typography.caption, { color: colors.textSecondary, marginHorizontal: spacing.sm }]}>
              {t("welcome.orSignInWith")}
            </Text>
            <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
          </View>
          <View style={[styles.socialRow, { gap: spacing.md, marginTop: spacing.md }]}>
            {SOCIAL.map(({ provider, icon, color }) => (
              <Pressable
                onLongPress={holdLabel(t("welcome.continueWith", { provider: SOCIAL_LABEL[provider] }))}
                key={provider}
                accessibilityLabel={t("welcome.continueWith", { provider: SOCIAL_LABEL[provider] })}
                disabled={!!busy}
                onPress={() => onSocial(provider)}
                style={({ pressed }) => [
                  styles.socialButton,
                  { backgroundColor: colors.surfaceAlt, borderRadius: radius.pill, opacity: pressed ? 0.85 : 1 },
                ]}
              >
                {busy === provider ? (
                  <ActivityIndicator color={color ?? colors.textPrimary} />
                ) : (
                  <Ionicons name={icon} size={24} color={color ?? colors.textPrimary} />
                )}
              </Pressable>
            ))}
            {/* Hidden until Phone sign-in is enabled in Supabase (needs an SMS provider). */}
            {enabled?.phone ? (
            <Pressable
              onLongPress={holdLabel(t("welcome.smsCode"))}
              accessibilityRole="button"
              accessibilityLabel={t("welcome.smsCode")}
              disabled={!!busy}
              onPress={onPhone}
              style={({ pressed }) => [
                styles.socialButton,
                { backgroundColor: colors.surfaceAlt, borderRadius: radius.pill, opacity: pressed ? 0.85 : 1 },
              ]}
            >
              <Ionicons name="chatbox-ellipses-outline" size={24} color={colors.brand} />
            </Pressable>
            ) : null}
          </View>

          <Link href="/(auth)/sign-up" style={{ marginTop: spacing.md - 12, paddingVertical: 12, alignSelf: "center" }}>
            <Text style={[typography.caption, { color: colors.textSecondary, textAlign: "center" }]}>
              {t("welcome.noAccount")} <Text style={{ color: colors.accent, fontWeight: "600" }}>{t("welcome.signUp")}</Text>
            </Text>
          </Link>
        </View>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  container: {},
  // Pinned at a fixed offset from the top (via marginTop where used) rather
  // than flex-centered, so this block sits at the same height as the
  // matching hero on the sign-up screen — centering it here would shift it
  // up/down depending on how much content is below (lock hint, banner,
  // etc.), which is what caused the "jump" between the two screens.
  hero: { alignItems: "center" },
  slide: { alignItems: "center", justifyContent: "center" },
  swipeHint: { flexDirection: "row", alignItems: "center", gap: 4 },
  dots: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { height: 7 },
  connectCard: { alignItems: "stretch", borderWidth: StyleSheet.hairlineWidth * 2 },
  dividerRow: { flexDirection: "row", alignItems: "center" },
  dividerLine: { flex: 1, height: StyleSheet.hairlineWidth },
  lockHint: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12 },
  socialRow: { flexDirection: "row", justifyContent: "center" },
  socialButton: { width: 52, height: 52, alignItems: "center", justifyContent: "center" },
});
