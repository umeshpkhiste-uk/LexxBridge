import Ionicons from "@expo/vector-icons/Ionicons";
import { requestPhotoAccess, showPermissionDenied } from "@/shared/lib/photoAccess";
import { dialable } from "@/shared/lib/validation";
import * as Clipboard from "expo-clipboard";
import * as DocumentPicker from "expo-document-picker";
import { UPLOAD_FILE_TYPES } from "@/shared/lib/fileTypes";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, FlatList, KeyboardAvoidingView, Linking, Platform, StyleSheet, Text, TextInput, View, type TextInputInstance, type TextInputKeyPressEvent, type ViewInstance } from "react-native";
import { Pressable } from "@/shared/ui/Pressable";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/features/auth/AuthProvider";
import { blockAdvocate, hasBlockedMe, isBlocked } from "@/features/blocking/api";
import {
  Attachment,
  ChatPartner,
  deleteMessage,
  editMessage,
  getChatPartner,
  listMessages,
  markConversationRead,
  Message,
  openAttachment,
  subscribeToConversation,
} from "@/features/messaging/api";
import { ChatBubble, ChatMessage } from "@/features/messaging/ChatBubble";
import { setActiveConversation } from "@/features/notifications/activeChat";
import { buildChatItems, messagePreview } from "@/features/messaging/chatFormat";
import { discardMessage, queueMessage, retryMessage, subscribeDelivered, subscribePending } from "@/features/messaging/pendingMessages";
import { alertMessage, confirmAlert } from "@/shared/lib/alert";
import { friendlyErrorMessage } from "@/shared/lib/errors";
import { Avatar, withAdvPrefix } from "@/features/network/NetworkCards";
import { useIsOnline } from "@/features/presence/PresenceProvider";
import { SheetAction } from "@/shared/ui/ActionSheet";
import { AppModal } from "@/shared/ui/AppModal";
import { anchorFromEvent, ContextMenu, measureAnchor, MenuAnchor } from "@/shared/ui/ContextMenu";
import { LoadState } from "@/shared/ui/LoadState";
import { RemoteImage } from "@/shared/ui/RemoteImage";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/shared/ui/theme";
import { IMAGE_MAX_SIDE, shrinkImage } from "@/shared/lib/shrinkImage";
import { holdLabel } from "@/shared/ui/HoldLabel";

const EDIT_WINDOW_MS = 15 * 60 * 1000;
const DELETE_FOR_EVERYONE_WINDOW_MS = 24 * 60 * 60 * 1000;

/** Like WhatsApp, a sent message can only be edited for a short while. */
function isWithinEditWindow(createdAt: string) {
  return Date.now() - new Date(createdAt).getTime() < EDIT_WINDOW_MS;
}

/** t("chat.deleteForEveryone") only stays offered to the sender for 24 hours
 * after sending — past that it disappears from the menu entirely. The
 * message itself is never auto-deleted; only this option expires. */
function isWithinDeleteForEveryoneWindow(createdAt: string) {
  return Date.now() - new Date(createdAt).getTime() < DELETE_FOR_EVERYONE_WINDOW_MS;
}

