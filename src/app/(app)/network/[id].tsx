import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useReloadOnChange } from "@/shared/hooks/useReloadOnChange";
import { useCallback, useEffect, useRef, useState } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { Pressable, PressableText } from "@/shared/ui/Pressable";
import { useTranslation } from "react-i18next";
import { blockAdvocate, hasBlockedMe, isBlocked, unblockAdvocate } from "@/features/blocking/api";
import { getOrCreateConversation } from "@/features/messaging/api";
import {
  ConnectionState,
  followAdvocate,
  getConnectionState,
  getMutualConnectionCounts,
  getNetworkStats,
  getPublicProfile,
  isFollowing,
  NetworkStats,
  PublicProfile,
  removeConnection,
  respondToConnection,
  sendConnectionRequest,
  unfollowAdvocate,
} from "@/features/network/api";
import { useAuth } from "@/features/auth/AuthProvider";
import { AdvocateIdentity, ConnectButton, mutualLabel } from "@/features/network/NetworkCards";
import { friendlyErrorMessage, NETWORK_ERROR_MESSAGE } from "@/shared/lib/errors";
import { ScreenContainer } from "@/shared/ui/ScreenContainer";
import { alertMessage, confirmAlert } from "@/shared/lib/alert";
import { LoadState } from "@/shared/ui/LoadState";
import { useTheme } from "@/shared/ui/theme";

