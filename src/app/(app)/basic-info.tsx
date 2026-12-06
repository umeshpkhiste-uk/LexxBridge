import Ionicons from "@expo/vector-icons/Ionicons";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/features/auth/AuthProvider";
import { getNetworkStats } from "@/features/network/api";
import { AdvocateProfile, completeOnboarding, countMyCases, getMyProfile } from "@/features/profile/api";
import { ProfileDocket } from "@/features/profile/ProfileDocket";
import { ProfileEditForm } from "@/features/profile/ProfileEditForm";
import { friendlyErrorMessage } from "@/shared/lib/errors";
import { LoadState } from "@/shared/ui/LoadState";
import { useTheme } from "@/shared/ui/theme";

/**
 * Profile > Basic Information: the advocate's profile docket. Read-only by
 * default; t("basic.edit") turns the page into a form. With ?onboarding=1 (first login after email verification)
 * it opens straight into the form with Save & continue / Skip for now.
 */
export default function BasicInfoScreen() {
  const { onboarding } = useLocalSearchParams<{ onboarding?: string }>();
  const isOnboarding = onboarding === "1";
  const { colors, spacing, radius, typography } = useTheme();
  const { t } = useTranslation();
  const { session } = useAuth();
  const email = session?.user.email ?? null;

  const [profile, setProfile] = useState<AdvocateProfile | null>(null);
  const [caseCount, setCaseCount] = useState<number | null>(null);
  const [connectionsCount, setConnectionsCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(isOnboarding);

  const load = useCallback(() => {
    getMyProfile()
      .then((p) => {
        setProfile(p);
        getNetworkStats(p.id)
          .then((s) => setConnectionsCount(s.connections_count))
          .catch(() => {});
      })
      .catch((err) => setError(friendlyErrorMessage(err)));
    countMyCases().then(setCaseCount).catch(() => {});
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const finishOnboarding = () => router.replace("/(app)/(tabs)");

  const skipOnboarding = async () => {
    await completeOnboarding().catch(() => {});
    finishOnboarding();
  };

  const screenOptions = isOnboarding
    ? { title: t("basic.setUp"), headerLeft: () => null, gestureEnabled: false }
    : { title: t("header.basicInfo") };

  if (!profile) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background, padding: spacing.lg }}>
        <Stack.Screen options={screenOptions} />
        <LoadState
          error={error}
          onRetry={() => {
            setError(null);
            load();
          }}
        />
      </View>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ padding: spacing.md, paddingBottom: spacing.xxl, gap: spacing.md }}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      <Stack.Screen options={screenOptions} />

      {isOnboarding ? (
        <View style={{ backgroundColor: colors.brandFill, borderRadius: radius.lg, padding: spacing.md, flexDirection: "row", gap: spacing.md }}>
          <Ionicons name="sparkles-outline" size={24} color={colors.accent} />
          <View style={{ flex: 1 }}>
            <Text style={[typography.subtitle, { color: "#FFFFFF" }]}>{t("basic.welcome")}</Text>
            <Text style={[typography.caption, { color: "rgba(255,255,255,0.8)", marginTop: 2 }]}>
              {t("basic.welcomeBody")}
            </Text>
          </View>
        </View>
      ) : null}

      {isEditing ? (
        <ProfileEditForm
          profile={profile}
          email={email}
          submitLabel={isOnboarding ? t("basic.saveContinue") : t("caseForm.saveChanges")}
          secondaryLabel={isOnboarding ? t("basic.skip") : t("common.cancel")}
          extraOnSave={isOnboarding ? { onboarding_completed_at: new Date().toISOString() } : undefined}
          onSaved={(updated) => {
            if (isOnboarding) return finishOnboarding();
            setProfile(updated);
            setIsEditing(false);
          }}
          onSecondary={isOnboarding ? skipOnboarding : () => setIsEditing(false)}
        />
      ) : (
        <ProfileDocket
          profile={profile}
          email={email}
          audience="private"
          caseCount={caseCount}
          connectionsCount={connectionsCount}
          onEdit={() => setIsEditing(true)}
        />
      )}
    </ScrollView>
  );
}
