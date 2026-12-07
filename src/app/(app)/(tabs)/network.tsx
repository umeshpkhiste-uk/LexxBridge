import Ionicons from "@expo/vector-icons/Ionicons";
import { dialable } from "@/shared/lib/validation";
import { router, useFocusEffect, useLocalSearchParams, useNavigation } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, Linking, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Pressable, PressableText } from "@/shared/ui/Pressable";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  clearConversationForMe,
  setConversationPinned,
  sortPinnedFirst,
  ConversationSummary,
  getOrCreateConversation,
  listConversationsWithHidden,
  subscribeToMyMessages,
} from "@/features/messaging/api";
import { ConversationRow } from "@/features/messaging/ConversationRow";
import {
  ConnectionRow,
  getFollowerCounts,
  getMutualConnectionCounts,
  listMyConnections,
  listSuggestedAdvocates,
  PublicProfile,
  respondToConnection,
  searchAdvocates,
  sendConnectionRequest,
} from "@/features/network/api";
import { Avatar, ConnectStatus, mutualLabel, PortraitAvatar, PostCard, withAdvPrefix } from "@/features/network/NetworkCards";
import { SmallButton } from "@/features/network/SmallButton";
import { FeedPost, listFeed, toggleReaction } from "@/features/posts/api";
import { AdvocateProfile, getMyProfile } from "@/features/profile/api";
import { alertMessage, confirmAlert } from "@/shared/lib/alert";
import { friendlyErrorMessage } from "@/shared/lib/errors";
import { AppModal } from "@/shared/ui/AppModal";
import { SegmentedControl } from "@/shared/ui/SegmentedControl";
import { useSwipeTabs } from "@/shared/hooks/useSwipeTabs";
import { HomeButton } from "@/shared/ui/HomeButton";
import { ErrorView, LoadingView } from "@/shared/ui/LoadState";
import { RemoteImage } from "@/shared/ui/RemoteImage";
import { useTheme } from "@/shared/ui/theme";
import { holdLabel } from "@/shared/ui/HoldLabel";

type Segment = "feed" | "connections" | "messages";
const SEGMENTS: Segment[] = ["feed", "connections", "messages"];

