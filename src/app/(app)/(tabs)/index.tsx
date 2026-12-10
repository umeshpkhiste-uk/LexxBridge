import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, TextInput, View, type ViewInstance } from "react-native";
import { Pressable } from "@/shared/ui/Pressable";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "react-native-safe-area-context";
import { firstName, greetingFor } from "@/shared/lib/names";
import { AgendaItem, listAgendaItems } from "@/features/calendar/api";
import { DayAgenda } from "@/features/calendar/DayAgenda";
import { MonthCalendar } from "@/features/calendar/MonthCalendar";
import { CaseSummary, deleteCase, listCases } from "@/features/cases/api";
import { downloadCaseHandoverPdf } from "@/features/cases/caseHandover";
import { listUpcomingHearings, UpcomingHearing } from "@/features/hearings/api";
import { ConversationSummary, listConversations } from "@/features/messaging/api";
import { OnlineDot } from "@/features/presence/OnlineDot";
import { getMyProfile } from "@/features/profile/api";
import { countUnreadNotifications } from "@/features/notifications/api";
import { getPendingByCase } from "@/features/transactions/api";
import { canUseMoneyTools } from "@/features/subscription/paywall";
import { downloadCaseStatementPdf } from "@/features/transactions/shareStatement";
import { alertMessage, confirmAlert } from "@/shared/lib/alert";
import { friendlyErrorMessage } from "@/shared/lib/errors";
import { formatHearingDate, formatINR, toDateParam } from "@/shared/lib/format";
import { SheetAction } from "@/shared/ui/ActionSheet";
import { ContextMenu, measureAnchor, MenuAnchor } from "@/shared/ui/ContextMenu";
import { useAppWidth } from "@/shared/ui/appFrame";
import { ErrorView, LoadingView } from "@/shared/ui/LoadState";
import { RemoteImage } from "@/shared/ui/RemoteImage";
import { dateLocale, t as tr } from "@/shared/i18n/instance";
import { dataLabel } from "@/shared/i18n/dataLabels";
import { useTheme } from "@/shared/ui/theme";
import { holdLabel } from "@/shared/ui/HoldLabel";

const UPCOMING_DAYS_AHEAD = 60;
const UPCOMING_DAY_LIMIT = 7;

function startOfDay(date: Date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}
function endOfDay(date: Date) {
  const d = new Date(date);
  d.setHours(23, 59, 59, 999);
  return d;
}
/** Groups hearings (already sorted soonest-first) into one entry per day. */
function groupByDay(hearings: UpcomingHearing[]): { key: string; date: Date; hearings: UpcomingHearing[] }[] {
  const groups = new Map<string, { key: string; date: Date; hearings: UpcomingHearing[] }>();
  for (const h of hearings) {
    const key = toDateParam(h.hearing_at);
    if (!groups.has(key)) groups.set(key, { key, date: startOfDay(new Date(h.hearing_at)), hearings: [] });
    groups.get(key)!.hearings.push(h);
  }
  return [...groups.values()];
}

/** "10:42 am" today, "Yesterday", otherwise "24 Sep". */
function formatMessageTime(iso: string) {
  const date = new Date(iso);
  const days = Math.round((startOfDay(new Date()).getTime() - startOfDay(date).getTime()) / 86_400_000);
  if (days === 0) return date.toLocaleTimeString(dateLocale(), { hour: "numeric", minute: "2-digit" });
  if (days === 1) return tr("common.yesterday");
  return date.toLocaleDateString(dateLocale(), { day: "numeric", month: "short" });
}

/** Upcoming hearings first (soonest on top), then cases with no date set. */
function sortByNextHearing(cases: CaseSummary[]): CaseSummary[] {
  const today = startOfDay(new Date()).getTime();
  const upcoming = (c: CaseSummary) => (c.next_hearing_at && new Date(c.next_hearing_at).getTime() >= today ? 0 : 1);
  return [...cases].sort((a, b) => {
    const byGroup = upcoming(a) - upcoming(b);
    if (byGroup !== 0) return byGroup;
    if (upcoming(a) === 0) return a.next_hearing_at!.localeCompare(b.next_hearing_at!);
    return b.created_at.localeCompare(a.created_at);
  });
}