export default function PublicProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, spacing, radius, typography } = useTheme();
  const { t } = useTranslation();
  const { session } = useAuth();
  const isMe = !!session && session.user.id === id;

  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [stats, setStats] = useState<NetworkStats | null>(null);
  const [following, setFollowing] = useState(false);
  const [connection, setConnection] = useState<ConnectionState>({ status: "none" });
  const [blocked, setBlocked] = useState(false);
  const [mutualCount, setMutualCount] = useState<number | undefined>(undefined);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isActing, setIsActing] = useState(false);
  // `isActing`-driven pointerEvents only takes effect after a re-render, so
  // a fast double-tap can fire an onPress twice before that commits (seen
  // in practice: two overlapping handleMessage() calls each navigating to
  // the chat screen crashed Fabric with "addViewAt ... already has a
  // parent"). This ref blocks the second call synchronously, same frame.
  const isActingRef = useRef(false);

  // Your own name opens your own profile docket instead.
  useEffect(() => {
    if (isMe) router.replace("/(app)/basic-info");
  }, [isMe]);

  const load = useCallback(() => {
    if (isMe) return;
    setIsLoading(true);
    setError(null);
    getMutualConnectionCounts([id])
      .then((counts) => setMutualCount(counts[id] ?? 0))
      .catch(() => {});
    Promise.all([getPublicProfile(id), getNetworkStats(id), isFollowing(id), getConnectionState(id), isBlocked(id), hasBlockedMe(id)])
      .then(([profileData, statsData, followingData, connectionData, blockedData, blockedMe]) => {
        // Blocked by them: "not available", not Connect/Follow buttons that
        // could only fail with a general error.
        setProfile(blockedMe ? null : profileData);
        setStats(statsData);
        setFollowing(followingData);
        setConnection(connectionData);
        setBlocked(blockedData);
      })
      // Hidden, private or deleted profiles come back empty — show the
      // "not available" state for those, and the error screen only when the
      // network failed.
      .catch((err) => {
        const message = friendlyErrorMessage(err);
        // Offline: keep a profile already on screen rather than wiping it.
        if (message === NETWORK_ERROR_MESSAGE) setError(message);
        else setProfile(null);
      })
      .finally(() => setIsLoading(false));
  }, [id, isMe]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );
  useReloadOnChange(load);

  const handleToggleFollow = async () => {
    if (isActingRef.current) return;
    isActingRef.current = true;
    setIsActing(true);
    try {
      if (following) await unfollowAdvocate(id);
      else await followAdvocate(id);
      setFollowing(!following);
      getNetworkStats(id).then(setStats).catch(() => {});
    } catch (err) {
      alertMessage(t("profileView.updateFailed"), friendlyErrorMessage(err));
    } finally {
      isActingRef.current = false;
      setIsActing(false);
    }
  };

  const handleConnect = async () => {
    if (isActingRef.current) return;
    isActingRef.current = true;
    setIsActing(true);
    try {
      await sendConnectionRequest(id);
      load();
    } catch (err) {
      alertMessage(t("profileView.updateFailed"), friendlyErrorMessage(err));
    } finally {
      isActingRef.current = false;
      setIsActing(false);
    }
  };

  const handleAccept = async () => {
    if (connection.status !== "pending_received" || isActingRef.current) return;
    isActingRef.current = true;
    setIsActing(true);
    try {
      await respondToConnection(connection.connectionId, true);
      load();
    } catch (err) {
      alertMessage(t("profileView.updateFailed"), friendlyErrorMessage(err));
    } finally {
      isActingRef.current = false;
      setIsActing(false);
    }
  };

  const handleRemoveOrCancel = async () => {
    if (connection.status === "none" || connection.status === "rejected" || isActingRef.current) return;
    isActingRef.current = true;
    setIsActing(true);
    try {
      await removeConnection(connection.connectionId);
      load();
    } catch (err) {
      alertMessage(t("profileView.updateFailed"), friendlyErrorMessage(err));
    } finally {
      isActingRef.current = false;
      setIsActing(false);
    }
  };

  const handleMessage = async () => {
    if (isActingRef.current) return;
    isActingRef.current = true;
    setIsActing(true);
    try {
      const conversationId = await getOrCreateConversation(id);
      router.push(`/(app)/messages/${conversationId}`);
    } catch (err) {
      alertMessage(t("profileView.startFailed"), friendlyErrorMessage(err));
    } finally {
      isActingRef.current = false;
      setIsActing(false);
    }
  };

  const handleToggleBlock = () => {
    confirmAlert(
      blocked ? t("profileView.unblockTitle") : t("profileView.blockTitle"),
      blocked ? t("profileView.unblockBody") : t("profileView.blockBody"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: blocked ? t("profileView.unblock") : t("chat.block"),
          style: blocked ? "default" : "destructive",
          onPress: async () => {
            if (isActingRef.current) return;
            isActingRef.current = true;
            setIsActing(true);
            try {
              if (blocked) await unblockAdvocate(id);
              else await blockAdvocate(id);
              load();
            } catch (err) {
              alertMessage(t("profileView.updateFailed"), friendlyErrorMessage(err));
            } finally {
              isActingRef.current = false;
              setIsActing(false);
            }
          },
        },
      ]
    );
  };

  const handleReport = () => {
    router.push(`/(app)/reports/new?targetType=advocate&targetId=${id}&label=advocate`);
  };

  // Only until something has loaded: returning here re-checks the profile,
  // which flashed a spinner every time (and an error page when offline).
  if ((isLoading || error) && !profile) {
    return (
      <ScreenContainer>
        <LoadState error={isLoading ? null : error} onRetry={load} />
      </ScreenContainer>
    );
  }

  if (!profile) {
    return (
      <ScreenContainer style={{ alignItems: "center", justifyContent: "center" }}>
        <Ionicons name="lock-closed-outline" size={32} color={colors.textSecondary} />
        <Text style={[typography.subtitle, { color: colors.textPrimary, marginTop: spacing.sm }]}>{t("profileView.notAvailable")}</Text>
        <Text style={[typography.body, { color: colors.textSecondary, textAlign: "center", marginTop: spacing.xs }]}>
          {t("profileView.notAvailableBody")}
        </Text>
      </ScreenContainer>
    );
  }

  const connectStatus = connection.status === "accepted" ? "accepted" : connection.status === "pending_sent" ? "pending" : "none";
  const primaryAction =
    connection.status === "pending_received"
      ? { label: t("profileView.acceptRequest"), onPress: handleAccept, status: "none" as const }
      : connection.status === "none" || connection.status === "rejected"
        ? { label: undefined, onPress: handleConnect, status: "none" as const }
        : connection.status === "pending_sent"
          ? { label: t("profileView.requestedCancel"), onPress: handleRemoveOrCancel, status: "pending" as const }
          : { label: t("net.connected"), onPress: handleRemoveOrCancel, status: "accepted" as const };

  const confirmRemove = () =>
    confirmAlert(t("profileView.removeConnection"), t("profileView.removeBody", { name: profile.full_name }), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("profileView.remove"), style: "destructive", onPress: handleRemoveOrCancel },
    ]);
  const mutual = mutualLabel(mutualCount);

  return (
    <ScreenContainer scroll>
      {/* Identity card — same design as the Discover colleague card */}
      <View style={[styles.card, { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg }]}>
        <AdvocateIdentity profile={profile} large />
        {profile.headline && profile.headline !== profile.practice_areas[0] ? (
          <Text style={[typography.body, { color: colors.textPrimary, textAlign: "center", marginTop: spacing.sm }]}>
            {profile.headline}
          </Text>
        ) : null}
        {profile.state && profile.state !== profile.city ? (
          <Text style={[typography.caption, { color: colors.textSecondary, textAlign: "center" }]}>
            {[profile.city, profile.state].filter(Boolean).join(", ")}
          </Text>
        ) : null}

        {stats ? (
          <View style={[styles.stats, { borderColor: colors.border, marginTop: spacing.lg, paddingVertical: spacing.md }]}>
            <StatBlock label={t("profileView.followers")} value={stats.followers_count} colors={colors} typography={typography} />
            <StatBlock label={t("profileView.following")} value={stats.following_count} colors={colors} typography={typography} />
            <StatBlock label={t("net.connections")} value={stats.connections_count} colors={colors} typography={typography} />
          </View>
        ) : null}

        {mutual ? (
          <Text style={[typography.label, { color: colors.textSecondary, textAlign: "center", marginTop: spacing.md }]}>{mutual}</Text>
        ) : null}

        <View style={{ marginTop: spacing.sm, opacity: isActing ? 0.6 : 1 }} pointerEvents={isActing ? "none" : "auto"}>
          <ConnectButton
            status={primaryAction.status}
            label={primaryAction.label}
            onPress={connection.status === "accepted" ? confirmRemove : primaryAction.onPress}
          />
          <View style={[styles.secondaryRow, { gap: spacing.sm, marginTop: spacing.sm }]}>
            <SecondaryButton
              icon={following ? "checkmark" : "add"}
              label={following ? t("profileView.following") : t("profileView.follow")}
              onPress={handleToggleFollow}
            />
            {connectStatus === "accepted" ? (
              <SecondaryButton icon="chatbubble-ellipses-outline" label={t("net.message")} onPress={handleMessage} />
            ) : null}
          </View>
        </View>
      </View>

      {profile.about ? (
        <Section title={t("profileView.about")}>
          <Text style={[typography.body, { color: colors.textPrimary, lineHeight: 22 }]}>{profile.about}</Text>
        </Section>
      ) : null}
      {profile.practice_areas.length > 0 ? (
        <Section title={t("profileView.practiceAreas")}>
          <Tags items={profile.practice_areas} />
        </Section>
      ) : null}
      {profile.courts.length > 0 ? (
        <Section title={t("profileView.courts")}>
          <Tags items={profile.courts} />
        </Section>
      ) : null}
      {profile.languages.length > 0 ? (
        <Section title={t("profileView.languages")}>
          <Tags items={profile.languages} />
        </Section>
      ) : null}
      {profile.website ? (
        <Section title={t("profileView.website")}>
          <PressableText
            style={[typography.body, { color: colors.brand }]}
            onPress={() => Linking.openURL(/^https?:\/\//.test(profile.website!) ? profile.website! : `https://${profile.website}`)}
          >
            {profile.website}
          </PressableText>
        </Section>
      ) : null}

      <View style={{ flexDirection: "row", justifyContent: "center", gap: spacing.lg, marginTop: spacing.lg, marginBottom: spacing.lg }}>
        <PressableText style={[typography.caption, { color: colors.textSecondary }]} onPress={handleReport}>
          {t("profileView.report")}
        </PressableText>
        <PressableText style={[typography.caption, { color: colors.danger }]} onPress={handleToggleBlock}>
          {blocked ? t("profileView.unblock") : t("chat.block")}
        </PressableText>
      </View>
    </ScreenContainer>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const { colors, spacing, radius, typography } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.md, marginTop: spacing.md }]}>
      <Text style={[typography.label, { color: colors.textSecondary, textTransform: "uppercase", marginBottom: spacing.sm }]}>
        {title}
      </Text>
      {children}
    </View>
  );
}

