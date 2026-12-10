import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, Text, View } from "react-native";
import { Pressable } from "@/shared/ui/Pressable";
import { useTranslation } from "react-i18next";
import {
  listNotifications,
  markAllNotificationsRead,
  deleteNotification,
  NotificationRow,
} from "@/features/notifications/api";
import { ScreenContainer } from "@/shared/ui/ScreenContainer";
import { friendlyErrorMessage } from "@/shared/lib/errors";
import { LoadState } from "@/shared/ui/LoadState";
import { timeAgo } from "@/features/network/NetworkCards";
import { notificationBody, notificationTitle } from "@/features/notifications/notificationText";
import { useTheme } from "@/shared/ui/theme";

const ICON_BY_TYPE: Record<string, keyof typeof Ionicons.glyphMap> = {
  new_message: "chatbubble-outline",
  connection_request: "person-add-outline",
  connection_accepted: "checkmark-circle-outline",
  new_follower: "person-outline",
  post_liked: "heart-outline",
  post_commented: "chatbox-outline",
  // Personal data breach notice (DPDP Act §8(6)) — sent from the SQL editor
  // per docs/BREACH_RESPONSE.md.
  security_notice: "shield-outline",
  verification_result: "shield-checkmark-outline",
};


function handleNotificationPress(notification: NotificationRow) {
  const data = notification.data as { conversation_id?: string; post_id?: string; actor_id?: string };
  if (data.conversation_id) router.push(`/(app)/messages/${data.conversation_id}`);
  else if (data.post_id) router.push(`/(app)/posts/${data.post_id}`);
  else if (data.actor_id) router.push(`/(app)/network/${data.actor_id}`);
  // A breach notice leads to where the user can raise a question about it.
  else if (notification.type === "security_notice") router.push("/(app)/privacy-grievance");
  else if (notification.type === "verification_result") router.push("/(app)/verification");
}

export default function NotificationsScreen() {
  const { colors, spacing, radius, typography } = useTheme();
  const { t } = useTranslation();
  const [notifications, setNotifications] = useState<NotificationRow[] | null>(null);

  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    listNotifications()
      .then(setNotifications)
      .catch((err) => setError(friendlyErrorMessage(err)));
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
      markAllNotificationsRead().catch(() => {});
    }, [load])
  );

  const handlePress = (notification: NotificationRow) => {
    // Opened notifications are cleared from the list.
    setNotifications((list) => list?.filter((n) => n.id !== notification.id) ?? null);
    deleteNotification(notification.id).catch(() => {});
    handleNotificationPress(notification);
  };

  if (notifications === null) {
    return (
      <ScreenContainer style={{ alignItems: "center", justifyContent: "center" }}>
        <LoadState error={error} onRetry={load} />
      </ScreenContainer>
    );
  }

  return (
    <FlatList
      data={notifications}
      keyExtractor={(item) => item.id}
      contentContainerStyle={{ padding: spacing.lg }}
      ListEmptyComponent={
        <Text style={[typography.body, { color: colors.textSecondary, textAlign: "center", marginTop: spacing.xl }]}>
          {t("notif.empty")}
        </Text>
      }
      renderItem={({ item }) => (
        <Pressable
          onPress={() => handlePress(item)}
          style={{
            flexDirection: "row",
            alignItems: "flex-start",
            backgroundColor: item.is_read ? colors.background : colors.surface,
            borderColor: colors.border,
            borderWidth: 1,
            borderRadius: radius.md,
            padding: spacing.md,
            marginBottom: spacing.sm,
          }}
        >
          <Ionicons
            name={ICON_BY_TYPE[item.type] ?? "notifications-outline"}
            size={20}
            color={colors.textSecondary}
            style={{ marginRight: spacing.md, marginTop: 2 }}
          />
          <View style={{ flex: 1 }}>
            <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>{notificationTitle(item.title)}</Text>
            {item.body ? (
              <Text style={[typography.body, { color: colors.textSecondary }]}>{notificationBody(item.body)}</Text>
            ) : null}
            <Text style={[typography.caption, { color: colors.textSecondary, marginTop: spacing.xs }]}>
              {timeAgo(item.created_at)}
            </Text>
          </View>
        </Pressable>
      )}
    />
  );
}
