import Ionicons from "@expo/vector-icons/Ionicons";
import { requestPhotoAccess, showPermissionDenied } from "@/shared/lib/photoAccess";
import { dialable } from "@/shared/lib/validation";
import * as ImagePicker from "expo-image-picker";
import { router, useFocusEffect, useLocalSearchParams, useNavigation } from "expo-router";
import { useReloadOnChange } from "@/shared/hooks/useReloadOnChange";
import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, GestureResponderEvent, Linking, SectionList, Text, View } from "react-native";
import { Pressable } from "@/shared/ui/Pressable";
import { SafeAreaView } from "react-native-safe-area-context";
import { CaseSummary, listCases } from "@/features/cases/api";
import { CaseBriefCard } from "@/features/cases/CaseBriefCard";
import { ClientListItem, listClients, uploadClientPhoto } from "@/features/clients/api";
import { clientCaseTargets, isOldClient } from "@/features/clients/clientCases";
import { OldClientDetailSheet } from "@/features/clients/OldClientDetailSheet";
import { useSwipeTabs } from "@/shared/hooks/useSwipeTabs";
import { friendlyErrorMessage } from "@/shared/lib/errors";
import { SheetAction } from "@/shared/ui/ActionSheet";
import { ClientAvatar } from "@/features/clients/ClientAvatar";
import { Badge } from "@/shared/ui/Badge";
import { anchorFromEvent, ContextMenu, MenuAnchor } from "@/shared/ui/ContextMenu";
import { SegmentedControl } from "@/shared/ui/SegmentedControl";
import { TextField } from "@/shared/ui/TextField";
import { canAddClient } from "@/features/subscription/paywall";
import { HomeButton } from "@/shared/ui/HomeButton";
import { alertMessage } from "@/shared/lib/alert";
import { ErrorView, LoadingView } from "@/shared/ui/LoadState";
import { useTranslation } from "react-i18next";
import { dataLabel } from "@/shared/i18n/dataLabels";
import { useTheme } from "@/shared/ui/theme";
import { IMAGE_MAX_SIDE, shrinkImage } from "@/shared/lib/shrinkImage";
import { holdLabel } from "@/shared/ui/HoldLabel";

type ClientSection = { title: string; kind: "present" | "old"; data: ClientListItem[] };

const CASES_SEGMENTS = ["cases", "clients"] as const;