export default function HomeScreen() {
  const { colors, spacing, radius, typography } = useTheme();
  const { t } = useTranslation();
  // Phone width, or the app's centred column on the web.
  const width = useAppWidth();
  const [name, setName] = useState<string | null>(null);
  const [todayItems, setTodayItems] = useState<AgendaItem[]>([]);
  const [cases, setCases] = useState<CaseSummary[]>([]);
  const [pendingByCase, setPendingByCase] = useState<Record<string, number>>({});
  const [upcoming, setUpcoming] = useState<UpcomingHearing[]>([]);
  const [unreadChats, setUnreadChats] = useState<ConversationSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  // Sections that failed to load, so an advocate is never told "no hearings"
  // when they simply couldn't be fetched.
  const [loadErrors, setLoadErrors] = useState<{ today: string | null; hearings: string | null; cases: string | null; chats: string | null }>({
    today: null,
    hearings: null,
    cases: null,
    chats: null,
  });
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [calendarOpen, setCalendarOpen] = useState(true);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [menuCase, setMenuCase] = useState<CaseSummary | null>(null);
  const [menuAnchor, setMenuAnchor] = useState<MenuAnchor | null>(null);

  const load = useCallback(() => {
    const today = new Date();
    // Its own request: the bell's dot must never hold up or fail the dashboard.
    countUnreadNotifications().then(setUnreadNotifications).catch(() => {});
    // allSettled so one failing section (e.g. a transient network error)
    // doesn't blank out the rest of the dashboard or surface as an
    // unhandled promise rejection.
    return Promise.allSettled([
      getMyProfile(),
      listAgendaItems({ from: startOfDay(today), to: endOfDay(today) }),
      listCases(),
      getPendingByCase(),
      listUpcomingHearings({ from: startOfDay(today), to: endOfDay(new Date(today.getTime() + UPCOMING_DAYS_AHEAD * 86_400_000)) }),
      listConversations(),
    ]).then(([profile, agenda, caseList, pending, hearings, conversations]) => {
      if (profile.status === "fulfilled") setName(profile.value.full_name);
      // Like upcoming hearings and reminders: a cancelled or adjourned hearing,
      // or anything on a handed-over case, isn't on today's schedule.
      if (agenda.status === "fulfilled")
        setTodayItems(agenda.value.filter((i) => !i.caseArchived && !(i.type === "hearing" && ["cancelled", "adjourned"].includes(i.status))));
      if (caseList.status === "fulfilled") setCases(caseList.value);
      if (pending.status === "fulfilled") setPendingByCase(pending.value);
      if (hearings.status === "fulfilled") setUpcoming(hearings.value);
      if (conversations.status === "fulfilled") setUnreadChats(conversations.value.filter((c) => c.unreadCount > 0));

      const errorOf = (result: PromiseSettledResult<unknown>) =>
        result.status === "rejected" ? friendlyErrorMessage(result.reason) : null;
      setLoadErrors({ today: errorOf(agenda), hearings: errorOf(hearings), cases: errorOf(caseList), chats: errorOf(conversations) });

      const failures = [profile, agenda, caseList, pending, hearings, conversations].filter((r) => r.status === "rejected");
      if (failures.length > 0) console.warn("Home: some sections failed to load", failures.map((f) => f.reason));
    });
  }, []);

  // Kept in state and refreshed on focus and every minute, so it changes
  // with the time of day instead of sticking to when the app opened.
  const [greeting, setGreeting] = useState(() => greetingFor(new Date()));
  useFocusEffect(
    useCallback(() => {
      setGreeting(greetingFor(new Date()));
      const timer = setInterval(() => setGreeting(greetingFor(new Date())), 60_000);
      return () => clearInterval(timer);
    }, []),
  );

  useFocusEffect(
    useCallback(() => {
      load().finally(() => setIsLoading(false));
    }, [load])
  );

  const retryLoad = () => {
    setIsLoading(true);
    load().finally(() => setIsLoading(false));
  };

  const onRefresh = () => {
    setIsRefreshing(true);
    load().finally(() => setIsRefreshing(false));
  };

  // Same cases as the Cases tab, soonest hearing first.
  const currentCases = useMemo(() => {
    const all = sortByNextHearing(cases);
    const query = search.trim().toLowerCase();
    if (!query) return all;
    return all.filter((c) => [c.title, c.clients?.full_name, c.case_number].some((field) => field?.toLowerCase().includes(query)));
  }, [cases, search]);

  const upcomingDays = useMemo(() => groupByDay(upcoming).slice(0, UPCOMING_DAY_LIMIT), [upcoming]);
  const cardWidth = (width - spacing.lg * 2 - spacing.md) / 2;
  // Measured, not derived from the window: on the web a scrollbar narrows the
  // column, and two window-sized cards no longer fit side by side.
  const [gridWidth, setGridWidth] = useState(0);
  const caseCardWidth = gridWidth ? Math.floor((gridWidth - spacing.md) / 2) : cardWidth;

  const openCalendar = (dateIso?: string) =>
    router.push(dateIso ? `/(app)/(tabs)/calendar?date=${toDateParam(dateIso)}` : "/(app)/(tabs)/calendar");

  const downloadCaseStatement = async (c: CaseSummary) => {
    if (!(await canUseMoneyTools())) return;
    try {
      await downloadCaseStatementPdf(c.id);
    } catch (err) {
      alertMessage(t("caseMenu.statementFailed"), friendlyErrorMessage(err));
    }
  };

  const downloadCaseSummary = async (c: CaseSummary) => {
    try {
      await downloadCaseHandoverPdf(c.id);
    } catch (err) {
      alertMessage(t("caseMenu.summaryFailed"), friendlyErrorMessage(err));
    }
  };

  const confirmDeleteCase = (c: CaseSummary) => {
    confirmAlert(
      t("caseMenu.deleteTitle"),
      t("caseMenu.deleteBody", { title: c.title }),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("common.delete"),
          style: "destructive",
          onPress: async () => {
            try {
              await deleteCase(c.id);
              setCases((prev) => prev.filter((x) => x.id !== c.id));
              alertMessage(t("common.deleted"), t("caseMenu.deletedBody", { title: c.title }));
            } catch (err) {
              alertMessage(t("common.couldntDelete"), friendlyErrorMessage(err));
            }
          },
        },
      ],
    );
  };

  const menuActions: SheetAction[] = menuCase
    ? [
        { label: t("caseMenu.open"), icon: "folder-open-outline", onPress: () => router.push(`/(app)/cases/${menuCase.id}`) },
        {
          label: t("common.scheduleHearing"),
          icon: "calendar-outline",
          onPress: () => router.push(`/(app)/hearings/new?caseId=${menuCase.id}`),
        },
        {
          label: t("caseMenu.transactions"),
          icon: "wallet-outline",
          onPress: () => router.push(`/(app)/ledger?clientId=${menuCase.client_id}&caseId=${menuCase.id}`),
        },
        {
          label: t("caseMenu.addPayment"),
          icon: "cash-outline",
          onPress: () => router.push(`/(app)/transactions/new?caseId=${menuCase.id}&clientId=${menuCase.client_id}`),
        },
        { label: t("caseMenu.downloadStatement"), icon: "download-outline", onPress: () => downloadCaseStatement(menuCase) },
        { label: t("caseMenu.downloadSummary"), icon: "document-outline", onPress: () => downloadCaseSummary(menuCase) },
        ...(menuCase.next_hearing_at
          ? [{ label: t("caseMenu.seeInCalendar"), icon: "today-outline" as const, onPress: () => openCalendar(menuCase.next_hearing_at!) }]
          : []),
        { label: t("caseMenu.delete"), icon: "trash-outline", destructive: true, onPress: () => confirmDeleteCase(menuCase) },
      ]
    : [];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={["top"]}>
      <ScrollView
        // Extra bottom room: the floating + (56 + 16 above the tab bar) must not
        // permanently cover the last cards or the calendar's last column.
        contentContainerStyle={{ padding: spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.xxl + 72 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} tintColor={colors.brand} />}
      >
        <View style={styles.titleRow}>
          <Text style={[typography.display, { flex: 1, color: colors.brand, fontSize: 32, lineHeight: 38 }]}>
            {firstName(name) ? t("home.hiName", { name: firstName(name) }) : t("home.hi")}
          </Text>
          <Pressable
            onPress={() => router.push("/(app)/notifications")}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t("header.notifications")}
            style={styles.bell}
          >
            <Ionicons name="notifications-outline" size={26} color={colors.textPrimary} />
            {unreadNotifications > 0 ? (
              <View style={[styles.bellDot, { backgroundColor: colors.danger, borderColor: colors.background }]} />
            ) : null}
          </Pressable>
        </View>
        <Text style={[typography.body, { color: colors.textSecondary, fontSize: 17 }]}>{greeting}</Text>

        {/* Search */}
        <View
          style={[
            styles.search,
            { backgroundColor: colors.surfaceAlt, borderRadius: radius.pill, marginTop: spacing.lg, paddingHorizontal: spacing.md },
          ]}
        >
          <Ionicons name="search" size={20} color={colors.textSecondary} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder={t("home.search")}
            placeholderTextColor={colors.textSecondary}
            style={[typography.body, { flex: 1, color: colors.textPrimary, paddingVertical: 14, marginLeft: spacing.sm }]}
            returnKeyType="search"
            clearButtonMode="while-editing"
          />
        </View>

        {/* Today */}
        {!search && loadErrors.today && todayItems.length === 0 && !isLoading ? (
          <>
            <SectionHeader title={t("common.today")} colors={colors} typography={typography} spacing={spacing} />
            <ErrorView message={loadErrors.today} onRetry={retryLoad} />
          </>
        ) : null}
        {!search && todayItems.length > 0 ? (
          <>
            <SectionHeader title={t("common.today")} colors={colors} typography={typography} spacing={spacing} />
            {todayItems.map((item) => (
              <Pressable
                key={`${item.type}-${item.id}`}
                onPress={() => {
                  if (item.type === "hearing") router.push(`/(app)/hearings/${item.id}`);
                  else if (item.caseId) router.push(`/(app)/cases/${item.caseId}`);
                  else if (item.type === "meeting") router.push(`/(app)/meetings/new?id=${item.id}`);
                  else router.push(`/(app)/tasks/new?id=${item.id}`);
                }}
                style={[styles.todayRow, { backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.md }]}
              >
                <Ionicons
                  name={item.type === "hearing" ? "briefcase-outline" : item.type === "meeting" ? "people-outline" : "checkbox-outline"}
                  size={20}
                  color={colors.brand}
                />
                <View style={{ flex: 1, marginLeft: spacing.md }}>
                  <Text style={[typography.bodyStrong, { color: colors.textPrimary, textTransform: "capitalize" }]}>{item.title}</Text>
                  <Text style={[typography.caption, { color: colors.textSecondary }]} numberOfLines={1}>
                    {formatHearingDate(item.at)}
                    {item.subtitle ? ` · ${item.subtitle}` : ""}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
              </Pressable>
            ))}
          </>
        ) : null}

        {/* Upcoming hearings — one card per day */}
        {!search ? (
          <>
            <SectionHeader
              title={t("home.upcomingHearings")}
              colors={colors}
              typography={typography}
              spacing={spacing}
            />
            {isLoading ? (
              <LoadingView />
            ) : loadErrors.hearings && upcomingDays.length === 0 ? (
              <ErrorView message={loadErrors.hearings} onRetry={retryLoad} />
            ) : upcomingDays.length === 0 ? (
              <Pressable
                onPress={() => openCalendar()}
                style={{ padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surface }}
              >
                <Text style={[typography.body, { color: colors.textSecondary }]}>
                  {t("home.noHearings", { days: UPCOMING_DAYS_AHEAD })}
                </Text>
              </Pressable>
            ) : (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ marginHorizontal: -spacing.lg }}
                contentContainerStyle={{ paddingHorizontal: spacing.lg, gap: spacing.md }}
              >
                {upcomingDays.map((day, index) => (
                  <HearingDayCard
                    key={day.key}
                    date={day.date}
                    hearings={day.hearings}
                    highlighted={index === 0}
                    width={Math.min(cardWidth * 1.25, 260)}
                    onOpenCalendar={() => openCalendar(day.hearings[0].hearing_at)}
                  />
                ))}
              </ScrollView>
            )}
          </>
        ) : null}

        {/* Current cases */}
        <SectionHeader
          title={search ? t("home.matchingCases") : isLoading ? t("tabs.cases") : t("home.casesCount", { count: currentCases.length })}
          action={{ label: t("common.viewAll"), onPress: () => router.push("/(app)/(tabs)/cases?segment=cases") }}
          colors={colors}
          typography={typography}
          spacing={spacing}
        />

        {isLoading ? (
          <LoadingView />
        ) : loadErrors.cases && cases.length === 0 ? (
          <ErrorView message={loadErrors.cases} onRetry={retryLoad} />
        ) : currentCases.length === 0 ? (
          <Pressable
            onPress={() => router.push("/(app)/(tabs)/cases?segment=cases")}
            style={{ padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surface }}
          >
            <Text style={[typography.body, { color: colors.textSecondary }]}>
              {search
                ? t("home.noMatch")
                : t("home.noCases")}
            </Text>
          </Pressable>
        ) : (
          <View style={[styles.grid, { gap: spacing.md }]} onLayout={(e) => setGridWidth(e.nativeEvent.layout.width)}>
            {currentCases.map((c, index) => (
              <CaseCard
                key={c.id}
                item={c}
                pending={pendingByCase[c.id] ?? 0}
                highlighted={index === 0 && !search}
                width={caseCardWidth}
                onOpenCalendar={openCalendar}
                onMenu={(anchor) => {
                  setMenuAnchor(anchor);
                  setMenuCase(c);
                }}
              />
            ))}
          </View>
        )}

        {/* Calendar: this week at a glance */}
        {!search ? (
          <>
            <SectionHeader
              title={t("tabs.calendar")}
              open={calendarOpen}
              onToggle={() => setCalendarOpen((open) => !open)}
              colors={colors}
              typography={typography}
              spacing={spacing}
            />
            <HomeMonthCalendar calendarOpen={calendarOpen} />
          </>
        ) : null}

        {/* Unread messages */}
        {!search ? (
          <>
            <SectionHeader
              title={t("home.unreadMessages")}
              action={{ label: t("home.allMessages"), onPress: () => router.push("/(app)/(tabs)/network?segment=messages") }}
              colors={colors}
              typography={typography}
              spacing={spacing}
            />
            {isLoading ? (
              <LoadingView />
            ) : loadErrors.chats && unreadChats.length === 0 ? (
              <ErrorView message={loadErrors.chats} onRetry={retryLoad} />
            ) : unreadChats.length === 0 ? (
              <View style={[styles.emptyMessages, { padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surface }]}>
                <Ionicons name="checkmark-done-outline" size={22} color={colors.success} />
                <Text style={[typography.body, { color: colors.textSecondary, marginLeft: spacing.sm }]}>{t("home.noUnread")}</Text>
              </View>
            ) : (
              <View style={{ backgroundColor: colors.surface, borderRadius: radius.lg, paddingHorizontal: spacing.md }}>
                {unreadChats.map((chat, i) => (
                  <Pressable
                    key={chat.id}
                    onPress={() => router.push(`/(app)/messages/${chat.id}`)}
                    style={({ pressed }) => [
                      styles.messageRow,
                      {
                        paddingVertical: spacing.md,
                        borderTopWidth: i === 0 ? 0 : StyleSheet.hairlineWidth * 2,
                        borderTopColor: colors.border,
                        opacity: pressed ? 0.7 : 1,
                      },
                    ]}
                  >
                    <View>
                      {chat.otherParty.profile_photo_url ? (
                        <RemoteImage
                          uri={chat.otherParty.profile_photo_url}
                          style={[styles.avatar, { backgroundColor: colors.surfaceAlt }]}
                          fallback={
                            <Text style={[typography.bodyStrong, { color: colors.brand }]}>
                              {chat.otherParty.full_name.charAt(0).toUpperCase()}
                            </Text>
                          }
                        />
                      ) : (
                        <View style={[styles.avatar, { backgroundColor: colors.surfaceAlt }]}>
                          <Text style={[typography.bodyStrong, { color: colors.brand }]}>
                            {chat.otherParty.full_name.charAt(0).toUpperCase()}
                          </Text>
                        </View>
                      )}
                      <OnlineDot userId={chat.otherParty.id} avatarSize={44} />
                    </View>
                    <View style={{ flex: 1, marginLeft: spacing.md }}>
                      <View style={styles.messageTop}>
                        <Text style={[typography.bodyStrong, { color: colors.textPrimary, flexShrink: 1 }]} numberOfLines={1}>
                          {chat.otherParty.full_name}
                        </Text>
                        <Text style={[typography.caption, { color: colors.textSecondary, marginLeft: spacing.sm }]}>
                          {formatMessageTime(chat.last_message_at)}
                        </Text>
                      </View>
                      <View style={[styles.messageTop, { marginTop: 2 }]}>
                        <Text style={[typography.body, { color: colors.textPrimary, flex: 1 }]} numberOfLines={1}>
                          {chat.lastMessage?.is_deleted ? t("common.messageDeleted") : (chat.lastMessage?.content ?? "")}
                        </Text>
                        <View style={[styles.unreadPill, { backgroundColor: colors.brandFill, marginLeft: spacing.sm }]}>
                          <Text style={styles.badgeText}>{chat.unreadCount > 99 ? "99+" : chat.unreadCount}</Text>
                        </View>
                      </View>
                    </View>
                  </Pressable>
                ))}
              </View>
            )}
          </>
        ) : null}
      </ScrollView>

      <ContextMenu visible={!!menuCase} anchor={menuAnchor} title={menuCase?.title} actions={menuActions} onClose={() => setMenuCase(null)} />
    </SafeAreaView>
  );
}

