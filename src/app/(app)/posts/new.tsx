import Ionicons from "@expo/vector-icons/Ionicons";
import { requestPhotoAccess } from "@/shared/lib/photoAccess";
import * as DocumentPicker from "expo-document-picker";
import { UPLOAD_FILE_TYPES } from "@/shared/lib/fileTypes";
import * as FileSystem from "expo-file-system/legacy";
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { useState } from "react";
import { Alert, Image, Linking, StyleSheet, Text, View } from "react-native";
import { Pressable } from "@/shared/ui/Pressable";
import { useTranslation } from "react-i18next";
import { createPost, MAX_ATTACHMENT_BYTES, MAX_VIDEO_BYTES, PickedFile } from "@/features/posts/api";
import { friendlyErrorMessage } from "@/shared/lib/errors";
import { Button } from "@/shared/ui/Button";
import { ErrorNotice } from "@/shared/ui/ErrorNotice";
import { ScreenContainer } from "@/shared/ui/ScreenContainer";
import { TextField } from "@/shared/ui/TextField";
import { alertMessage } from "@/shared/lib/alert";
import { useTheme } from "@/shared/ui/theme";
import { IMAGE_MAX_SIDE, shrinkImage } from "@/shared/lib/shrinkImage";
import { holdLabel } from "@/shared/ui/HoldLabel";