/** WhatsApp-style 1-to-1 chat with a connected advocate. */
export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, spacing, radius, typography } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  const { session } = useAuth();
  const myId = session?.user.id ?? null;

  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [pending, setPending] = useState<ChatMessage[]>([]);
  const [partner, setPartner] = useState<ChatPartner | null>(null);
  // After a block either way the database refuses every message, so the box
  // gave only "Something went wrong" and failed messages that kept retrying.
  const [blockState, setBlockState] = useState<"none" | "iBlocked" | "blockedMe">("none");
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const [attachment, setAttachment] = useState<Attachment | null>(null);
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [menu, setMenu] = useState<{ anchor: MenuAnchor; title: string; actions: SheetAction[] } | null>(null);
  const [attachMenu, setAttachMenu] = useState<MenuAnchor | null>(null);
  const [chatMenu, setChatMenu] = useState<MenuAnchor | null>(null);
  const [viewerUri, setViewerUri] = useState<string | null>(null);
  const [showJump, setShowJump] = useState(false);

  const listRef = useRef<FlatList>(null);
  const inputRef = useRef<TextInputInstance>(null);
  const chatMenuButtonRef = useRef<ViewInstance>(null);
  const attachButtonRef = useRef<ViewInstance>(null);
  const channelRef = useRef<ReturnType<typeof subscribeToConversation> | null>(null);
  const typingSentAt = useRef(0);
  const typingStopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // handleSend clears `draft` synchronously but React doesn't flush that
  // until the next render, so a same-frame double-tap on Send (or Enter plus
  // a tap) can both read the old draft and each queue their own message.
  // This ref blocks the second call synchronously, same frame.
  const isSendingRef = useRef(false);
  const partnerTypingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isPartnerOnline = useIsOnline(partner?.id ?? null);

  // Messages that arrive (live, or our own just delivered) while the first
  // load is still running; they used to be dropped, so a message sent in
  // that moment was missing until the chat was reopened.
  const earlyArrivals = useRef(new Map<string, ChatMessage>());
  const upsert = useCallback((incoming: ChatMessage) => {
    setMessages((prev) => {
      if (!prev) {
        earlyArrivals.current.set(incoming.id, incoming);
        return prev;
      }
      const index = prev.findIndex((m) => m.id === incoming.id);
      if (index === -1) return [...prev, incoming].sort((a, b) => a.created_at.localeCompare(b.created_at));
      const next = [...prev];
      next[index] = { ...next[index], ...incoming };
      return next;
    });
  }, []);

  // While this chat is open, its messages don't pop up as banners.
  useEffect(() => {
    setActiveConversation(id);
    return () => setActiveConversation(null);
  }, [id]);

  // Initial load + live updates (new messages, edits, deletes, read ticks, typing).
  useEffect(() => {
    let active = true;
    earlyArrivals.current.clear();
    Promise.all([listMessages(id), getChatPartner(id)])
      .then(([rows, other]) => {
        if (!active) return;
        const loaded = new Set(rows.map((m) => m.id));
        const missed = [...earlyArrivals.current.values()].filter((m) => !loaded.has(m.id));
        earlyArrivals.current.clear();
        setMessages(missed.length ? [...rows, ...missed].sort((a, b) => a.created_at.localeCompare(b.created_at)) : rows);
        setPartner(other);
        Promise.all([isBlocked(other.id), hasBlockedMe(other.id)])
          .then(([iBlocked, blockedMe]) => active && setBlockState(iBlocked ? "iBlocked" : blockedMe ? "blockedMe" : "none"))
          .catch(() => {});
        markConversationRead(id).catch(() => {});
      })
      .catch((err) => active && setError(friendlyErrorMessage(err)));

    const channel = subscribeToConversation(id, {
      onUpsert: (message: Message) => {
        upsert(message);
        if (message.sender_id !== myId && !message.read_at) markConversationRead(id).catch(() => {});
        if (message.sender_id !== myId) setPartnerTyping(false);
      },
      onTyping: (userId, isTyping) => {
        if (userId === myId) return;
        setPartnerTyping(isTyping);
        if (partnerTypingTimer.current) clearTimeout(partnerTypingTimer.current);
        // Drop "typing…" if the stop signal never arrives.
        if (isTyping) partnerTypingTimer.current = setTimeout(() => setPartnerTyping(false), 5000);
      },
    });
    channelRef.current = channel;

    return () => {
      active = false;
      channel.unsubscribe();
      channelRef.current = null;
      if (typingStopTimer.current) clearTimeout(typingStopTimer.current);
      if (partnerTypingTimer.current) clearTimeout(partnerTypingTimer.current);
    };
  }, [id, myId, upsert, attempt]);

  // Back from the background (phone locked, another app): the live
  // connection drops meanwhile and doesn't replay what it missed, so messages
  // sent in that time only appeared after leaving and reopening the chat.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      listMessages(id)
        .then((rows) => {
          rows.forEach(upsert);
          if (rows.some((m) => m.sender_id !== myId && !m.read_at)) markConversationRead(id).catch(() => {});
        })
        .catch(() => {});
    });
    return () => sub.remove();
  }, [id, myId, upsert]);

  const retryLoad = () => {
    setError(null);
    setAttempt((n) => n + 1);
  };

  // The outbox (queued/failed/offline messages) lives outside this screen so
  // it survives navigating away and back, and keeps retrying in the
  // background as connectivity comes and goes.
  useEffect(() => {
    const unsubPending = subscribePending(id, setPending);
    const unsubDelivered = subscribeDelivered(id, upsert);
    return () => {
      unsubPending();
      unsubDelivered();
    };
  }, [id, upsert]);

  const allMessages = useMemo(() => [...(messages ?? []), ...pending], [messages, pending]);
  const byId = useMemo(() => new Map(allMessages.map((m) => [m.id, m])), [allMessages]);
  const items = useMemo(() => buildChatItems(allMessages), [allMessages]);

  const signalTyping = (text: string) => {
    if (!myId || !channelRef.current) return;
    const now = Date.now();
    if (text && now - typingSentAt.current > 2000) {
      typingSentAt.current = now;
      channelRef.current.sendTyping(myId, true);
    }
    if (typingStopTimer.current) clearTimeout(typingStopTimer.current);
    typingStopTimer.current = setTimeout(() => {
      typingSentAt.current = 0;
      channelRef.current?.sendTyping(myId, false);
    }, text ? 3000 : 0);
  };

  const onChangeDraft = (text: string) => {
    setDraft(text);
    if (!editing) signalTyping(text);
  };

  const handleSend = async () => {
    if (isSendingRef.current) return;
    isSendingRef.current = true;
    setTimeout(() => {
      isSendingRef.current = false;
    }, 400);

    const text = draft.trim();
    if (editing) {
      if (!text) return;
      const target = editing;
      setEditing(null);
      setDraft("");
      upsert({ ...target, content: text, edited_at: new Date().toISOString() });
      editMessage(id, target.id, text).catch((err) => {
        upsert(target);
        alertMessage(t("chat.editFailed"), friendlyErrorMessage(err));
      });
      return;
    }
    if (!text && !attachment) return;
    if (!myId) return;

    const file = attachment;
    const temp: ChatMessage = {
      id: `temp-${Date.now()}`,
      conversation_id: id,
      sender_id: myId,
      content: text,
      is_undecryptable: false,
      is_deleted: false,
      read_at: null,
      created_at: new Date().toISOString(),
      edited_at: null,
      reply_to_id: replyTo?.id ?? null,
      attachment_path: null,
      attachment_kind: file?.kind ?? null,
      attachment_name: file?.name ?? null,
      attachment_size: file?.size ?? null,
      attachment_mime: file?.mimeType ?? null,
      localStatus: "sending",
      localUri: file?.kind === "image" ? file.uri : undefined,
    };
    setDraft("");
    setReplyTo(null);
    setAttachment(null);
    signalTyping("");
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
    queueMessage(id, temp, file).catch((err) => {
      alertMessage(t("chat.sendFailed"), friendlyErrorMessage(err));
    });
  };

  /** Web only — a hardware keyboard makes Enter a natural "send" shortcut,
   * the way every web chat app treats it (Shift+Enter still inserts a
   * newline). Native keeps Enter as a newline: there's no keyboard-driven
   * send convention on a phone, and the on-screen return key already does
   * what users expect for a multiline message box. */
  const onComposerKeyPress = (event: TextInputKeyPressEvent) => {
    if (Platform.OS !== "web") return;
    const nativeEvent = event.nativeEvent as unknown as { key: string; shiftKey?: boolean };
    if (nativeEvent.key !== "Enter" || nativeEvent.shiftKey) return;
    event.preventDefault();
    if (canSend) handleSend();
  };

  const retry = (message: ChatMessage) => {
    retryMessage(id, message.id)?.catch((err) => {
      alertMessage(t("chat.sendFailed"), friendlyErrorMessage(err));
    });
  };

  const pickImage = async (source: "library" | "camera") => {
    const permission =
      source === "camera" ? await ImagePicker.requestCameraPermissionsAsync() : await requestPhotoAccess();
    if (!permission) return; // chose "Don't allow"
    if (!permission.granted) {
      showPermissionDenied(t("common.permissionNeeded"), t(source === "camera" ? "chat.cameraPermission" : "chat.photoPermission"), permission);
      return;
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 0.7 };
    const result = source === "camera" ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    const asset = result.canceled ? null : result.assets[0];
    if (!asset) return;
    const photo = await shrinkImage(asset, IMAGE_MAX_SIDE.photo);
    const shrunk = photo.uri !== asset.uri;
    setAttachment({
      uri: photo.uri,
      // Re-encoded photos are JPEG now, so the name follows suit.
      name: shrunk ? `${(asset.fileName ?? `photo-${Date.now()}`).replace(/\.[^.]+$/, "")}.jpg` : (asset.fileName ?? `photo-${Date.now()}.jpg`),
      mimeType: photo.mimeType,
      size: shrunk ? undefined : asset.fileSize,
      kind: "image",
    });
    inputRef.current?.focus();
  };

  const pickDocument = async () => {
    const result = await DocumentPicker.getDocumentAsync({ type: UPLOAD_FILE_TYPES, copyToCacheDirectory: true });
    const file = result.canceled ? null : result.assets?.[0];
    if (!file) return;
    if (file.size && file.size > 25 * 1024 * 1024) {
      alertMessage(t("chat.fileTooLarge"), t("chat.fileLimit"));
      return;
    }
    setAttachment({
      uri: file.uri,
      name: file.name,
      mimeType: file.mimeType ?? "application/octet-stream",
      size: file.size ?? undefined,
      kind: file.mimeType?.startsWith("image/") ? "image" : "file",
    });
  };

  const openFile = async (message: ChatMessage) => {
    if (!message.attachment_path) return;
    try {
      await openAttachment(message);
    } catch (err) {
      alertMessage(t("chat.openFileFailed"), friendlyErrorMessage(err));
    }
  };

  const confirmDelete = (message: ChatMessage) =>
    confirmAlert(t("chat.deleteTitle"), t("chat.deleteBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("chat.deleteForEveryone"),
        style: "destructive",
        onPress: async () => {
          upsert({ ...message, is_deleted: true, content: "[deleted]", attachment_path: null, attachment_kind: null });
          try {
            await deleteMessage(message);
          } catch (err) {
            upsert(message);
            alertMessage(t("chat.deleteFailed"), friendlyErrorMessage(err));
          }
        },
      },
    ]);

  const explainUndecryptable = (message: ChatMessage) =>
    alertMessage(
      t("chat.unavailable"),
      `${message.content} ${t("chat.unavailableBody")}`
    );

  const scrollToMessage = (messageId: string) => {
    const index = items.findIndex((i) => i.type === "message" && i.message.id === messageId);
    if (index >= 0) listRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0.5 });
  };

  const messageActions = (message: ChatMessage): SheetAction[] => {
    // Nothing to reply to, copy or edit — it's an explanatory placeholder,
    // not real content (rendered separately and never long-pressable, but
    // guarded here too in case this is ever reached another way).
    if (message.is_undecryptable) return [];
    const isMine = message.sender_id === myId;
    const isSaved = !message.localStatus;
    const actions: SheetAction[] = [];
    if (isSaved) {
      actions.push({
        label: t("chat.reply"),
        icon: "arrow-undo-outline",
        onPress: () => {
          setEditing(null);
          setReplyTo(message);
          inputRef.current?.focus();
        },
      });
    }
    if (message.content) {
      actions.push({ label: t("chat.copy"), icon: "copy-outline", onPress: () => Clipboard.setStringAsync(message.content) });
    }
    if (isMine && isSaved && message.content && isWithinEditWindow(message.created_at)) {
      actions.push({
        label: t("chat.edit"),
        icon: "create-outline",
        onPress: () => {
          setReplyTo(null);
          setAttachment(null);
          setEditing(message);
          setDraft(message.content);
          inputRef.current?.focus();
        },
      });
    }
    if (isMine && isSaved && isWithinDeleteForEveryoneWindow(message.created_at)) {
      actions.push({ label: t("chat.deleteForEveryone"), icon: "trash-outline", onPress: () => confirmDelete(message) });
    }
    if (message.localStatus === "failed" || message.localStatus === "offline") {
      actions.push({ label: t("chat.retry"), icon: "refresh-outline", onPress: () => retry(message) });
      actions.push({ label: t("chat.discard"), icon: "close-circle-outline", onPress: () => discardMessage(id, message.id) });
    }
    return actions;
  };

  const handleBlock = () => {
    if (!partner) return;
    confirmAlert(t("chat.blockTitle", { name: withAdvPrefix(partner.full_name) }), t("chat.blockBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("chat.block"),
        style: "destructive",
        onPress: async () => {
          await blockAdvocate(partner.id);
          router.back();
        },
      },
    ]);
  };

  const status = partnerTyping ? t("chat.typing") : isPartnerOnline ? t("chat.online") : t("chat.tapForProfile");

  const header = (
    <Stack.Screen
      options={{
        title: "",
        headerTitleAlign: "left",
        headerTitle: () =>
          partner ? (
            <Pressable
              onPress={() => router.push(`/(app)/network/${partner.id}`)}
              style={{ flexDirection: "row", alignItems: "center", gap: 10, maxWidth: 240 }}
              accessibilityLabel={`${partner.full_name}, ${status}`}
            >
              <Avatar name={partner.full_name} photoUrl={partner.profile_photo_url} size={36} userId={partner.id} />
              <View style={{ flexShrink: 1 }}>
                <Text style={[typography.bodyStrong, { color: colors.textPrimary }]} numberOfLines={1}>
                  {withAdvPrefix(partner.full_name)}
                </Text>
                <Text style={[typography.caption, { color: partnerTyping || isPartnerOnline ? colors.success : colors.textSecondary }]}>
                  {status}
                </Text>
              </View>
            </Pressable>
          ) : null,
        headerRight: () => (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            {partner?.phone ? (
              <Pressable
                onLongPress={holdLabel(t("chat.call", { name: withAdvPrefix(partner.full_name) }))}
                onPress={() => Linking.openURL(`tel:${dialable(partner.phone)}`)}
                hitSlop={10}
                accessibilityLabel={t("chat.call", { name: withAdvPrefix(partner.full_name) })}
                style={{ padding: 6 }}
              >
                <Ionicons name="call-outline" size={20} color={colors.textPrimary} />
              </Pressable>
            ) : null}
            <Pressable
              onLongPress={holdLabel(t("chat.options"))}
              ref={chatMenuButtonRef}
              onPress={() => measureAnchor(chatMenuButtonRef, setChatMenu)}
              hitSlop={10}
              accessibilityLabel={t("chat.options")}
              style={{ paddingRight: spacing.sm }}
            >
              <Ionicons name="ellipsis-vertical" size={20} color={colors.textPrimary} />
            </Pressable>
          </View>
        ),
      }}
    />
  );

  if (error || messages === null) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        {header}
        <LoadState error={error} onRetry={retryLoad} />
      </View>
    );
  }

  const canSend = editing ? !!draft.trim() : !!draft.trim() || !!attachment;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior="padding"
      keyboardVerticalOffset={headerHeight}
    >
      {header}

      <FlatList
        ref={listRef}
        inverted
        data={items}
        keyExtractor={(item) => item.key}
        contentContainerStyle={{ paddingVertical: spacing.sm, flexGrow: items.length ? undefined : 1 }}
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        onScroll={(e) => setShowJump(e.nativeEvent.contentOffset.y > 400)}
        scrollEventThrottle={100}
        onScrollToIndexFailed={() => {}}
        renderItem={({ item }) => {
          if (item.type === "day") {
            return (
              <View style={[styles.dayPill, { backgroundColor: colors.surfaceAlt }]}>
                <Text style={[typography.caption, { color: colors.textSecondary, fontWeight: "600" }]}>{item.label}</Text>
              </View>
            );
          }
          const message = item.message;
          const quoted = message.reply_to_id ? (byId.get(message.reply_to_id) ?? null) : null;
          return (
            <ChatBubble
              message={message}
              isMine={message.sender_id === myId}
              replyTo={quoted}
              replyToIsMine={quoted?.sender_id === myId}
              partnerName={partner?.full_name ?? t("post.advocate")}
              onLongPress={(e) => setMenu({ anchor: anchorFromEvent(e), title: messagePreview(message).slice(0, 60), actions: messageActions(message) })}
              onPressReply={() => quoted && scrollToMessage(quoted.id)}
              onOpenImage={setViewerUri}
              onOpenFile={() => openFile(message)}
              onRetry={() => retry(message)}
              onExplainUndecryptable={() => explainUndecryptable(message)}
            />
          );
        }}
        ListEmptyComponent={
          // No own flip: the inverted list already counter-flips this per platform
          // (scale -1 on Android, scaleY -1 elsewhere); a scaleY here mirrored it on Android.
          <View style={styles.empty}>
            <View style={[styles.emptyCard, { backgroundColor: colors.surface, borderRadius: radius.lg }]}>
              <Ionicons name="lock-closed-outline" size={18} color={colors.accent} />
              <Text style={[typography.caption, { color: colors.textSecondary, textAlign: "center" }]}>
                Messages here are private between you and {partner ? withAdvPrefix(partner.full_name) : "this advocate"}. Say hello 👋
              </Text>
            </View>
          </View>
        }
      />

      {showJump ? (
        <Pressable
          onLongPress={holdLabel(t("chat.scrollLatest"))}
          onPress={() => listRef.current?.scrollToOffset({ offset: 0, animated: true })}
          style={[styles.jump, { backgroundColor: colors.surface, borderColor: colors.border }]}
          accessibilityLabel={t("chat.scrollLatest")}
        >
          <Ionicons name="chevron-down" size={20} color={colors.brand} />
        </Pressable>
      ) : null}

      {/* Reply / edit / attachment context above the composer */}
      {replyTo || editing || attachment ? (
        <View style={[styles.context, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
          <View style={[styles.contextRail, { backgroundColor: editing ? colors.brand : colors.accent }]} />
          {attachment?.kind === "image" && !editing ? <Image source={{ uri: attachment.uri }} style={styles.contextThumb} contentFit="cover" /> : null}
          {attachment?.kind === "file" && !editing ? <Ionicons name="document-attach-outline" size={28} color={colors.brand} /> : null}
          <View style={{ flex: 1 }}>
            <Text style={[typography.caption, { color: editing ? colors.brand : colors.accent, fontWeight: "700" }]}>
              {editing
                ? t("chat.editMessage")
                : replyTo
                  ? replyTo.sender_id === myId ? t("chat.replyingToSelf") : t("chat.replyingTo", { name: partner?.full_name ?? "" })
                  : attachment?.kind === "image"
                    ? t("chat.photo")
                    : t("chat.file")}
            </Text>
            <Text style={[typography.caption, { color: colors.textSecondary }]} numberOfLines={1}>
              {editing ? messagePreview(editing) : replyTo ? messagePreview(replyTo) : `${attachment?.name ?? ""} · ${t("chat.addCaption")}`}
            </Text>
          </View>
          <Pressable
            onLongPress={holdLabel(t("common.cancel"))}
            onPress={() => {
              if (editing) {
                setEditing(null);
                setDraft("");
              } else if (replyTo) setReplyTo(null);
              else setAttachment(null);
            }}
            hitSlop={10}
            accessibilityLabel={t("common.cancel")}
          >
            <Ionicons name="close" size={20} color={colors.textSecondary} />
          </Pressable>
        </View>
      ) : null}

      {/* Composer */}
      {blockState !== "none" ? (
        <View style={[styles.composer, { paddingBottom: Math.max(insets.bottom, spacing.sm), backgroundColor: colors.background }]}>
          <Text style={[typography.caption, { flex: 1, color: colors.textSecondary, textAlign: "center", padding: spacing.sm }]}>
            {t(blockState === "iBlocked" ? "chat.youBlocked" : "chat.cantMessage")}
          </Text>
        </View>
      ) : (
        <View style={[styles.composer, { paddingBottom: Math.max(insets.bottom, spacing.sm), backgroundColor: colors.background }]}>
          <View style={[styles.inputPill, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {!editing ? (
              <Pressable
                onLongPress={holdLabel(t("chat.attach"))}
                ref={attachButtonRef}
                onPress={() => measureAnchor(attachButtonRef, setAttachMenu)}
                hitSlop={8}
                accessibilityLabel={t("chat.attach")}
                style={styles.inputIcon}
              >
                <Ionicons name="attach" size={24} color={colors.textSecondary} style={{ transform: [{ rotate: "45deg" }] }} />
              </Pressable>
            ) : null}
            <TextInput
              ref={inputRef}
              value={draft}
              onChangeText={onChangeDraft}
              onKeyPress={onComposerKeyPress}
              placeholder={attachment ? t("chat.addCaption") : t("net.message")}
              placeholderTextColor={colors.textSecondary}
              multiline
              // Encrypted, a Hindi/Marathi letter (3 bytes) takes ~4 stored characters and the
              // database allows 6000: 1490 always fits (2000 Hindi letters failed to send).
              maxLength={1490}
              style={[typography.body, styles.input, { color: colors.textPrimary }]}
            />
            {!editing && !draft ? (
              <Pressable onLongPress={holdLabel(t("receipt.takePhoto"))} onPress={() => pickImage("camera")} hitSlop={8} accessibilityLabel={t("receipt.takePhoto")} style={styles.inputIcon}>
                <Ionicons name="camera-outline" size={22} color={colors.textSecondary} />
              </Pressable>
            ) : null}
          </View>
          <Pressable
            onLongPress={holdLabel(editing ? t("chat.saveEdit") : t("chat.send"))}
            onPress={handleSend}
            disabled={!canSend}
            accessibilityLabel={editing ? t("chat.saveEdit") : t("chat.send")}
            style={[styles.send, { backgroundColor: canSend ? colors.brandFill : colors.surfaceAlt }]}
          >
            <Ionicons name={editing ? "checkmark" : "send"} size={20} color={canSend ? colors.textInverse : colors.textSecondary} />
          </Pressable>
        </View>
      )}

      <ContextMenu
        visible={!!menu}
        anchor={menu?.anchor ?? null}
        title={menu?.title}
        actions={menu?.actions ?? []}
        onClose={() => setMenu(null)}
      />
      <ContextMenu
        visible={!!attachMenu}
        anchor={attachMenu}
        title={t("chat.share")}
        actions={[
          // iOS can't present a picker while the sheet is still animating closed.
          { label: t("chat.fromGallery"), icon: "image-outline", onPress: () => setTimeout(() => pickImage("library"), 400) },
          { label: t("chat.camera"), icon: "camera-outline", onPress: () => setTimeout(() => pickImage("camera"), 400) },
          { label: t("chat.document"), icon: "document-outline", onPress: () => setTimeout(pickDocument, 400) },
        ]}
        onClose={() => setAttachMenu(null)}
      />
      <ContextMenu
        visible={!!chatMenu}
        anchor={chatMenu}
        actions={[
          ...(partner ? [{ label: t("post.viewProfile"), icon: "person-outline" as const, onPress: () => router.push(`/(app)/network/${partner.id}`) }] : []),
          {
            label: t("chat.reportConversation"),
            icon: "flag-outline",
            onPress: () => router.push(`/(app)/reports/new?targetType=conversation&targetId=${id}&label=conversation`),
          },
          { label: t("chat.block"), icon: "ban-outline", onPress: handleBlock },
        ]}
        onClose={() => setChatMenu(null)}
      />

      <AppModal visible={!!viewerUri} transparent animationType="fade" onRequestClose={() => setViewerUri(null)}>
        <Pressable style={styles.viewer} onPress={() => setViewerUri(null)} accessibilityLabel={t("chat.closePhoto")}>
          {viewerUri ? <RemoteImage uri={viewerUri} style={{ width: "100%", height: "80%" }} contentFit="contain" /> : null}
          <View style={[styles.viewerClose, { top: insets.top + 12 }]}>
            <Ionicons name="close" size={28} color="#FFFFFF" />
          </View>
        </Pressable>
      </AppModal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  dayPill: { alignSelf: "center", paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999, marginVertical: 10 },
  empty: { flexGrow: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  emptyCard: { flexDirection: "row", alignItems: "center", gap: 8, padding: 12, maxWidth: 320 },
  jump: {
    position: "absolute",
    right: 16,
    bottom: 96,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    elevation: 3,
    shadowColor: "#0F172A",
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  context: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth },
  contextRail: { width: 3, alignSelf: "stretch", borderRadius: 2 },
  contextThumb: { width: 40, height: 40, borderRadius: 6 },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: 8, paddingHorizontal: 8, paddingTop: 6 },
  inputPill: { flex: 1, flexDirection: "row", alignItems: "flex-end", borderRadius: 24, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 6, minHeight: 46 },
  inputIcon: { width: 36, height: 44, alignItems: "center", justifyContent: "center" },
  input: { flex: 1, maxHeight: 120, paddingHorizontal: 6, paddingTop: 12, paddingBottom: 12 },
  send: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" },
  viewer: { flex: 1, backgroundColor: "rgba(0,0,0,0.95)", alignItems: "center", justifyContent: "center" },
  viewerClose: { position: "absolute", right: 20 },
});
