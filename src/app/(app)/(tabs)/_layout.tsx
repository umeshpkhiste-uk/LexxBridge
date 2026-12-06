import Ionicons from "@expo/vector-icons/Ionicons";
import { router, Tabs } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { canAddClient } from "@/features/subscription/paywall";
import { toDateParam } from "@/shared/lib/format";
import { CenterFabTabBar } from "@/shared/ui/CenterFabTabBar";
import { ContextMenu, type MenuAnchor } from "@/shared/ui/ContextMenu";
import { useTheme } from "@/shared/ui/theme";

// Calendar stays a tab route (so /calendar?date=… links and the Home screen's
// calendar shortcuts keep working) but isn't shown in the bar.
const HIDDEN_TABS = ["calendar"];

export default function TabsLayout() {
  const { colors } = useTheme();
  const { t } = useTranslation();
  // Where the + button is, so Quick actions opens from it; null = closed.
  const [quickActionsAnchor, setQuickActionsAnchor] = useState<MenuAnchor | null>(null);

  return (
    <>
      <Tabs
        screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.background } }}
        // React Navigation calls tabBar as a plain function, so it must return
        // an element — not be a component itself (hooks inside it would break).
        tabBar={(props) => (
          <CenterFabTabBar
            {...props}
            hiddenRoutes={HIDDEN_TABS}
            actionItem={{
              afterRoute: "cases",
              icon: "person-add-outline",
              label: t("tabs.newClient"),
              onPress: async () => {
                if (await canAddClient()) router.push("/(app)/clients/new");
              },
            }}
            fabLabel={t("quick.title")}
            onFabPress={setQuickActionsAnchor}
          />
        )}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: t("tabs.home"),
            tabBarIcon: ({ color, size, focused }) => (
              <Ionicons name={focused ? "home" : "home-outline"} size={size} color={typeof color === "string" ? color : undefined} />
            ),
          }}
        />
        <Tabs.Screen
          name="cases"
          options={{
            title: t("tabs.cases"),
            tabBarIcon: ({ color, size, focused }) => (
              <Ionicons name={focused ? "briefcase" : "briefcase-outline"} size={size} color={typeof color === "string" ? color : undefined} />
            ),
          }}
        />
        <Tabs.Screen
          name="calendar"
          options={{
            title: t("tabs.calendar"),
            tabBarIcon: ({ color, size, focused }) => (
              <Ionicons name={focused ? "calendar" : "calendar-outline"} size={size} color={typeof color === "string" ? color : undefined} />
            ),
          }}
        />
        <Tabs.Screen
          name="network"
          options={{
            title: t("tabs.network"),
            tabBarIcon: ({ color, size, focused }) => (
              <Ionicons name={focused ? "people" : "people-outline"} size={size} color={typeof color === "string" ? color : undefined} />
            ),
          }}
        />
        <Tabs.Screen
          name="profile"
          options={{
            title: t("tabs.profile"),
            tabBarIcon: ({ color, size, focused }) => (
              <Ionicons name={focused ? "person-circle" : "person-circle-outline"} size={size} color={typeof color === "string" ? color : undefined} />
            ),
          }}
        />
      </Tabs>

      <ContextMenu
        visible={!!quickActionsAnchor}
        anchor={quickActionsAnchor}
        title={t("quick.title")}
        onClose={() => setQuickActionsAnchor(null)}
        actions={[
          { label: t("quick.todo"), icon: "checkbox-outline", onPress: () => router.push(`/(app)/todos/${toDateParam(new Date())}`) },
          { label: t("quick.festivals"), icon: "calendar-outline", onPress: () => router.push("/(app)/festivals") },
          { label: t("quick.calculator"), icon: "calculator-outline", onPress: () => router.push("/(app)/calculator") },
        ]}
      />
    </>
  );
}
