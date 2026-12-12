import Ionicons from "@expo/vector-icons/Ionicons";
import { router, Stack, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useReloadOnChange } from "@/shared/hooks/useReloadOnChange";
import { useCallback, useState } from "react";
import { ActivityIndicator, Platform, Text, useWindowDimensions, View } from "react-native";
import { Pressable } from "@/shared/ui/Pressable";
import { CaseDetail, getCase } from "@/features/cases/api";
import { downloadCaseHandoverPdf } from "@/features/cases/caseHandover";
import { CaseOverview } from "@/features/cases/CaseOverview";
import { LedgerView } from "@/features/transactions/LedgerView";
import { canUseMoneyTools } from "@/features/subscription/paywall";
import { downloadCaseStatementPdf } from "@/features/transactions/shareStatement";
import { useSwipeTabs } from "@/shared/hooks/useSwipeTabs";
import { friendlyErrorMessage } from "@/shared/lib/errors";
import { SegmentedControl } from "@/shared/ui/SegmentedControl";
import { alertMessage } from "@/shared/lib/alert";
import { LoadState } from "@/shared/ui/LoadState";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/shared/ui/theme";
import { holdLabel } from "@/shared/ui/HoldLabel";

const TABS = [
  { key: "overview", label: "caseDetail.overview" },
  { key: "financials", label: "caseDetail.financials" },
] as const;
type TabKey = (typeof TABS)[number]["key"];
const TAB_KEYS = TABS.map((t) => t.key);

export default function CaseDetailScreen() {
  const { id, edit } = useLocalSearchParams<{ id: string; edit?: string }>();
  const { colors, spacing, typography } = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  const { t } = useTranslation();
  const [caseDetail, setCaseDetail] = useState<CaseDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabKey>("overview");
  const [isEditing, setIsEditing] = useState(edit === "1");
  const [isDownloading, setIsDownloading] = useState(false);
  const [isDownloadingSummary, setIsDownloadingSummary] = useState(false);
  const swipeHandlers = useSwipeTabs(TAB_KEYS, tab, setTab);

  const load = useCallback(() => {
    getCase(id)
      .then((data) => {
        setCaseDetail(data);
        setError(null);
      })
      .catch((err) => setError(friendlyErrorMessage(err)))
      .finally(() => setIsLoading(false));
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );
  useReloadOnChange(load);

  // Only before the first load: a failed refresh on returning (e.g. offline)
  // replaced the case on screen with an error page.
  if (!caseDetail) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background }}>
        <LoadState
          error={isLoading ? null : (error ?? t("caseDetail.notFound"))}
          onRetry={() => {
            setIsLoading(true);
            load();
          }}
        />
      </View>
    );
  }

  const downloadStatement = async () => {
    if (isDownloading) return;
    if (!(await canUseMoneyTools())) return;
    setIsDownloading(true);
    try {
      await downloadCaseStatementPdf(caseDetail.id);
    } catch (err) {
      alertMessage(t("caseMenu.statementFailed"), friendlyErrorMessage(err));
    } finally {
      setIsDownloading(false);
    }
  };

  const downloadSummary = async () => {
    if (isDownloadingSummary) return;
    setIsDownloadingSummary(true);
    try {
      await downloadCaseHandoverPdf(caseDetail.id);
    } catch (err) {
      alertMessage(t("caseMenu.summaryFailed"), friendlyErrorMessage(err));
    } finally {
      setIsDownloadingSummary(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack.Screen
        options={{
          title: caseDetail.title,
          // Web's header caps the title assuming one 52px right button, so a
          // long title ran under the three icons below. Leave room for: back
          // button 56 + icons 3×20 + gaps 2×16 + padding 8 + breathing room 16.
          // Native headers truncate on their own.
          ...(Platform.OS === "web"
            ? {
                headerTitle: ({ children }: { children: string }) => (
                  <Text
                    numberOfLines={1}
                    style={{ maxWidth: windowWidth - 172, fontSize: 18, fontFamily: typography.title.fontFamily, fontWeight: "700", color: colors.textPrimary }}
                  >
                    {children}
                  </Text>
                ),
              }
            : null),
          headerRight: isEditing
            ? undefined
            : () => (
                <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md, paddingRight: spacing.sm }}>
                  <Pressable onLongPress={holdLabel(t("caseMenu.downloadStatement"))} onPress={downloadStatement} disabled={isDownloading} hitSlop={10} accessibilityLabel={t("caseMenu.downloadStatement")}>
                    {isDownloading ? (
                      <ActivityIndicator size="small" color={colors.brand} />
                    ) : (
                      <Ionicons name="download-outline" size={20} color={colors.brand} />
                    )}
                  </Pressable>
                  <Pressable onLongPress={holdLabel(t("caseMenu.downloadSummary"))} onPress={downloadSummary} disabled={isDownloadingSummary} hitSlop={10} accessibilityLabel={t("caseMenu.downloadSummary")}>
                    {isDownloadingSummary ? (
                      <ActivityIndicator size="small" color={colors.brand} />
                    ) : (
                      <Ionicons name="document-outline" size={20} color={colors.brand} />
                    )}
                  </Pressable>
                  <Pressable
                    onLongPress={holdLabel(t("caseDetail.edit"))}
                    onPress={() => {
                      setTab("overview");
                      setIsEditing(true);
                    }}
                    hitSlop={10}
                    accessibilityLabel={t("caseDetail.edit")}
                  >
                    <Ionicons name="create-outline" size={20} color={colors.brand} />
                  </Pressable>
                </View>
              ),
        }}
      />
      <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.md, flexShrink: 0 }}>
        <SegmentedControl
          segments={TABS.map((tab) => ({ key: tab.key, label: t(tab.label) }))}
          value={tab}
          onChange={(key) => setTab(key as TabKey)}
          style={{ marginBottom: 0 }}
        />
      </View>

      {/* Left/right swipe moves between Overview and Financials, in addition
          to tapping the segmented control above. */}
      <View style={{ flex: 1 }} {...swipeHandlers}>
        {tab === "overview" ? (
          <CaseOverview
            caseDetail={caseDetail}
            onUpdated={load}
            onDeleted={() => router.back()}
            isEditing={isEditing}
            setIsEditing={setIsEditing}
          />
        ) : (
          <LedgerView clientId={caseDetail.client_id} caseId={caseDetail.id} variant="embedded" />
        )}
      </View>
    </View>
  );
}