export default function NetworkScreen() {
  const { colors, spacing, radius, typography } = useTheme();
  const { t } = useTranslation();
  const [segment, setSegment] = useState<Segment>("feed");

  // Other screens link here as /network?segment=messages to open a tab directly.
  const { segment: segmentParam } = useLocalSearchParams<{ segment?: string }>();
  const [appliedSegmentParam, setAppliedSegmentParam] = useState<string | undefined>(undefined);
  if (segmentParam !== appliedSegmentParam) {
    setAppliedSegmentParam(segmentParam);
    // "discover" is the old tab name — its content now lives under Connections.
    // Old tab names — Discover and Requests both live under Connections now.
    if (segmentParam === "discover" || segmentParam === "requests") setSegment("connections");
    else if (SEGMENTS.includes(segmentParam as Segment)) setSegment(segmentParam as Segment);
  }

  const [me, setMe] = useState<AdvocateProfile | null>(null);
  const [feed, setFeed] = useState<FeedPost[]>([]);
  const [suggested, setSuggested] = useState<PublicProfile[]>([]);
  const [connections, setConnections] = useState<ConnectionRow[]>([]);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  // People whose chat this user deleted (nothing new since) — kept out of
  // t("net.startConversation") as well, so a deleted chat is simply gone.
  const [hiddenChatPartners, setHiddenChatPartners] = useState<string[]>([]);
  const reloadConversations = useCallback(
    () =>
      listConversationsWithHidden()
        .then(({ conversations: list, hiddenPartnerIds }) => {
          setConversations(list);
          setHiddenChatPartners(hiddenPartnerIds);
        }),
    [],
  );
  const [isLoading, setIsLoading] = useState(true);
  // Sections that failed to load, so an empty list isn't mistaken for "you have none".
  const [loadErrors, setLoadErrors] = useState<Record<Segment, string | null>>({ feed: null, connections: null, messages: null });
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [search, setSearch] = useState("");
  const [searchResults, setSearchResults] = useState<PublicProfile[] | null>(null);
  const [chip, setChip] = useState<string | null>(null);
  const [mutualCounts, setMutualCounts] = useState<Record<string, number>>({});
  const [followerCounts, setFollowerCounts] = useState<Record<string, number>>({});
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(
    () =>
      Promise.allSettled([
        getMyProfile(),
        listFeed(),
        listSuggestedAdvocates(),
        listMyConnections(),
        reloadConversations(),
      ]).then(([profile, posts, people, conns, chats]) => {
        const errorOf = (...results: PromiseSettledResult<unknown>[]) => {
          const failed = results.find((r) => r.status === "rejected");
          return failed ? friendlyErrorMessage(failed.reason) : null;
        };
        setLoadErrors({ feed: errorOf(posts), connections: errorOf(people, conns), messages: errorOf(chats) });
        if (profile.status === "fulfilled") setMe(profile.value);
        if (posts.status === "fulfilled") setFeed(posts.value);
        if (people.status === "fulfilled") {
          setSuggested(people.value);
          const ids = people.value.map((p) => p.id);
          getMutualConnectionCounts(ids)
            .then((counts) => setMutualCounts((prev) => ({ ...prev, ...counts })))
            .catch(() => {});
          getFollowerCounts(ids)
            .then((counts) => setFollowerCounts((prev) => ({ ...prev, ...counts })))
            .catch(() => {});
        }
        if (conns.status === "fulfilled") setConnections(conns.value);
      }),
    [reloadConversations]
  );

  useFocusEffect(
    useCallback(() => {
      load().finally(() => setIsLoading(false));
    }, [load])
  );

  // Keep chat previews, ticks and unread badges live while this screen is open.
  useFocusEffect(
    useCallback(() => {
      let timer: ReturnType<typeof setTimeout> | null = null;
      const unsubscribe = subscribeToMyMessages(() => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          reloadConversations().catch(() => {});
        }, 400);
      });
      // The live feed misses what arrived while the app was in the background.
      const appState = AppState.addEventListener("change", (state) => {
        if (state === "active") reloadConversations().catch(() => {});
      });
      return () => {
        if (timer) clearTimeout(timer);
        unsubscribe();
        appState.remove();
      };
    }, [reloadConversations])
  );

  const onRefresh = () => {
    setIsRefreshing(true);
    load().finally(() => setIsRefreshing(false));
  };

  const clearSearch = () => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    setSearch("");
    setSearchResults(null);
    setChip(null);
  };

  // Each tab searches different things, so start fresh on switch — shared by
  // the segmented control and the left/right swipe gesture below.
  const changeSegment = (next: Segment) => {
    setSegment(next);
    clearSearch();
  };
  const swipeHandlers = useSwipeTabs(SEGMENTS, segment, changeSegment);
  const navigation = useNavigation();

  // Tapping the Network tab button — switching to it or re-tapping it while
  // already here — resets to Feed, so leaving it on Messages and coming
  // back later doesn't leave it stuck there. Doesn't fire for the
  // /network?segment=messages deep link (that's programmatic navigation,
  // not a tab-bar press) or for returning via the back arrow from a post/
  // profile screen.
  useEffect(() => {
    // expo-router's useNavigation() is typed generically and doesn't know
    // this screen sits directly under the bottom-tab navigator, so it
    // doesn't know about "tabPress" — it exists at runtime regardless.
    const unsubscribe = (navigation as any).addListener("tabPress", () => changeSegment("feed"));
    return unsubscribe;
    // changeSegment is re-created every render but only ever does the same
    // two setState calls — depending on it here would resubscribe constantly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigation]);

  // Bumped on every keystroke, so a slower earlier search (or one still
  // running when the box is cleared) can't replace the current results.
  const searchId = useRef(0);
  const onSearchChange = (text: string) => {
    const id = ++searchId.current;
    setSearch(text);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    if (!text.trim()) {
      setSearchResults(null);
      return;
    }
    if (segment !== "connections") return;
    searchTimer.current = setTimeout(() => {
      searchAdvocates(text)
        .then((results) => {
          if (id !== searchId.current) return null;
          setSearchResults(results);
          const ids = results.map((p) => p.id);
          getFollowerCounts(ids)
            .then((counts) => setFollowerCounts((prev) => ({ ...prev, ...counts })))
            .catch(() => {});
          return getMutualConnectionCounts(ids);
        })
        .then((counts) => counts && setMutualCounts((prev) => ({ ...prev, ...counts })))
        .catch(() => id === searchId.current && setSearchResults((prev) => prev ?? []));
    }, 300);
  };

  // Connection status per advocate, for Connect buttons.
  const statusById = useMemo(() => {
    const map = new Map<string, ConnectStatus>();
    for (const c of connections) {
      if (c.status === "accepted") map.set(c.otherParty.id, "accepted");
      else if (c.status === "pending") map.set(c.otherParty.id, "pending");
    }
    return map;
  }, [connections]);

  const nameQuery = search.trim().toLowerCase();
  const matchesName = (c: ConnectionRow) => !nameQuery || c.otherParty.full_name.toLowerCase().includes(nameQuery);
  const accepted = connections.filter((c) => c.status === "accepted");
  const incoming = connections.filter((c) => c.status === "pending" && c.isIncoming);
  const visibleAccepted = accepted.filter(matchesName);
  const visibleIncoming = incoming.filter(matchesName);
  const unreadMessages = conversations.reduce((sum, c) => sum + c.unreadCount, 0);
  const chattingWith = new Set([...conversations.map((c) => c.otherParty.id), ...hiddenChatPartners]);
  const connectionsWithoutChat = accepted.filter((c) => !chattingWith.has(c.otherParty.id));

  // Filter chips come from real data: your own courts/practice areas first,
  // then the most common ones among advocates on the network.
  const chips = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of suggested) for (const t of [...p.courts, ...p.practice_areas]) counts.set(t, (counts.get(t) ?? 0) + 1);
    const popular = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t);
    return [...new Set([...(me?.courts ?? []), ...(me?.practice_areas ?? []), ...popular])].slice(0, 8);
  }, [suggested, me]);

  const discoverList = useMemo(() => {
    // Suggestions skip people you're already connected to (they're listed
    // right above); explicit searches still show everyone who matches.
    const base = searchResults ?? suggested.filter((p) => statusById.get(p.id) !== "accepted");
    if (!chip) return base;
    const needle = chip.toLowerCase();
    return base.filter((p) => [...p.courts, ...p.practice_areas].some((t) => t.toLowerCase().includes(needle)));
  }, [searchResults, suggested, chip, statusById]);

  const handleEndorse = async (post: FeedPost) => {
    setFeed((prev) =>
      prev.map((p) =>
        p.id === post.id ? { ...p, liked_by_me: !p.liked_by_me, likes_count: p.likes_count + (p.liked_by_me ? -1 : 1) } : p
      )
    );
    try {
      await toggleReaction(post.id, "endorse", post.liked_by_me);
    } catch {
      load();
    }
  };

  const handleHeart = async (post: FeedPost) => {
    setFeed((prev) =>
      prev.map((p) =>
        p.id === post.id ? { ...p, hearted_by_me: !p.hearted_by_me, hearts_count: p.hearts_count + (p.hearted_by_me ? -1 : 1) } : p
      )
    );
    try {
      await toggleReaction(post.id, "heart", post.hearted_by_me);
    } catch {
      load();
    }
  };

  const handleEyes = async (post: FeedPost) => {
    setFeed((prev) =>
      prev.map((p) => (p.id === post.id ? { ...p, eyed_by_me: !p.eyed_by_me, eyes_count: p.eyes_count + (p.eyed_by_me ? -1 : 1) } : p))
    );
    try {
      await toggleReaction(post.id, "eyes", post.eyed_by_me);
    } catch {
      load();
    }
  };

  const handlePray = async (post: FeedPost) => {
    setFeed((prev) =>
      prev.map((p) => (p.id === post.id ? { ...p, prayed_by_me: !p.prayed_by_me, pray_count: p.pray_count + (p.prayed_by_me ? -1 : 1) } : p))
    );
    try {
      await toggleReaction(post.id, "pray", post.prayed_by_me);
    } catch {
      load();
    }
  };

  const bumpComments = (postId: string) =>
    setFeed((prev) => prev.map((p) => (p.id === postId ? { ...p, comments_count: p.comments_count + 1 } : p)));

  const dropComments = (postId: string) =>
    setFeed((prev) => prev.map((p) => (p.id === postId ? { ...p, comments_count: Math.max(0, p.comments_count - 1) } : p)));

  // Long-press on a chat in the Messages tab selects it, showing Pin and
  // Delete on its name line. Delete clears it from this user's list only;
  // the other person keeps their copy, and a new message from either side
  // starts the chat afresh. Pin keeps it at the top of this user's list.
  const [selectedChatId, setSelectedChatId] = useState<string | null>(null);
  const togglePinChat = async (conversation: ConversationSummary) => {
    const pin = !conversation.pinned_at;
    setSelectedChatId(null);
    setConversations((prev) =>
      sortPinnedFirst(prev.map((c) => (c.id === conversation.id ? { ...c, pinned_at: pin ? new Date().toISOString() : null } : c))),
    );
    try {
      await setConversationPinned(conversation.id, pin);
    } catch (err) {
      alertMessage(pin ? t("net.pinFailed") : t("net.unpinFailed"), friendlyErrorMessage(err));
    }
    reloadConversations().catch(() => {});
  };
  const confirmDeleteChat = (conversation: ConversationSummary) => {
    const name = withAdvPrefix(conversation.otherParty.full_name);
    setSelectedChatId(null);
    confirmAlert(
      t("net.deleteChatTitle", { name }),
      t("net.deleteChatBody", { name }),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("net.deleteChat"),
          style: "destructive",
          onPress: async () => {
            setConversations((prev) => prev.filter((c) => c.id !== conversation.id));
            setHiddenChatPartners((prev) => [...prev, conversation.otherParty.id]);
            try {
              await clearConversationForMe(conversation.id);
            } catch (err) {
              alertMessage(t("net.deleteChatFailed"), friendlyErrorMessage(err));
            }
            reloadConversations().catch(() => {});
          },
        },
      ],
    );
  };

  const handleConnect = async (profile: PublicProfile) => {
    setConnections((prev) => [
      { id: `optimistic-${profile.id}`, status: "pending", isIncoming: false, otherParty: { ...profile, phone: null } },
      ...prev,
    ]);
    try {
      await sendConnectionRequest(profile.id);
      load();
    } catch (err) {
      setConnections((prev) => prev.filter((c) => c.id !== `optimistic-${profile.id}`));
      alertMessage(t("net.requestFailed"), friendlyErrorMessage(err));
    }
  };

  const handleRespond = async (connection: ConnectionRow, accept: boolean) => {
    setConnections((prev) =>
      accept
        ? prev.map((c) => (c.id === connection.id ? { ...c, status: "accepted" } : c))
        : prev.filter((c) => c.id !== connection.id)
    );
    try {
      await respondToConnection(connection.id, accept);
    } catch {
      load();
    }
  };

  const openChat = async (otherId: string) => {
    try {
      const conversationId = await getOrCreateConversation(otherId);
      router.push(`/(app)/messages/${conversationId}`);
    } catch (err) {
      alertMessage(t("net.openChatFailed"), friendlyErrorMessage(err));
    }
  };

  const isSegmentEmpty = {
    feed: feed.length === 0,
    connections: connections.length === 0 && suggested.length === 0,
    messages: conversations.length === 0,
  }[segment];

  const myName = me ? withAdvPrefix(me.full_name) : "";
  const myForum = me?.courts[0] ?? me?.city ?? null;
  const searchBar = (placeholder: string) => (
    <View style={[styles.search, { backgroundColor: colors.surface, borderRadius: radius.sm, borderColor: colors.border }]}>
      <Ionicons name="search" size={20} color={colors.textSecondary} />
      <TextInput
        value={search}
        onChangeText={onSearchChange}
        placeholder={placeholder}
        placeholderTextColor={colors.textSecondary}
        style={[typography.body, { flex: 1, color: colors.textPrimary, paddingVertical: 11, marginLeft: spacing.sm }]}
        returnKeyType="search"
        clearButtonMode="while-editing"
        autoCorrect={false}
      />
    </View>
  );
  const emptyText = (text: string) => (
    <Text style={[typography.body, { color: colors.textSecondary, textAlign: "center", marginTop: spacing.xl }]}>{text}</Text>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={["top"]}>
      {/* Header: screen title (matching Cases/Calendar — same paddingTop/paddingHorizontal
          so the header lines up at the same height), then who you are on the network */}
      <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.lg, backgroundColor: colors.background }}>
        <View style={styles.titleRow}>
          <Text style={[typography.title, { color: colors.textPrimary }]}>{t("tabs.network")}</Text>
          <HomeButton color={colors.textSecondary} />
        </View>
        <Pressable onPress={() => router.push("/(app)/(tabs)/profile")} style={[styles.headerLeft, { gap: spacing.sm, marginTop: spacing.md }]}>
          <Avatar name={me?.full_name ?? "?"} photoUrl={me?.profile_photo_url} size={36} userId={me?.id} />
          <View style={{ flexShrink: 1 }}>
            <View style={styles.inline}>
              <Text style={[typography.bodyStrong, { color: colors.brand, flexShrink: 1 }]} numberOfLines={1}>
                {myName}
              </Text>
              {me?.verification_status === "verified" ? <Ionicons name="shield-checkmark" size={14} color={colors.accent} /> : null}
            </View>
            {myForum ? (
              <View style={[styles.forumChip, { backgroundColor: colors.surfaceAlt, borderRadius: 4 }]}>
                <Text style={[typography.caption, { color: colors.textSecondary, fontSize: 10, fontWeight: "700", textTransform: "uppercase" }]} numberOfLines={1}>
                  {myForum}
                </Text>
              </View>
            ) : null}
          </View>
        </Pressable>
      </View>

      {/* Left/right swipe moves between Feed / Connections / Messages, in
          addition to tapping the segmented control above. */}
      <View style={{ flex: 1 }} {...swipeHandlers}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 120 }}
        keyboardShouldPersistTaps="handled"
        stickyHeaderIndices={[0]}
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} tintColor={colors.brand} />}
      >
        {/* 0 — Sticky tabs */}
        <View style={{ backgroundColor: colors.background, paddingTop: spacing.sm }}>
          {/* Three equal tabs that always fit the screen width; only new
              requests / unread messages add a short count. */}
          <SegmentedControl
            segments={[
              { key: "feed", label: t("net.feed") },
              { key: "connections", label: incoming.length ? t("net.connectionsCount", { count: incoming.length }) : t("net.connections") },
              { key: "messages", label: unreadMessages ? t("net.messagesCount", { count: unreadMessages }) : t("net.messages") },
            ]}
            value={segment}
            onChange={(key) => changeSegment(key as Segment)}
            style={{ marginBottom: spacing.sm, marginHorizontal: spacing.md }}
          />
        </View>

        {/* 1 — Content */}
        <View style={{ paddingHorizontal: spacing.md, gap: spacing.md }}>
          {isLoading ? (
            <LoadingView style={{ marginTop: spacing.lg }} />
          ) : loadErrors[segment] && isSegmentEmpty ? (
            <ErrorView
              message={loadErrors[segment]}
              onRetry={() => {
                setIsLoading(true);
                load().finally(() => setIsLoading(false));
              }}
              style={{ marginTop: spacing.lg }}
            />
          ) : segment === "feed" ? (
            <>
              {feed.length === 0
                ? emptyText(
                    accepted.length === 0
                      ? t("net.feedEmptyConnect")
                      : t("net.feedEmpty"),
                  )
                : null}
              {feed.length === 0 && accepted.length === 0 ? (
                <View style={{ alignItems: "center" }}>
                  <SmallButton icon="people-outline" label={t("net.findColleagues")} filled onPress={() => setSegment("connections")} />
                </View>
              ) : null}
              {feed.map((post) => (
                <PostCard
                  key={post.id}
                  post={post}
                  onToggleEndorse={() => handleEndorse(post)}
                  onToggleHeart={() => handleHeart(post)}
                  onToggleEyes={() => handleEyes(post)}
                  onTogglePray={() => handlePray(post)}
                  onCommentAdded={() => bumpComments(post.id)}
                  onCommentRemoved={() => dropComments(post.id)}
                  isOwn={post.author_id === me?.id}
                  onEdited={(update) => setFeed((prev) => prev.map((p) => (p.id === post.id ? { ...p, ...update } : p)))}
                  onDeleted={() => setFeed((prev) => prev.filter((p) => p.id !== post.id))}
                />
              ))}
            </>
          ) : segment === "connections" ? (
            <>
              {searchBar(t("net.searchPlaceholder"))}
              {chips.length ? (
                <SegmentedControl
                  scrollable
                  segments={[{ key: "__all", label: t("net.all") }, ...chips.map((c) => ({ key: c, label: c }))]}
                  value={chip ?? "__all"}
                  onChange={(key) => setChip(key === "__all" ? null : key)}
                  // The content column has side padding; let the row run edge to edge.
                  style={{ marginHorizontal: -spacing.md, marginTop: -spacing.sm, marginBottom: 0 }}
                />
              ) : null}
              {/* Your connections (hidden while searching/filtering so results come first) */}
              {/* Requests you've received — only shown when there are any. */}
              {visibleIncoming.length && !chip ? (
                <>
                  <Text style={[typography.subtitle, { color: colors.brand }]}>Connection requests ({visibleIncoming.length})</Text>
                  {visibleIncoming.map((c) => (
                    <PersonRow
                      key={c.id}
                      userId={c.otherParty.id}
                      name={c.otherParty.full_name}
                      photoUrl={c.otherParty.profile_photo_url}
                      subtitle={t("net.wantsToConnect")}
                      onPress={() => router.push(`/(app)/network/${c.otherParty.id}`)}
                      right={
                        <View style={{ flexDirection: "row", gap: 6 }}>
                          <SmallButton icon="checkmark" label={t("net.accept")} filled onPress={() => handleRespond(c, true)} />
                          <SmallButton icon="close" label="" accessibilityLabel={t("net.decline")} onPress={() => handleRespond(c, false)} />
                        </View>
                      }
                    />
                  ))}
                </>
              ) : null}

              {/* Only shown once there's someone to list — no empty placeholder row. */}
              {!chip && visibleAccepted.length > 0 ? (
                <>
                  <Text style={[typography.subtitle, { color: colors.brand, marginTop: visibleIncoming.length ? spacing.sm : 0 }]}>
                    {nameQuery ? t("net.yourConnectionsFiltered", { shown: visibleAccepted.length, total: accepted.length }) : t("net.yourConnections", { count: accepted.length })}
                  </Text>
                  {visibleAccepted.map((c) => (
                      <PersonRow
                        key={c.id}
                        userId={c.otherParty.id}
                        name={c.otherParty.full_name}
                        photoUrl={c.otherParty.profile_photo_url}
                        onPress={() => openChat(c.otherParty.id)}
                        right={
                          <View style={{ flexDirection: "row", gap: 6 }}>
                            {c.otherParty.phone ? (
                              <SmallButton
                                icon="call-outline"
                                label=""
                                accessibilityLabel={t("net.call")}
                                onPress={() => Linking.openURL(`tel:${dialable(c.otherParty.phone)}`)}
                              />
                            ) : null}
                            <SmallButton
                              icon="chatbubble-ellipses-outline"
                              label=""
                              accessibilityLabel={t("net.message")}
                              onPress={() => openChat(c.otherParty.id)}
                            />
                          </View>
                        }
                      />
                  ))}
                </>
              ) : null}

              {/* Find colleagues — search results, chip filter, or suggestions */}
              <View style={[styles.sectionHeader, { marginTop: !chip && (visibleAccepted.length > 0 || visibleIncoming.length > 0) ? spacing.md : 0 }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[typography.subtitle, { color: colors.brand }]}>
                    {search.trim() ? t("net.searchResults") : chip ? chip : t("net.findColleagues")}
                  </Text>
                  <Text style={[typography.caption, { color: colors.textSecondary }]}>
                    {search.trim() || chip ? t("net.advocateCount", { count: discoverList.length }) : t("net.youMayKnow")}
                  </Text>
                </View>
                {chip ? (
                  <PressableText style={[typography.label, { color: colors.accent, marginRight: spacing.sm }]} onPress={() => setChip(null)}>
                    {t("net.clearFilter")}
                  </PressableText>
                ) : null}
              </View>
              {discoverList.length === 0 ? (
                <Text style={[typography.body, { color: colors.textSecondary }]}>
                  {chip || search ? t("net.noMatch") : t("net.noneYet")}
                </Text>
              ) : (
                <View style={{ gap: spacing.sm }}>
                  {discoverList.map((p) => (
                    <ColleagueRow
                      key={p.id}
                      profile={p}
                      status={statusById.get(p.id) ?? "none"}
                      mutualCount={mutualCounts[p.id]}
                      followerCount={followerCounts[p.id]}
                      onConnect={() => handleConnect(p)}
                    />
                  ))}
                </View>
              )}
            </>
          ) : conversations.length === 0 && connectionsWithoutChat.length === 0 ? (
            <View style={{ alignItems: "center", gap: spacing.sm, marginTop: spacing.xl, paddingHorizontal: spacing.lg }}>
              <View style={[styles.emptyIcon, { backgroundColor: colors.surfaceAlt }]}>
                <Ionicons name="chatbubbles-outline" size={32} color={colors.brand} />
              </View>
              <Text style={[typography.subtitle, { color: colors.textPrimary }]}>{t("net.noChats")}</Text>
              <Text style={[typography.body, { color: colors.textSecondary, textAlign: "center" }]}>
                {t("net.noChatsBody")}
              </Text>
              <SmallButton icon="people-outline" label={t("net.findColleagues")} filled onPress={() => setSegment("connections")} />
            </View>
          ) : (
            <>
              {conversations.map((c) => (
                <ConversationRow
                  key={c.id}
                  conversation={c}
                  myId={me?.id ?? null}
                  // While a chat is selected, a tap anywhere on the list just
                  // clears the selection instead of opening a chat.
                  onPress={() => (selectedChatId ? setSelectedChatId(null) : router.push(`/(app)/messages/${c.id}`))}
                  onLongPress={() => setSelectedChatId(c.id)}
                  selected={selectedChatId === c.id}
                  onPin={() => togglePinChat(c)}
                  onDelete={() => confirmDeleteChat(c)}
                />
              ))}

              {/* Accepted connections you haven't chatted with yet */}
              {connectionsWithoutChat.length ? (
                <Text style={[typography.label, { color: colors.textSecondary, textTransform: "uppercase", marginTop: conversations.length ? spacing.sm : 0 }]}>
                  {t("net.startConversation")}
                </Text>
              ) : null}
              {connectionsWithoutChat.map((c) => (
                <PersonRow
                  key={c.id}
                  userId={c.otherParty.id}
                  name={c.otherParty.full_name}
                  photoUrl={c.otherParty.profile_photo_url}
                  subtitle={t("net.connectedSayHello")}
                  onPress={() => openChat(c.otherParty.id)}
                  right={<SmallButton icon="chatbubble-ellipses-outline" label={t("net.startChat")} filled onPress={() => openChat(c.otherParty.id)} />}
                />
              ))}
            </>
          )}
        </View>
      </ScrollView>
      </View>

      {segment === "feed" ? (
        <Pressable
          onLongPress={holdLabel(t("net.newPost"))}
          onPress={() => router.push("/(app)/posts/new")}
          style={({ pressed }) => [styles.publish, { backgroundColor: colors.brandFill, opacity: pressed ? 0.9 : 1 }]}
          accessibilityLabel={t("net.newPost")}
        >
          <Ionicons name="create-outline" size={24} color={colors.accent} />
        </Pressable>
      ) : null}
    </SafeAreaView>
  );
}