export default function NewPostScreen() {
  const { colors, spacing, radius, typography } = useTheme();
  const { t } = useTranslation();
  const [content, setContent] = useState("");
  const [image, setImage] = useState<{ uri: string; mimeType?: string } | null>(null);
  const [video, setVideo] = useState<{ uri: string; mimeType?: string; size?: number } | null>(null);
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [contentTouched, setContentTouched] = useState(false);

  const contentError = contentTouched && !content.trim() ? t("newPost.writeSomething") : null;

  // A post's files are separate from its one photo/video — e.g. a slide
  // deck or a spreadsheet shared alongside an update.
  const pickFiles = async () => {
    const result = await DocumentPicker.getDocumentAsync({ type: UPLOAD_FILE_TYPES, multiple: true, copyToCacheDirectory: true });
    if (result.canceled) return;
    const tooLarge = result.assets.find((a) => a.size && a.size > MAX_ATTACHMENT_BYTES);
    if (tooLarge) {
      alertMessage(t("chat.fileTooLarge"), t("newPost.fileTooLarge", { name: tooLarge.name }));
      return;
    }
    setFiles((prev) => [...prev, ...result.assets.map((a) => ({ uri: a.uri, name: a.name, mimeType: a.mimeType, size: a.size }))]);
    setError(null);
  };

  const removeFile = (uri: string) => setFiles((prev) => prev.filter((f) => f.uri !== uri));

  // Gallery asks for photo access; camera asks for camera access.
  const pickImage = async (source: "library" | "camera") => {
    const permission =
      source === "camera" ? await ImagePicker.requestCameraPermissionsAsync() : await requestPhotoAccess();
    if (!permission) return; // chose "Don\'t allow"
    if (!permission.granted) {
      Alert.alert(
        source === "camera" ? t("newPost.cameraNeeded") : t("newPost.photoNeeded"),
        source === "camera"
          ? t("newPost.cameraBody")
          : t("newPost.photoBody"),
        permission.canAskAgain ? [{ text: t("common.ok") }] : [{ text: t("common.cancel"), style: "cancel" }, { text: t("newPost.openSettings"), onPress: () => Linking.openSettings() }],
      );
      return;
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 0.7 };
    const result = source === "camera" ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    const asset = result.canceled ? null : result.assets?.[0];
    if (asset) {
      const photo = await shrinkImage(asset, IMAGE_MAX_SIDE.photo);
      setImage({ uri: photo.uri, mimeType: photo.mimeType });
      setVideo(null);
      setError(null);
    }
  };

  // A post carries one attachment: a photo or a video (under 50 MB).
  const pickVideo = async () => {
    const permission = await requestPhotoAccess();
    if (!permission) return; // chose "Don\'t allow"
    if (!permission.granted) {
      Alert.alert(
        t("newPost.photoNeeded"),
        t("newPost.videoBody"),
        permission.canAskAgain ? [{ text: t("common.ok") }] : [{ text: t("common.cancel"), style: "cancel" }, { text: t("newPost.openSettings"), onPress: () => Linking.openSettings() }],
      );
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["videos"], videoQuality: ImagePicker.UIImagePickerControllerQualityType.Medium });
    const asset = result.canceled ? null : result.assets?.[0];
    if (!asset) return;
    let size = asset.fileSize;
    if (!size) {
      const info = await FileSystem.getInfoAsync(asset.uri);
      size = info.exists ? info.size : undefined;
    }
    if (size && size > MAX_VIDEO_BYTES) {
      alertMessage(t("newPost.videoTooLarge"), t("newPost.videoTooLargeBody", { size: (size / 1024 / 1024).toFixed(0) }));
      return;
    }
    setVideo({ uri: asset.uri, mimeType: asset.mimeType ?? "video/mp4", size });
    setImage(null);
    setError(null);
  };

  const handlePost = async () => {
    setContentTouched(true);
    if (!content.trim()) {
      setError(t("newPost.writeSomething"));
      return;
    }
    setError(null);
    setIsSubmitting(true);
    try {
      await createPost({ content, imageUri: image?.uri, imageMimeType: image?.mimeType, video, files });
      router.back();
    } catch (err) {
      setError(friendlyErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ScreenContainer scroll>
      <TextField
        label={t("newPost.shareUpdate")}
        placeholder={t("newPost.placeholder")}
        value={content}
        onChangeText={setContent}
        onBlur={() => setContentTouched(true)}
        maxLength={3000}
        multiline
        numberOfLines={6}
        style={{ height: 140, paddingTop: spacing.sm, textAlignVertical: "top" }}
        error={contentError ?? undefined}
      />

      {video ? (
        <View style={[styles.preview, { borderColor: colors.border, borderRadius: radius.lg, marginBottom: spacing.md }]}>
          <LocalVideoPreview uri={video.uri} />
          <View style={[styles.previewActions, { padding: spacing.sm, backgroundColor: colors.surface }]}>
            <Text style={[typography.caption, { color: colors.textSecondary, alignSelf: "center" }]}>
              {video.size ? `${(video.size / 1024 / 1024).toFixed(1)} MB` : t("newPost.video")}
            </Text>
            <Pressable onLongPress={holdLabel(t("newPost.chooseVideo"))} onPress={pickVideo} style={styles.previewAction} accessibilityLabel={t("newPost.chooseVideo")}>
              <Ionicons name="videocam-outline" size={18} color={colors.brand} />
            </Pressable>
            <Pressable onLongPress={holdLabel(t("newPost.removeVideo"))} onPress={() => setVideo(null)} style={styles.previewAction} accessibilityLabel={t("newPost.removeVideo")}>
              <Ionicons name="trash-outline" size={18} color={colors.danger} />
            </Pressable>
          </View>
        </View>
      ) : image ? (
        <View style={[styles.preview, { borderColor: colors.border, borderRadius: radius.lg, marginBottom: spacing.md }]}>
          <Image source={{ uri: image.uri }} style={{ width: "100%", height: 200 }} resizeMode="cover" />
          <View style={[styles.previewActions, { padding: spacing.sm, backgroundColor: colors.surface }]}>
            <Pressable onLongPress={holdLabel(t("receipt.retake"))} onPress={() => pickImage("camera")} style={styles.previewAction} accessibilityLabel={t("receipt.retake")}>
              <Ionicons name="camera-outline" size={18} color={colors.brand} />
            </Pressable>
            <Pressable onLongPress={holdLabel(t("receipt.chooseAnother"))} onPress={() => pickImage("library")} style={styles.previewAction} accessibilityLabel={t("receipt.chooseAnother")}>
              <Ionicons name="images-outline" size={18} color={colors.brand} />
            </Pressable>
            <Pressable onLongPress={holdLabel(t("newPost.removeImage"))} onPress={() => setImage(null)} style={styles.previewAction} accessibilityLabel={t("newPost.removeImage")}>
              <Ionicons name="trash-outline" size={18} color={colors.danger} />
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={{ flexDirection: "row", gap: spacing.sm, marginBottom: spacing.md }}>
          {(
            [
              { source: "library", icon: "image-outline", label: t("receipt.upload") },
              { source: "camera", icon: "camera-outline", label: t("receipt.takePhoto") },
              { source: "video", icon: "videocam-outline", label: t("newPost.uploadVideo") },
            ] as const
          ).map((b) => (
            <Pressable
              key={b.source}
              onPress={() => (b.source === "video" ? pickVideo() : pickImage(b.source))}
              accessibilityLabel={b.label}
              style={({ pressed }) => [
                styles.pickButton,
                { borderColor: colors.border, borderRadius: radius.lg, backgroundColor: pressed ? colors.surfaceAlt : colors.surface },
              ]}
            >
              <Ionicons name={b.icon} size={24} color={colors.brand} />
              <Text style={[typography.label, { color: colors.textPrimary }]}>{b.label}</Text>
            </Pressable>
          ))}
        </View>
      )}

      {!image && !video ? (
        <Text style={[typography.caption, { color: colors.textSecondary, marginTop: -spacing.xs, marginBottom: spacing.md }]}>
          {t("newPost.mediaHint")}
        </Text>
      ) : null}

      <Pressable
        onPress={pickFiles}
        accessibilityLabel={t("newPost.attachFiles")}
        style={({ pressed }) => [
          styles.attachRow,
          { borderColor: colors.border, borderRadius: radius.sm, backgroundColor: pressed ? colors.surfaceAlt : colors.surface, marginBottom: spacing.md },
        ]}
      >
        <Ionicons name="attach-outline" size={20} color={colors.brand} />
        <Text style={[typography.label, { color: colors.textPrimary }]}>{t("newPost.attachFilesHint")}</Text>
      </Pressable>

      {files.length ? (
        <View style={{ gap: spacing.xs, marginBottom: spacing.md }}>
          {files.map((f) => (
            <View
              key={f.uri}
              style={[styles.fileRow, { borderColor: colors.border, borderRadius: radius.sm, backgroundColor: colors.surface }]}
            >
              <Ionicons name="document-attach-outline" size={18} color={colors.brand} />
              <Text style={[typography.label, { color: colors.textPrimary, flex: 1 }]} numberOfLines={1}>
                {f.name}
              </Text>
              <Pressable onLongPress={holdLabel(t("newPost.removeFile", { name: f.name }))} onPress={() => removeFile(f.uri)} hitSlop={8} accessibilityLabel={t("newPost.removeFile", { name: f.name })}>
                <Ionicons name="close-circle" size={18} color={colors.textSecondary} />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}

      {error ? <ErrorNotice message={error} style={{ marginBottom: spacing.md }} /> : null}

      <Button label={isSubmitting && video ? t("newPost.uploadingVideo") : t("newPost.post")} onPress={handlePost} loading={isSubmitting} pill />
    </ScreenContainer>
  );
}

/** Preview of the picked (not yet uploaded) video. */
function LocalVideoPreview({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = false;
  });
  return <VideoView player={player} nativeControls contentFit="contain" style={{ width: "100%", height: 200, backgroundColor: "#000000" }} />;
}

const styles = StyleSheet.create({
  pickButton: { flex: 1, alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 16, paddingHorizontal: 4, borderWidth: 1, borderStyle: "dashed" },
  preview: { overflow: "hidden", borderWidth: StyleSheet.hairlineWidth * 2 },
  previewActions: { flexDirection: "row", justifyContent: "space-around" },
  previewAction: { padding: 8 },
  attachRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 12, paddingHorizontal: 14, borderWidth: 1, borderStyle: "dashed" },
  fileRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8, paddingHorizontal: 10, borderWidth: StyleSheet.hairlineWidth },
});
