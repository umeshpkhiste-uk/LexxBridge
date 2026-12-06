import Ionicons from "@expo/vector-icons/Ionicons";
import { router, type ErrorBoundaryProps } from "expo-router";
import { useEffect, useState } from "react";
import { Platform, View } from "react-native";
import { Pressable } from "@/shared/ui/Pressable";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GENERIC_ERROR_MESSAGE } from "@/shared/lib/errors";
import { isStaleBundleError } from "@/shared/lib/staleBundle";
import { holdLabel } from "./HoldLabel";
import { ErrorView, LoadingView } from "./LoadState";
import { useTheme } from "./theme";
import { t } from "@/shared/i18n/instance";

const RELOAD_KEY = "crash.staleReloadAt";

/** Whether to reload the page for a stale-release error — at most once a
 * minute, so a genuinely missing file can't loop. */
function claimStaleReload(error: Error | undefined): boolean {
  if (Platform.OS !== "web" || !isStaleBundleError(error)) return false;
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
    if (Date.now() - last < 60_000) return false;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
    return true;
  } catch {
    return false;
  }
}

function goBack() {
  try {
    if (router.canGoBack()) router.back();
    else router.replace("/");
  } catch {
    // The navigator itself crashed (whole-app error): start over from home.
    if (Platform.OS === "web") window.location.assign("/");
  }
}

/** Shown instead of a screen (or the whole app) that crashed while rendering:
 * a back arrow to the previous screen, and Try again. Deliberately never
 * shows `error` — React already logs it to the console. */
export function CrashScreen({ error, retry }: ErrorBoundaryProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [reloading] = useState(() => claimStaleReload(error));

  useEffect(() => {
    if (reloading) window.location.reload();
  }, [reloading]);

  // On the web a crash can be a page chunk that failed to download, and React
  // caches that failure — only a reload fetches it again.
  const onRetry = () => (Platform.OS === "web" ? window.location.reload() : retry());
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Pressable
        onPress={goBack}
        onLongPress={holdLabel("Go back")}
        hitSlop={12}
        accessibilityRole="button"
        accessibilityLabel={t("ledger.goBack")}
        style={{ position: "absolute", zIndex: 1, top: insets.top + 12, left: 16 }}
      >
        <Ionicons name="chevron-back" size={26} color={colors.textPrimary} />
      </Pressable>
      {reloading ? <LoadingView /> : <ErrorView message={GENERIC_ERROR_MESSAGE} onRetry={onRetry} />}
    </View>
  );
}
