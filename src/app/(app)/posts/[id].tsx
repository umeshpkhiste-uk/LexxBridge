import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useReloadOnChange } from "@/shared/hooks/useReloadOnChange";
import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { Pressable, PressableText } from "@/shared/ui/Pressable";
import { useTranslation } from "react-i18next";
import { dateLocale } from "@/shared/i18n/instance";
import { supabase } from "@/shared/lib/supabase";
import { addComment, deletePost, FeedPost, getPost, getPublicImageUrl, listComments, PostComment, toggleLike } from "@/features/posts/api";
import { Button } from "@/shared/ui/Button";
import { ScreenContainer } from "@/shared/ui/ScreenContainer";
import { TextField } from "@/shared/ui/TextField";
import { PostVideo } from "@/features/posts/PostVideo";
import { alertMessage, confirmAlert } from "@/shared/lib/alert";
import { friendlyErrorMessage } from "@/shared/lib/errors";
import { LoadState } from "@/shared/ui/LoadState";
import { RemoteImage } from "@/shared/ui/RemoteImage";
import { useTheme } from "@/shared/ui/theme";
import Ionicons from "@expo/vector-icons/Ionicons";

export default function PostDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, spacing, radius, typography } = useTheme();
  const { t } = useTranslation();

  const [post, setPost] = useState<FeedPost | null>(null);
  const [comments, setComments] = useState<PostComment[] | null>(null);
  const [myId, setMyId] = useState<string | null>(null);
  const [commentText, setCommentText] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isSubmittingComment, setIsSubmittingComment] = useState(false);

  const load = useCallback(() => {
    setIsLoading(true);
    setError(null);
    Promise.all([getPost(id), listComments(id), supabase.auth.getUser()])
      .then(([postData, commentData, userResult]) => {
        setPost(postData);
        setComments(commentData);
        setMyId(userResult.data.user?.id ?? null);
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

  const handleToggleLike = async () => {
    if (!post) return;
    setPost({ ...post, liked_by_me: !post.liked_by_me, likes_count: post.likes_count + (post.liked_by_me ? -1 : 1) });
    try {
      await toggleLike(post.id, post.liked_by_me);
    } catch (err) {
      setPost(post);
      alertMessage(t("profileView.updateFailed"), friendlyErrorMessage(err));
    }
  };

  const handleAddComment = async () => {
    if (!commentText.trim()) return;
    setIsSubmittingComment(true);
    try {
      await addComment(id, commentText);
      setCommentText("");
      load();
    } catch (err) {
      alertMessage(t("post.commentFailed"), friendlyErrorMessage(err));
    } finally {
      setIsSubmittingComment(false);
    }
  };

  const handleDeletePost = () => {
    confirmAlert(t("post.delete"), t("post.cantUndo"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: async () => {
          try {
            if (post) await deletePost(post);
            router.back();
          } catch (err) {
            alertMessage(t("post.deleteFailed"), friendlyErrorMessage(err));
          }
        },
      },
    ]);
  };

  // Only before the first load: a refresh (on every return, and after each
  // comment) blanked the post to a spinner, or to an error if offline.
  if (!post) {
    return (
      <ScreenContainer>
        <LoadState error={isLoading ? null : (error ?? t("postView.unavailable"))} onRetry={load} />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer scroll>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <View>
          <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>{post.author?.full_name ?? t("post.advocate")}</Text>
          <Text style={[typography.caption, { color: colors.textSecondary, marginBottom: spacing.sm }]}>
            {new Date(post.created_at).toLocaleString(dateLocale(), { timeZone: "Asia/Kolkata" })}
          </Text>
        </View>
        {myId === post.author_id ? (
          <PressableText style={[typography.caption, { color: colors.danger }]} onPress={handleDeletePost}>
            {t("common.delete")}
          </PressableText>
        ) : (
          <PressableText
            style={[typography.caption, { color: colors.textSecondary }]}
            onPress={() => router.push(`/(app)/reports/new?targetType=post&targetId=${post.id}&label=post`)}
          >
            {t("profileView.report")}
          </PressableText>
        )}
      </View>

      <Text style={[typography.body, { color: colors.textPrimary, marginBottom: spacing.md }]}>{post.content}</Text>

      {post.image_path ? (
        <RemoteImage
          uri={getPublicImageUrl(post.image_path)}
          style={{ width: "100%", height: 220, borderRadius: 8, marginBottom: spacing.md, backgroundColor: colors.surfaceAlt }}
        />
      ) : null}
      {post.video_path ? (
        <View style={{ marginBottom: spacing.md }}>
          <PostVideo path={post.video_path} height={240} />
        </View>
      ) : null}

      <Pressable onPress={handleToggleLike} style={{ flexDirection: "row", alignItems: "center", marginBottom: spacing.lg }}>
        <Ionicons name={post.liked_by_me ? "thumbs-up" : "thumbs-up-outline"} size={20} color={post.liked_by_me ? colors.accent : colors.textSecondary} />
        <Text style={[typography.caption, { color: colors.textSecondary, marginLeft: 6 }]}>
          {post.likes_count} endorsement{post.likes_count === 1 ? "" : "s"}
        </Text>
      </Pressable>

      <Text style={[typography.subtitle, { color: colors.textPrimary, marginBottom: spacing.sm }]}>
        Comments ({comments?.length ?? 0})
      </Text>

      <TextField label="" placeholder={t("postView.writeComment")} value={commentText} onChangeText={setCommentText} maxLength={1000} style={{ marginBottom: spacing.sm }} />
      <Button label={t("postView.comment")} variant="secondary" onPress={handleAddComment} loading={isSubmittingComment} />

      <View style={{ height: spacing.md }} />

      {comments?.map((c) => (
        <View
          key={c.id}
          style={{
            backgroundColor: colors.surface,
            borderColor: colors.border,
            borderWidth: 1,
            borderRadius: radius.md,
            padding: spacing.md,
            marginBottom: spacing.sm,
          }}
        >
          <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>{c.author?.full_name ?? t("post.advocate")}</Text>
          <Text style={[typography.body, { color: colors.textSecondary }]}>{c.content}</Text>
        </View>
      ))}
    </ScreenContainer>
  );
}