/** Colleague row: avatar, name, mutual and follower
 * counts, and a compact connect action — no bio/specialty/tags. */
function ColleagueRow({
  profile,
  status,
  mutualCount,
  followerCount,
  onConnect,
}: {
  profile: PublicProfile;
  status: ConnectStatus;
  mutualCount?: number;
  followerCount?: number;
  onConnect: () => void;
}) {
  const { colors, spacing, radius, typography } = useTheme();
  const { t } = useTranslation();
  const mutual = mutualLabel(mutualCount);
  return (
    <Pressable
      onPress={() => router.push(`/(app)/network/${profile.id}`)}
      style={({ pressed }) => [
        styles.personRow,
        { backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.md, opacity: pressed ? 0.8 : 1 },
      ]}
    >
      <PortraitAvatar name={profile.full_name} photoUrl={profile.profile_photo_url} size={44} verified={profile.is_verified} userId={profile.id} />
      <View style={{ flex: 1, marginHorizontal: spacing.md }}>
        <Text style={[typography.bodyStrong, { color: colors.brand }]} numberOfLines={1}>
          {withAdvPrefix(profile.full_name)}
        </Text>
        <Text style={[typography.caption, { color: colors.textSecondary }]} numberOfLines={1}>
          {mutual ?? t("net.noMutual")}
          {followerCount !== undefined ? t("net.followers", { count: followerCount }) : ""}
        </Text>
      </View>
      {status === "none" ? (
        <SmallButton icon="person-add-outline" label="" accessibilityLabel={t("net.connect")} onPress={onConnect} />
      ) : (
        <Ionicons
          name={status === "accepted" ? "people" : "time-outline"}
          size={18}
          color={colors.textSecondary}
          accessibilityLabel={status === "accepted" ? t("net.connected") : t("net.requested")}
        />
      )}
    </Pressable>
  );
}