type Theme = ReturnType<typeof useTheme>;

/** The month calendar (same as the Calendar page) in a card, with the
 * picked day's hearings, meetings and tasks listed right below it. */
function HomeMonthCalendar({ calendarOpen }: { calendarOpen: boolean }) {
  const { colors, spacing, radius } = useTheme();
  const [visibleMonth, setVisibleMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [selectedDate, setSelectedDate] = useState(() => startOfDay(new Date()));
  const [items, setItems] = useState<AgendaItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const from = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), 1);
      const to = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 0, 23, 59, 59, 999);
      listAgendaItems({ from, to })
        .then((rows) => {
          if (!active) return;
          setItems(rows);
          setError(null);
        })
        .catch((err) => active && setError(friendlyErrorMessage(err)))
        .finally(() => active && setIsLoading(false));
      return () => {
        active = false;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps -- attempt re-runs the load on "Try again"
    }, [visibleMonth, attempt]),
  );

  const today = new Date();
  const changeMonth = (delta: number) => {
    const next = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + delta, 1);
    setVisibleMonth(next);
    setIsLoading(true);
    const inCurrentMonth = next.getFullYear() === today.getFullYear() && next.getMonth() === today.getMonth();
    setSelectedDate(inCurrentMonth ? startOfDay(today) : next);
  };

  return (
    <View style={[styles.calendarCard, { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.md }]}>
      {calendarOpen ? (
        <MonthCalendar
          visibleMonth={visibleMonth}
          selectedDate={selectedDate}
          items={items}
          onSelectDate={setSelectedDate}
          onChangeMonth={changeMonth}
          onToday={() => {
            setSelectedDate(startOfDay(today));
            setVisibleMonth(new Date(today.getFullYear(), today.getMonth(), 1));
          }}
        />
      ) : null}
      <DayAgenda
        flush={!calendarOpen}
        selectedDate={selectedDate}
        items={items}
        isLoading={isLoading}
        error={error}
        onRetry={() => {
          setIsLoading(true);
          setAttempt((n) => n + 1);
        }}
      />
    </View>
  );
}

