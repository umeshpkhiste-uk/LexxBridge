import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { SmallButton } from "@/features/network/SmallButton";
import { Badge } from "@/shared/ui/Badge";
import { friendlyErrorMessage } from "@/shared/lib/errors";
import { LoadState } from "@/shared/ui/LoadState";
import { useTheme } from "@/shared/ui/theme";
import { CommunitySummary, listMyCommunities } from "./api";

/** t("community.title") segment of the Network tab: the advocate's own community (if
 * they created one) plus any others they've been added to as a member. */
export function CommunityTab() {
  const { colors, spacing, radius, typography } = useTheme();
  const { t } = useTranslation();
  const [summaries, setSummaries] = useState<CommunitySummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    listMyCommunities()
      .then((rows) => {
        setSummaries(rows);
        setError(null);
      })
      .catch((err) => setError(friendlyErrorMessage(err)))
      .finally(() => setIsLoading(false));
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const ownsOne = summaries.some((s) => s.isCreator);

  if (isLoading || (error && summaries.length === 0)) {
    return (
      <LoadState
        error={isLoading ? null : error}
        onRetry={() => {
          setIsLoading(true);
          load();
        }}
        style={{ marginTop: spacing.lg }}
      />
    );
  }

  return (
    <View style={{ gap: spacing.md }}>
      {summaries.length === 0 ? (
        <View style={{ alignItems: "center", gap: spacing.sm, marginTop: spacing.xl, paddingHorizontal: spacing.lg }}>
          <View style={[styles.emptyIcon, { backgroundColor: colors.surfaceAlt }]}>
            <Ionicons name="people-circle-outline" size={32} color={colors.brand} />
          </View>
          <Text style={[typography.subtitle, { color: colors.textPrimary }]}>{t("community.none")}</Text>
          <Text style={[typography.body, { color: colors.textSecondary, textAlign: "center" }]}>
            {t("community.noneBody")}
          </Text>
          <SmallButton icon="add-circle-outline" label={t("community.create")} filled onPress={() => router.push("/(app)/community/new")} />
        </View>
      ) : (
        <>
          {summaries.map(({ community, isCreator, memberCount }) => (
            <Pressable
              key={community.id}
              onPress={() => router.push(`/(app)/community/${community.id}`)}
              style={({ pressed }) => [
                styles.row,
                { backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.md, opacity: pressed ? 0.85 : 1 },
              ]}
            >
              <View style={[styles.icon, { backgroundColor: colors.surfaceAlt, borderRadius: radius.pill }]}>
                <Ionicons name="people" size={22} color={colors.brand} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[typography.bodyStrong, { color: colors.textPrimary }]} numberOfLines={1}>
                  {community.name}
                </Text>
                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                  {memberCount} member{memberCount === 1 ? "" : "s"}
                </Text>
              </View>
              <Badge label={isCreator ? t("community.creator") : t("community.member")} tone={isCreator ? "brand" : "neutral"} />
            </Pressable>
          ))}

          {!ownsOne ? (
            <View style={{ alignItems: "center", marginTop: spacing.sm }}>
              <SmallButton icon="add-circle-outline" label={t("community.create")} filled onPress={() => router.push("/(app)/community/new")} />
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  icon: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center" },
});