function Tags({ items }: { items: string[] }) {
  const { colors, radius, typography } = useTheme();
  return (
    <View style={styles.tags}>
      {items.map((t, i) => (
        <View key={`${t}-${i}`} style={[styles.tag, { backgroundColor: colors.surfaceAlt, borderRadius: radius.sm }]}>
          <Text style={[typography.label, { color: colors.brand }]}>{t}</Text>
        </View>
      ))}
    </View>
  );
}

function SecondaryButton({ icon, label, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }) {
  const { colors, radius, typography } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.secondaryButton,
        { borderRadius: radius.sm, borderColor: colors.border, backgroundColor: colors.surface, opacity: pressed ? 0.8 : 1 },
      ]}
    >
      <Ionicons name={icon} size={18} color={colors.brand} />
      <Text style={[typography.bodyStrong, { color: colors.brand }]}>{label}</Text>
    </Pressable>
  );
}

function StatBlock({
  label,
  value,
  colors,
  typography,
}: {
  label: string;
  value: number;
  colors: ReturnType<typeof useTheme>["colors"];
  typography: ReturnType<typeof useTheme>["typography"];
}) {
  return (
    <View style={{ flex: 1, alignItems: "center" }}>
      <Text style={[typography.subtitle, { color: colors.textPrimary }]}>{value}</Text>
      <Text style={[typography.caption, { color: colors.textSecondary }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    shadowColor: "#0F172A",
    shadowOpacity: 0.05,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 1,
  },
  stats: { flexDirection: "row", borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth },
  secondaryRow: { flexDirection: "row" },
  secondaryButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    height: 44,
    borderWidth: 1,
  },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  tag: { paddingHorizontal: 10, paddingVertical: 5 },
});