export default function CasesScreen() {
  const { colors, spacing, radius, typography } = useTheme();
  const { t } = useTranslation();
  // Mirrored into the URL (?segment=) below — on the web, going back to
  // this screen from a case/client detail screen can remount it instead of
  // leaving it mounted underneath the way native does, which would reset
  // plain local state back to this default; reading the initial value from
  // the URL survives that remount the same way the rest of the screen's
  // own state (search, scroll position) doesn't need to.
  const { segment: segmentParam } = useLocalSearchParams<{ segment?: string }>();
  const [segment, setSegmentState] = useState<"cases" | "clients">(segmentParam === "clients" ? "clients" : "cases");
  const setSegment = useCallback((next: "cases" | "clients") => {
    setSegmentState(next);
    router.setParams({ segment: next });
  }, []);
  // A link into this already-mounted tab (Home's "View all") changes the
  // param but not the state above — follow it, as network.tsx does.
  const [appliedSegmentParam, setAppliedSegmentParam] = useState(segmentParam);
  if (segmentParam !== appliedSegmentParam) {
    setAppliedSegmentParam(segmentParam);
    if (segmentParam === "cases" || segmentParam === "clients") setSegmentState(segmentParam);
  }
  const [search, setSearch] = useState("");
  const [cases, setCases] = useState<CaseSummary[] | null>(null);
  const [clients, setClients] = useState<ClientListItem[] | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [clientMenu, setClientMenu] = useState<{ anchor: MenuAnchor; title: string; actions: SheetAction[] } | null>(null);
  const [oldClientDetail, setOldClientDetail] = useState<ClientListItem | null>(null);
  const swipeHandlers = useSwipeTabs(CASES_SEGMENTS, segment, setSegment);
  const navigation = useNavigation();

  // Tapping the Cases tab button — whether switching to it from elsewhere or
  // re-tapping it while already here — resets to the default segment, so
  // leaving it on "clients" and coming back later doesn't leave the picker
  // stuck there. This only fires for the tab button itself, not for
  // returning via the back arrow from a case/client detail screen.
  useEffect(() => {
    // expo-router's useNavigation() is typed generically and doesn't know
    // this screen sits directly under the bottom-tab navigator, so it
    // doesn't know about "tabPress" — it exists at runtime regardless.
    const unsubscribe = (navigation as any).addListener("tabPress", () => setSegment("cases"));
    return unsubscribe;
  }, [navigation, setSegment]);

  // Only the latest load may update the list: typing fast let an earlier,
  // slower search's results replace those for what's now in the box.
  const loadId = useRef(0);
  const load = useCallback(() => {
    const id = ++loadId.current;
    setIsLoading(true);
    setError(null);
    const request = segment === "cases" ? listCases({ search }) : listClients({ search });
    request
      .then((data) => {
        if (id !== loadId.current) return;
        if (segment === "cases") setCases(data as CaseSummary[]);
        else setClients(data as ClientListItem[]);
      })
      .catch((err) => id === loadId.current && setError(friendlyErrorMessage(err)))
      .finally(() => id === loadId.current && setIsLoading(false));
  }, [segment, search]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );
  useReloadOnChange(load);

  // A client opens straight onto their case; with several open cases, pick one.
  const openClient = (client: ClientListItem, event: GestureResponderEvent) => {
    const targets = clientCaseTargets(client.cases);
    if (targets.length === 0) return router.push(`/(app)/cases/new?clientId=${client.id}`);
    if (targets.length === 1) return router.push(`/(app)/cases/${targets[0].id}`);
    setClientMenu({
      anchor: anchorFromEvent(event),
      title: t("misc.chooseCase", { name: client.full_name }),
      actions: targets.map((c) => ({
        label: c.title,
        icon: "briefcase-outline" as const,
        onPress: () => router.push(`/(app)/cases/${c.id}`),
      })),
    });
  };

  const changePhoto = async (client: ClientListItem) => {
    const permission = await requestPhotoAccess();
    if (!permission) return; // chose "Don't allow"
    if (!permission.granted) return showPermissionDenied(t("common.permissionNeeded"), t("common.photoPermission"), permission);
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.7 });
    const asset = result.canceled ? null : result.assets[0];
    if (!asset) return;
    try {
      const photo = await shrinkImage(asset, IMAGE_MAX_SIDE.avatar);
      await uploadClientPhoto(client, photo.uri, photo.mimeType);
      load();
    } catch (err) {
      alertMessage(t("common.photoSaveFailed"), friendlyErrorMessage(err));
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={["top", "bottom"]}>
      <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.lg }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing.md }}>
          <Text style={[typography.title, { color: colors.textPrimary }]}>{t("tabs.cases")}</Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
            <Pressable
              onLongPress={holdLabel(segment === "cases" ? t("cases.newCase") : t("cases.newClient"))}
              onPress={async () => {
                if (segment === "cases") router.push("/(app)/cases/new");
                else if (await canAddClient()) router.push("/(app)/clients/new");
              }}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={segment === "cases" ? t("cases.newCase") : t("cases.newClient")}
            >
              <Ionicons name="add-circle-outline" size={26} color={colors.textPrimary} />
            </Pressable>
            <HomeButton />
          </View>
        </View>
        <SegmentedControl
          segments={[
            { key: "cases", label: t("tabs.cases") },
            { key: "clients", label: t("cases.clients") },
          ]}
          value={segment}
          onChange={(key) => setSegment(key as "cases" | "clients")}
        />
        <TextField
          label=""
          placeholder={segment === "cases" ? t("cases.searchCases") : t("cases.searchClients")}
          value={search}
          onChangeText={setSearch}
          style={{ marginBottom: 0 }}
        />
      </View>

      {/* Left/right swipe moves between Cases and Clients, in addition to
          tapping the segmented control above. */}
      <View style={{ flex: 1 }} {...swipeHandlers}>
      {/* Only until this list has loaded: every return to the tab and every
          letter typed in the search swapped the list for a spinner (or an
          error page when offline). */}
      {(segment === "cases" ? cases : clients) === null && isLoading ? (
        <LoadingView />
      ) : (segment === "cases" ? cases : clients) === null && error ? (
        <ErrorView message={error} onRetry={load} />
      ) : segment === "cases" ? (
        <FlatList
          data={cases ?? []}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: spacing.lg, paddingBottom: 96 }}
          ListEmptyComponent={
            <Text style={[typography.body, { color: colors.textSecondary, textAlign: "center", marginTop: spacing.xl }]}>
              {t("cases.emptyCases")}
            </Text>
          }
          ItemSeparatorComponent={() => <View style={{ height: spacing.md }} />}
          renderItem={({ item }) => (
            <CaseBriefCard
              caseItem={item}
              onPress={() => router.push(`/(app)/cases/${item.id}`)}
              onEdit={() => router.push(`/(app)/cases/${item.id}?edit=1`)}
              onHearingChanged={load}
            />
          )}
        />
      ) : (
        <SectionList<ClientListItem, ClientSection>
          sections={(() => {
            const present = (clients ?? []).filter((c) => !isOldClient(c.cases));
            const old = (clients ?? []).filter((c) => isOldClient(c.cases));
            return [
              ...(present.length ? [{ title: t("cases.presentClients"), kind: "present" as const, data: present }] : []),
              ...(old.length ? [{ title: t("cases.oldClients"), kind: "old" as const, data: old }] : []),
            ];
          })()}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: spacing.lg, paddingBottom: 96 }}
          stickySectionHeadersEnabled={false}
          ListEmptyComponent={
            <Text style={[typography.body, { color: colors.textSecondary, textAlign: "center", marginTop: spacing.xl }]}>
              {t("cases.emptyClients")}
            </Text>
          }
          renderSectionHeader={({ section }) => (
            <Text
              style={[
                typography.subtitle,
                { color: colors.textSecondary, marginTop: section.kind === "old" ? spacing.lg : 0, marginBottom: spacing.sm },
              ]}
            >
              {section.title}
            </Text>
          )}
          renderItem={({ item, section }) => {
            const targets = clientCaseTargets(item.cases);
            const shown = targets[0];
            const more = targets.length - 1;
            return (
              <Pressable
                onPress={(e) => (section.kind === "old" ? setOldClientDetail(item) : openClient(item, e))}
                onLongPress={(e) =>
                  setClientMenu({
                    anchor: anchorFromEvent(e),
                    title: item.full_name,
                    actions: [
                      { label: t("cases.editClient"), icon: "create-outline", onPress: () => router.push(`/(app)/clients/new?id=${item.id}`) },
                      {
                        label: item.photo_path ? t("cases.changePhoto") : t("cases.addPhoto"),
                        icon: "camera-outline",
                        onPress: () => setTimeout(() => changePhoto(item), 400),
                      },
                      { label: t("cases.newCase"), icon: "add-circle-outline", onPress: () => router.push(`/(app)/cases/new?clientId=${item.id}`) },
                    ],
                  })
                }
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: spacing.md,
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  borderWidth: 1,
                  borderRadius: radius.md,
                  padding: spacing.md,
                  marginBottom: spacing.sm,
                }}
              >
                <ClientAvatar name={item.full_name} photoPath={item.photo_path} clientType={item.client_type} size={48} />
                {/* One column: a side-by-side case column squeezed the name to "A…"
                    and pushed the court badge out of the card on phones. */}
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={[typography.bodyStrong, { color: colors.textPrimary }]} numberOfLines={1}>
                    {item.full_name}
                  </Text>
                  {item.phone ? <Text style={[typography.caption, { color: colors.textSecondary }]}>{item.phone}</Text> : null}
                  {shown ? (
                    <>
                      <Text style={[typography.bodyStrong, { color: colors.brand }]} numberOfLines={1}>
                        {shown.title}
                      </Text>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                        {shown.court ? (
                          <View style={{ flexShrink: 1 }}>
                            <Badge label={dataLabel(shown.court)} tone="neutral" />
                          </View>
                        ) : null}
                        {more > 0 ? <Text style={[typography.caption, { color: colors.textSecondary }]}>{t("common.moreCount", { count: more })}</Text> : null}
                      </View>
                    </>
                  ) : (
                    <Text style={[typography.caption, { color: colors.textSecondary }]}>{t("common.noCasesYet")}</Text>
                  )}
                </View>
                <View style={{ gap: spacing.xs }}>
                  <Pressable
                    onLongPress={holdLabel(t("a11y.edit", { name: item.full_name }))}
                    onPress={() => router.push(`/(app)/clients/new?id=${item.id}`)}
                    hitSlop={8}
                    accessibilityLabel={t("a11y.edit", { name: item.full_name })}
                    style={({ pressed }) => ({
                      width: 34,
                      height: 34,
                      borderRadius: 17,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: pressed ? colors.border : colors.surfaceAlt,
                    })}
                  >
                    <Ionicons name="create-outline" size={18} color={colors.brand} />
                  </Pressable>
                  {item.phone ? (
                    <Pressable
                      onLongPress={holdLabel(t("a11y.call", { name: item.full_name }))}
                      onPress={() => Linking.openURL(`tel:${dialable(item.phone)}`)}
                      hitSlop={8}
                      accessibilityLabel={t("a11y.call", { name: item.full_name })}
                      style={({ pressed }) => ({
                        width: 34,
                        height: 34,
                        borderRadius: 17,
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor: pressed ? colors.border : colors.surfaceAlt,
                      })}
                    >
                      <Ionicons name="call-outline" size={18} color={colors.brand} />
                    </Pressable>
                  ) : null}
                </View>
              </Pressable>
            );
          }}
        />
      )}
      </View>

      <ContextMenu
        visible={!!clientMenu}
        anchor={clientMenu?.anchor ?? null}
        title={clientMenu?.title}
        actions={clientMenu?.actions ?? []}
        onClose={() => setClientMenu(null)}
      />
      {oldClientDetail ? <OldClientDetailSheet client={oldClientDetail} onClose={() => setOldClientDetail(null)} /> : null}
    </SafeAreaView>
  );
}
