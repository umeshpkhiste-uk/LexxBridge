import AsyncStorage from "@react-native-async-storage/async-storage";
import * as ImagePicker from "expo-image-picker";
import { Linking, Platform } from "react-native";
import { t } from "@/shared/i18n/instance";
import { confirmAlert } from "./alert";

const ALLOWED_KEY = "photo-access-allowed";

/**
 * Asks before the gallery opens the first time, like other apps. Android 13+
 * has no system prompt for its photo picker (the "all photos" permission
 * that would show one isn't allowed on Google Play for a non-photo app), so
 * the app asks itself; "Allow" is remembered on this phone. Older Android
 * (and iOS) then also get the system prompt.
 *
 * null = the user chose "Don't allow" here (nothing more to show).
 */
export async function requestPhotoAccess(): Promise<ImagePicker.MediaLibraryPermissionResponse | null> {
  if (Platform.OS !== "web" && (await AsyncStorage.getItem(ALLOWED_KEY)) !== "yes") {
    const allowed = await new Promise<boolean>((resolve) =>
      confirmAlert(t("photoAccess.title"), t("photoAccess.body"), [
        { text: t("photoAccess.deny"), style: "cancel", onPress: () => resolve(false) },
        { text: t("photoAccess.allow"), onPress: () => resolve(true) },
      ]),
    );
    if (!allowed) return null;
    await AsyncStorage.setItem(ALLOWED_KEY, "yes");
  }
  return ImagePicker.requestMediaLibraryPermissionsAsync();
}

/** "Permission needed" after a refusal. Once Android stops asking (refused
 * twice), only Settings can turn it back on, so offer to open it. */
export function showPermissionDenied(title: string, body: string, permission: { canAskAgain: boolean }) {
  confirmAlert(
    title,
    body,
    permission.canAskAgain
      ? [{ text: t("common.ok") }]
      : [
          { text: t("common.cancel"), style: "cancel" },
          { text: t("newPost.openSettings"), onPress: () => void Linking.openSettings() },
        ],
  );
}