function SectionHeader({
  title,
  action,
  open,
  onToggle,
  colors,
  typography,
  spacing,
}: {
  title: string;
  action?: { label: string; onPress: () => void };
  /** With onToggle: an arrow, like Today's Schedule, hides/shows the section. */
  open?: boolean;
  onToggle?: () => void;
  colors: Theme["colors"];
  typography: Theme["typography"];
  spacing: Theme["spacing"];
}) {
  return (
    <View style={[styles.sectionHeader, { marginTop: spacing.xl, marginBottom: spacing.md }]}>
      {onToggle ? (
        <Pressable
          onPress={onToggle}
          accessibilityState={{ expanded: open }}
          style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}
        >
          <Text style={[typography.title, { color: colors.textPrimary }]}>{title}</Text>
          <Ionicons name={open ? "chevron-down" : "chevron-forward"} size={20} color={colors.textPrimary} />
        </Pressable>
      ) : (
        <Text style={[typography.title, { color: colors.textPrimary }]}>{title}</Text>
      )}
      {action ? (
        <Pressable onPress={action.onPress} hitSlop={8} style={{ minHeight: 44, justifyContent: "center", paddingLeft: 12 }}>
          <Text style={[typography.bodyStrong, { color: colors.textSecondary }]}>{action.label}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function HearingDayCard({
  date,
  hearings,
  highlighted,
  width,
  onOpenCalendar,
}: {
  date: Date;
  hearings: UpcomingHearing[];
  highlighted: boolean;
  width: number;
  onOpenCalendar: () => void;
}) {
  const { colors, spacing, radius, typography } = useTheme();
  const { t } = useTranslation();
  const fg = highlighted ? "#FFFFFF" : colors.textPrimary;
  const muted = highlighted ? "rgba(255,255,255,0.75)" : colors.textSecondary;
  const isMultiple = hearings.length > 1;
  const first = hearings[0];

  const days = Math.round((date.getTime() - startOfDay(new Date()).getTime()) / 86_400_000);
  const locale = dateLocale();
  const dayLabel = days === 0 ? t("common.today") : days === 1 ? t("common.tomorrow") : date.toLocaleDateString(locale, { weekday: "long" });
  const dateLabel = date.toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" });
  const time = (iso: string) => new Date(iso).toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });

  return (
    <Pressable
      // One hearing → straight to it. Several → the calendar for that day.
      onPress={() => (isMultiple ? onOpenCalendar() : router.push(`/(app)/hearings/${first.id}`))}
      style={({ pressed }) => [
        styles.card,
        {
          width,
          backgroundColor: highlighted ? colors.brandFill : colors.surface,
          borderRadius: radius.lg,
          padding: spacing.md,
          opacity: pressed ? 0.9 : 1,
        },
      ]}
    >
      <View style={styles.cardTop}>
        <View style={{ flexShrink: 1 }}>
          <Text style={[typography.bodyStrong, { color: fg }]}>{dayLabel}</Text>
          <Text style={[typography.caption, { color: muted }]}>{dateLabel}</Text>
        </View>
        <View style={[styles.countPill, { backgroundColor: highlighted ? "rgba(255,255,255,0.2)" : colors.surfaceAlt }]}>
          <Ionicons name="briefcase-outline" size={12} color={fg} />
          <Text style={[typography.label, { color: fg }]}>{hearings.length}</Text>
        </View>
      </View>

      {isMultiple ? (
        <>
          {hearings.slice(0, 2).map((h) => (
            <View key={h.id} style={{ marginTop: spacing.sm }}>
              <Text style={[typography.bodyStrong, { color: fg }]} numberOfLines={1}>
                {time(h.hearing_at)} · {h.cases?.title ?? t("common.hearing")}
              </Text>
              <Text style={[typography.caption, { color: muted }]} numberOfLines={1}>
                {[h.cases?.clients?.full_name, h.cases?.case_type && dataLabel(h.cases.case_type)].filter(Boolean).join(" · ") || "—"}
              </Text>
            </View>
          ))}
          <View style={[styles.openCalendar, { marginTop: spacing.md }]}>
            <Ionicons name="calendar-outline" size={16} color={highlighted ? "#FFFFFF" : colors.brand} />
            <Text style={[typography.label, { color: highlighted ? "#FFFFFF" : colors.brand }]}>
              {hearings.length > 2 ? t("home.moreCount", { count: hearings.length - 2 }) : ""}{t("home.openCalendar")}
            </Text>
          </View>
        </>
      ) : (
        <>
          <Text style={[typography.caption, { color: muted, marginTop: spacing.md }]}>
            {time(first.hearing_at)}
            {first.court ? ` · ${dataLabel(first.court)}` : ""}
          </Text>
          <Text style={[typography.bodyStrong, { color: fg, fontSize: 16, marginTop: 2 }]} numberOfLines={2}>
            {first.cases?.title ?? t("common.hearing")}
          </Text>
          <View style={[styles.detailRow, { marginTop: spacing.sm }]}>
            <Ionicons name="person-outline" size={14} color={muted} />
            <Text
              style={[typography.caption, { color: muted, flexShrink: 1 }]}
              numberOfLines={1}
            >
              {first.cases?.clients?.full_name ?? t("common.noClient")}
            </Text>
          </View>
          <View style={[styles.detailRow, { marginTop: 4 }]}>
            <Ionicons name="pricetag-outline" size={14} color={muted} />
            <Text style={[typography.caption, { color: muted, flexShrink: 1 }]} numberOfLines={1}>
              {first.cases?.case_type ? dataLabel(first.cases.case_type) : t("home.caseTypeNotSet")}
            </Text>
          </View>
        </>
      )}
    </Pressable>
  );
}

function CaseCard({
  item,
  pending,
  highlighted,
  width,
  onOpenCalendar,
  onMenu,
}: {
  item: CaseSummary;
  pending: number;
  highlighted: boolean;
  width: number;
  onOpenCalendar: (dateIso?: string) => void;
  onMenu: (anchor: MenuAnchor) => void;
}) {
  const { colors, spacing, radius, typography } = useTheme();
  const { t } = useTranslation();
  const menuButtonRef = useRef<ViewInstance>(null);
  const fg = highlighted ? "#FFFFFF" : colors.textPrimary;
  const muted = highlighted ? "rgba(255,255,255,0.75)" : colors.textSecondary;
  const faint = highlighted ? "rgba(255,255,255,0.55)" : colors.textSecondary;
  const dividerColor = highlighted ? "rgba(255,255,255,0.14)" : colors.border;
  const rowIconBg = highlighted ? "rgba(255,255,255,0.1)" : colors.surfaceAlt;
  const hasUpcoming = !!item.next_hearing_at && new Date(item.next_hearing_at) >= startOfDay(new Date());
  const pendingColor = pending > 0 ? (highlighted ? "#FFD28A" : colors.warning) : muted;

  return (
    <Pressable
      onPress={() => router.push(`/(app)/cases/${item.id}`)}
      style={({ pressed }) => [
        styles.card,
        {
          width,
          backgroundColor: highlighted ? colors.brandFill : colors.surface,
          borderRadius: radius.lg,
          padding: spacing.md,
          opacity: pressed ? 0.9 : 1,
        },
      ]}
    >
      <View style={styles.cardTop}>
        {item.case_type ? (
          <Text style={[typography.label, styles.overline, { color: colors.accent, flex: 1 }]} numberOfLines={1}>
            {dataLabel(item.case_type).toUpperCase()}
          </Text>
        ) : (
          <View style={{ flex: 1 }} />
        )}
        <Pressable onLongPress={holdLabel(t("caseMenu.options"))} ref={menuButtonRef} onPress={() => measureAnchor(menuButtonRef, onMenu)} hitSlop={10} accessibilityLabel={t("caseMenu.options")}>
          <Ionicons name="ellipsis-vertical" size={16} color={faint} />
        </Pressable>
      </View>

      <Text style={[typography.bodyStrong, { color: fg, fontSize: 16, marginTop: spacing.xs }]} numberOfLines={2}>
        {item.title}
      </Text>

      <View style={[styles.rowDivider, { marginTop: spacing.sm, borderTopColor: dividerColor }]} />

      <Pressable
        onPress={() =>
          hasUpcoming ? onOpenCalendar(item.next_hearing_at!) : router.push(`/(app)/hearings/new?caseId=${item.id}`)
        }
        hitSlop={4}
        style={styles.statRow}
        accessibilityLabel={hasUpcoming ? t("home.openNextHearing") : t("common.scheduleHearing")}
      >
        <View
          style={[
            styles.statIcon,
            { borderRadius: radius.sm },
            hasUpcoming ? { backgroundColor: rowIconBg } : [styles.statIconOutline, { borderColor: highlighted ? "rgba(255,255,255,0.35)" : colors.border }],
          ]}
        >
          <Ionicons name={hasUpcoming ? "calendar-outline" : "add"} size={13} color={hasUpcoming ? fg : faint} />
        </View>
        {hasUpcoming ? (
          <View style={{ flex: 1 }}>
            <Text style={[typography.caption, { color: faint, fontSize: 10 }]}>{t("common.nextHearing")}</Text>
            <Text style={[typography.bodyStrong, { color: fg, fontSize: 13 }]} numberOfLines={1}>
              {formatHearingDate(item.next_hearing_at!)}
            </Text>
          </View>
        ) : (
          <Text style={[typography.bodyStrong, { color: muted, fontSize: 13, flex: 1 }]}>{t("common.scheduleHearing")}</Text>
        )}
      </Pressable>

      <View style={[styles.rowDivider, { borderTopColor: dividerColor }]} />

      <Pressable
        onPress={() => router.push(`/(app)/ledger?clientId=${item.client_id}&caseId=${item.id}`)}
        hitSlop={4}
        style={[styles.statRow, { paddingBottom: 2 }]}
        accessibilityLabel={t("home.openTransactions")}
      >
        <View style={[styles.statIcon, { borderRadius: radius.sm, backgroundColor: rowIconBg }]}>
          <Ionicons name="wallet-outline" size={13} color={pendingColor} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[typography.caption, { color: faint, fontSize: 10 }]}>{t("common.pending")}</Text>
          <Text style={[typography.bodyStrong, { color: pendingColor, fontSize: 13 }]} numberOfLines={1}>
            {pending > 0 ? formatINR(pending) : t("common.noDues")}
          </Text>
        </View>
      </Pressable>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  badgeText: { color: "#FFFFFF", fontSize: 10, fontWeight: "700" },
  search: { flexDirection: "row", alignItems: "center" },
  titleRow: { flexDirection: "row", alignItems: "center" },
  bell: { padding: 6, marginLeft: 8 },
  bellDot: { position: "absolute", top: 5, right: 5, width: 10, height: 10, borderRadius: 5, borderWidth: 2 },
  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  todayRow: { flexDirection: "row", alignItems: "center", marginBottom: 8 },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  card: {
    shadowColor: "#0F172A",
    shadowOpacity: 0.06,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 },
  overline: { letterSpacing: 0.3 },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth },
  statRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8 },
  statIcon: { width: 24, height: 24, alignItems: "center", justifyContent: "center" },
  statIconOutline: { borderWidth: 1, borderStyle: "dashed" },
  countPill: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  openCalendar: { flexDirection: "row", alignItems: "center", gap: 6 },
  calendarCard: {
    shadowColor: "#0F172A",
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  detailRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  emptyMessages: { flexDirection: "row", alignItems: "center" },
  messageRow: { flexDirection: "row", alignItems: "center" },
  messageTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  unreadPill: { minWidth: 20, height: 20, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
});
