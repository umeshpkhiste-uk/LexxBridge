import Ionicons from "@expo/vector-icons/Ionicons";
import { Stack } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { Pressable } from "@/shared/ui/Pressable";
import { useTranslation } from "react-i18next";
import { AdvocateProfile, getMyProfile, updateMyProfile } from "@/features/profile/api";
import { alertMessage, confirmAlert } from "@/shared/lib/alert";
import { friendlyErrorMessage } from "@/shared/lib/errors";
import { ScreenContainer } from "@/shared/ui/ScreenContainer";
import { LoadState } from "@/shared/ui/LoadState";
import { useTheme } from "@/shared/ui/theme";

type Visibility = AdvocateProfile["profile_visibility"];

const OPTIONS: { value: Visibility; label: string; description: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { value: "public", label: "settings.visibilityPublic", description: "vis.publicDesc", icon: "earth-outline" },
  {
    value: "connections_only",
    label: "profile.connectionsOnly",
    description: "vis.connectionsDesc",
    icon: "people-outline",
  },
  { value: "private", label: "settings.visibilityPrivate", description: "vis.privateDesc", icon: "lock-closed-outline" },
];

/** Profile → Manage profile: who can find this advocate in Network search. */
export default function ManageProfileScreen() {
  const { colors, spacing, radius, typography } = useTheme();
  const { t } = useTranslation();
  const [selected, setSelected] = useState<Visibility | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState<Visibility | null>(null);

  useEffect(() => {
    getMyProfile()
      .then((profile) => setSelected(profile.profile_visibility))
      .catch((err) => setError(friendlyErrorMessage(err)));
  }, [attempt]);

  const retryLoad = () => {
    setError(null);
    setAttempt((n) => n + 1);
  };

  const choose = (value: Visibility) => {
    if (value === selected || saving) return;
    const option = OPTIONS.find((o) => o.value === value)!;
    confirmAlert(t("vis.changeTitle"), t("vis.changeBody", { label: t(option.label), description: t(option.description) }), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("vis.confirm"), onPress: () => applyVisibility(value) },
    ]);
  };

  const applyVisibility = async (value: Visibility) => {
    const previous = selected;
    setSelected(value);
    setSaving(value);
    try {
      await updateMyProfile({ profile_visibility: value });
    } catch (err) {
      setSelected(previous);
      alertMessage(t("vis.failed"), friendlyErrorMessage(err));
    } finally {
      setSaving(null);
    }
  };

  return (
    <ScreenContainer scroll>
      <Stack.Screen options={{ title: t("settings.manageProfile") }} />
      <Text style={[typography.body, { color: colors.textSecondary, marginBottom: spacing.md }]}>
        {t("vis.intro")}
      </Text>

      {selected === null ? (
        <LoadState error={error} onRetry={retryLoad} />
      ) : (
        <View style={{ backgroundColor: colors.surface, borderRadius: radius.lg, overflow: "hidden" }}>
          {OPTIONS.map((option, i) => (
            <Pressable
              key={option.value}
              onPress={() => choose(option.value)}
              style={({ pressed }) => [
                {
                  flexDirection: "row",
                  alignItems: "center",
                  gap: spacing.sm,
                  paddingHorizontal: spacing.md,
                  paddingVertical: 14,
                  borderTopWidth: i ? 1 : 0,
                  borderTopColor: colors.border,
                  backgroundColor: pressed ? colors.surfaceAlt : "transparent",
                },
              ]}
              accessibilityRole="radio"
              accessibilityState={{ selected: selected === option.value }}
            >
              <Ionicons name={option.icon} size={22} color={colors.textSecondary} style={{ width: 28 }} />
              <View style={{ flex: 1 }}>
                <Text style={[typography.body, { color: colors.textPrimary, fontWeight: "500" }]}>{t(option.label)}</Text>
                <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>{t(option.description)}</Text>
              </View>
              {saving === option.value ? (
                <ActivityIndicator color={colors.brand} />
              ) : selected === option.value ? (
                <Ionicons name="checkmark-circle" size={22} color={colors.brand} />
              ) : null}
            </Pressable>
          ))}
        </View>
      )}
    </ScreenContainer>
  );
}