function PersonRow({
  userId,
  name,
  photoUrl,
  subtitle,
  onPress,
  right,
  bold,
}: {
  userId: string;
  name: string;
  photoUrl: string | null;
  subtitle?: string;
  onPress: () => void;
  right?: React.ReactNode;
  bold?: boolean;
}) {
  const { colors, spacing, radius, typography } = useTheme();
  const { t } = useTranslation();
  const [viewerOpen, setViewerOpen] = useState(false);

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.personRow,
        { backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.md, opacity: pressed ? 0.8 : 1 },
      ]}
    >
      {photoUrl ? (
        <Pressable onPress={() => setViewerOpen(true)} hitSlop={4} accessibilityLabel={t("net.viewPhoto", { name })}>
          <Avatar name={name} photoUrl={photoUrl} size={44} userId={userId} />
        </Pressable>
      ) : (
        <Avatar name={name} photoUrl={photoUrl} size={44} userId={userId} />
      )}
      <View style={{ flex: 1, marginHorizontal: spacing.md }}>
        <Text style={[typography.bodyStrong, { color: colors.brand }]} numberOfLines={1}>
          {name}
        </Text>
        {subtitle ? (
          <Text
            style={[typography.caption, { color: bold ? colors.textPrimary : colors.textSecondary, fontWeight: bold ? "600" : "400" }]}
            numberOfLines={1}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}

      {photoUrl ? (
        <AppModal visible={viewerOpen} transparent animationType="fade" onRequestClose={() => setViewerOpen(false)}>
          <Pressable style={styles.photoViewer} onPress={() => setViewerOpen(false)} accessibilityLabel={t("net.closePhoto", { name })}>
            <RemoteImage uri={photoUrl} style={styles.photoViewerImage} contentFit="contain" />
          </Pressable>
        </AppModal>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  headerLeft: { flexDirection: "row", alignItems: "center", flexShrink: 1 },
  inline: { flexDirection: "row", alignItems: "center", gap: 4 },
  forumChip: { alignSelf: "flex-start", paddingHorizontal: 6, paddingVertical: 1, marginTop: 2 },
  dot: { position: "absolute", top: 1, right: 1, width: 8, height: 8, borderRadius: 4 },
  search: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, borderWidth: StyleSheet.hairlineWidth },
  sectionHeader: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" },
  personRow: { flexDirection: "row", alignItems: "center" },
  photoViewer: { flex: 1, backgroundColor: "rgba(0,0,0,0.95)", alignItems: "center", justifyContent: "center" },
  photoViewerImage: { width: "100%", height: "80%" },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center" },
  countPill: { minWidth: 20, height: 20, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  publish: {
    position: "absolute",
    right: 16,
    bottom: 16,
    width: 56,
    height: 56,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
    shadowColor: "#0F172A",
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
});
