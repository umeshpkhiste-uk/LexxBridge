import Ionicons from "@expo/vector-icons/Ionicons";
import { requestPhotoAccess, showPermissionDenied } from "@/shared/lib/photoAccess";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { StyleSheet, Text, View } from "react-native";
import { Pressable } from "@/shared/ui/Pressable";
import { alertMessage } from "@/shared/lib/alert";
import { useTranslation } from "react-i18next";
import { t as tr } from "@/shared/i18n/instance";
import { useTheme } from "@/shared/ui/theme";
import { IMAGE_MAX_SIDE, shrinkImage } from "../lib/shrinkImage";
import { holdLabel } from "./HoldLabel";

export type PickedReceipt = { uri: string; mimeType: string };

/** Normalizes the non-standard "image/jpg" some pickers/browsers report
 * into the real "image/jpeg", so mime-type allowlists don't need to list
 * both. Everything else passes through unchanged. */
function normalizeMimeType(mimeType: string): string {
  return mimeType === "image/jpg" ? "image/jpeg" : mimeType;
}

/** Best-effort mime type from the file extension, for the rare case a
 * picker returns no mimeType at all (seen on some older Android devices). */
function mimeFromUri(uri: string): string | null {
  const ext = uri.split(".").pop()?.toLowerCase().split("?")[0];
  if (ext === "png") return "image/png";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  return null;
}

/** "Take photo / Upload image" for a photo attachment (payment receipt,
 * identity document, etc.), then a preview with Retake / Replace / Remove. */
export function ReceiptPicker({
  value,
  onChange,
  label,
  allowedMimeTypes,
}: {
  value: PickedReceipt | null;
  onChange: (value: PickedReceipt | null) => void;
  label?: string;
  /** Restricts which image formats are accepted (e.g. `["image/png",
   * "image/jpeg"]`) — anything else (HEIC, WEBP, GIF, …) is rejected with
   * an alert and never reaches `onChange`. Omit to accept whatever the
   * picker returns, as before. */
  allowedMimeTypes?: string[];
}) {
  const { colors, spacing, radius, typography } = useTheme();
  useTranslation();

  const pick = async (source: "camera" | "library") => {
    const permission =
      source === "camera" ? await ImagePicker.requestCameraPermissionsAsync() : await requestPhotoAccess();
    if (!permission) return; // chose "Don't allow"
    if (!permission.granted) {
      showPermissionDenied(tr("common.permissionNeeded"), tr(source === "camera" ? "receipt.cameraPermission" : "receipt.photoPermission"), permission);
      return;
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 0.7 };
    const result = source === "camera" ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    const asset = result.canceled ? null : result.assets[0];
    if (!asset) return;

    const mimeType = normalizeMimeType(asset.mimeType ?? mimeFromUri(asset.uri) ?? "image/jpeg");
    // Checked after shrinking, which re-saves it as JPEG: a HEIC or WebP
    // photo was refused as "unsupported" although it would have uploaded.
    const photo = await shrinkImage({ ...asset, mimeType }, IMAGE_MAX_SIDE.receipt);
    if (allowedMimeTypes && !allowedMimeTypes.includes(photo.mimeType)) {
      alertMessage(tr("receipt.unsupportedTitle"), tr("receipt.unsupported"));
      return;
    }
    onChange({ uri: photo.uri, mimeType: photo.mimeType });
  };

  return (
    <View style={{ marginBottom: spacing.md }}>
      <Text style={[typography.label, { color: colors.textSecondary, marginBottom: spacing.xs }]}>{label ?? tr("receipt.label")}</Text>
      {value ? (
        <View style={[styles.preview, { borderColor: colors.border, borderRadius: radius.lg }]}>
          <Image source={{ uri: value.uri }} style={{ width: "100%", height: 200 }} contentFit="cover" />
          <View style={[styles.previewActions, { padding: spacing.sm, backgroundColor: colors.surface }]}>
            <Pressable onLongPress={holdLabel(tr("receipt.retake"))} onPress={() => pick("camera")} style={styles.previewAction} accessibilityLabel={tr("receipt.retake")}>
              <Ionicons name="camera-outline" size={18} color={colors.brand} />
            </Pressable>
            <Pressable onLongPress={holdLabel(tr("receipt.chooseAnother"))} onPress={() => pick("library")} style={styles.previewAction} accessibilityLabel={tr("receipt.chooseAnother")}>
              <Ionicons name="images-outline" size={18} color={colors.brand} />
            </Pressable>
            <Pressable onLongPress={holdLabel(tr("receipt.remove"))} onPress={() => onChange(null)} style={styles.previewAction} accessibilityLabel={tr("receipt.remove")}>
              <Ionicons name="trash-outline" size={18} color={colors.danger} />
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={{ flexDirection: "row", gap: spacing.sm }}>
          {(
            [
              { source: "camera", icon: "camera-outline", label: "receipt.takePhoto" },
              { source: "library", icon: "cloud-upload-outline", label: "receipt.upload" },
            ] as const
          ).map((b) => (
            <Pressable
              key={b.source}
              onPress={() => pick(b.source)}
              accessibilityLabel={tr(b.label)}
              style={({ pressed }) => [
                styles.pickButton,
                { borderColor: colors.border, borderRadius: radius.lg, backgroundColor: pressed ? colors.surfaceAlt : colors.surface },
              ]}
            >
              <Ionicons name={b.icon} size={24} color={colors.brand} />
              <Text style={[typography.label, { color: colors.textPrimary }]}>{tr(b.label)}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  pickButton: { flex: 1, alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 18, borderWidth: 1, borderStyle: "dashed" },
  preview: { overflow: "hidden", borderWidth: StyleSheet.hairlineWidth * 2 },
  previewActions: { flexDirection: "row", justifyContent: "space-around" },
  previewAction: { padding: 8 },
});
