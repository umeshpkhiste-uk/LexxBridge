import { DarkTheme, DefaultTheme, router, Stack, ThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { allowScreenCaptureAsync, enableAppSwitcherProtectionAsync, preventScreenCaptureAsync } from "expo-screen-capture";
import { useEffect, useRef, useState } from "react";
import { AppState, Platform, View } from "react-native";
import { t } from "@/shared/i18n/instance";
import { alertMessage } from "@/shared/lib/alert";
import { AuthProvider, useAuth } from "@/features/auth/AuthProvider";
import { getSavedLoginUser, isBiometricEnabledFor, loginWithSavedSession } from "@/features/biometric/biometric";
import { getAppLockMethod, rememberLockedAccount } from "@/features/applock/appLock";
import { AppLockScreen } from "@/features/applock/AppLockScreen";
import { ConsentScreen } from "@/features/legal/ConsentScreen";
import { ensureKeyPair, fetchKeyBackup, hasLocalKey, KeyBackupRow } from "@/features/messaging/encryption";
import { MessageRestoreScreen } from "@/features/messaging/MessageRestoreScreen";
import { PresenceProvider } from "@/features/presence/PresenceProvider";
import { restoreLanguagePreference } from "@/shared/i18n/i18n";
import { NETWORK_ERROR_MESSAGE } from "@/shared/lib/errors";
import { AppFrame } from "@/shared/ui/appFrame";
import { CrashScreen } from "@/shared/ui/CrashScreen";
import { LoadingView } from "@/shared/ui/LoadState";
import { useTheme } from "@/shared/ui/theme";
import { restoreThemePreference } from "@/shared/ui/themePreference";
import { WebAlertHost } from "@/shared/ui/WebAlertHost";
import { WebTooltipHost } from "@/shared/ui/WebTooltipHost";
import { HoldLabelHost } from "@/shared/ui/HoldLabel";

// A screen that crashes while rendering shows this instead of a blank page or
// the raw error: in place for a screen (headers and tabs stay), or for the
// whole app if a layout itself crashes.
export { CrashScreen as ErrorBoundary };
export const unstable_settings = { screenErrorBoundary: CrashScreen };

/** locked: gate a saved session. login: logged out, but a PIN / pattern
 * can sign this user back in with the token kept at log out. */
type LockState = "checking" | "locked" | "login" | "unlocked";

/** How long the app may be away (e.g. in the photo picker) before it asks for the lock again. */
const LOCK_GRACE_MS = 60_000;

function RootNavigator() {
  const { session, isLoading, isPasswordRecovery, deepLinkError, consentStatus } = useAuth();
  // A signed-in user who hasn't accepted the current Terms/Privacy Policy
  // version is held on /consent until they accept or sign out (DPDP Act §6).
  const needsConsent = !isPasswordRecovery && !!session && consentStatus === "needed";
  const consentOk = !!session && consentStatus === "ok";
  const { colors } = useTheme();
  const [lockState, setLockState] = useState<LockState>("checking");
  const [savedUserId, setSavedUserId] = useState<string | null>(null);
  const hasCheckedLock = useRef(false);
  const [pendingRestore, setPendingRestore] = useState<{ userId: string; backup: KeyBackupRow } | null>(null);

  // Makes sure a device key pair exists (and its public half is uploaded)
  // as soon as this device has a session, so other advocates can message
  // this account securely without waiting for it to open a chat first. If
  // this device has no local key yet but the account has a passphrase
  // backup, hold off on generating a brand-new key — that would publish a
  // new public key and strand the backup's messages — and ask for the
  // passphrase instead via the gate rendered below.
  useEffect(() => {
    if (!session) return;
    let active = true;
    (async () => {
      if (await hasLocalKey()) {
        ensureKeyPair().catch(() => {});
        return;
      }
      const backup = await fetchKeyBackup(session.user.id);
      if (!active) return;
      if (backup) setPendingRestore({ userId: session.user.id, backup });
      else ensureKeyPair().catch(() => {});
      // Couldn't tell whether there's a backup (e.g. no network): don't
      // generate a key over one that may exist.
    })().catch(() => {});
    return () => {
      active = false;
    };
  }, [session]);

  // The lock (Face ID and/or PIN / pattern) only gates a session restored on
  // cold start here. A session created during this run (password or
  // biometric login) has already proven who the user is — but it still gets
  // re-armed on every background transition below, so the lock isn't
  // skippable for the rest of the process lifetime after that first proof.
  useEffect(() => {
    if (isLoading || hasCheckedLock.current) return;
    hasCheckedLock.current = true;
    const decide = async (): Promise<LockState> => {
      if (isPasswordRecovery) return "unlocked";
      if (session) {
        const [biometricOn, lockMethod] = await Promise.all([isBiometricEnabledFor(session.user.id), getAppLockMethod(session.user.id)]);
        if (lockMethod) await rememberLockedAccount(session.user.id);
        return biometricOn || lockMethod ? "locked" : "unlocked";
      }
      // Logged out earlier with a PIN / pattern or fingerprint/face login set:
      // ask for only that, not the password page.
      const userId = await getSavedLoginUser();
      if (userId && ((await getAppLockMethod(userId)) || (await isBiometricEnabledFor(userId)))) {
        setSavedUserId(userId);
        return "login";
      }
      return "unlocked";
    };
    decide()
      .then(setLockState)
      .catch(() => setLockState("unlocked"));
  }, [isLoading, session, isPasswordRecovery]);

  // The cold-start check above only runs once per process lifetime
  // (`hasCheckedLock`), so without this, backgrounding the app and
  // switching back (no relaunch, no cold start) would skip the lock screen
  // entirely for the rest of the session — defeating the whole point of a
  // PIN/Face ID lock. Re-arm it on every background transition instead.
  const lockStateRef = useRef(lockState);
  useEffect(() => {
    lockStateRef.current = lockState;
  }, [lockState]);
  useEffect(() => {
    if (!session || isPasswordRecovery) return;
    // Locks on coming back after more than LOCK_GRACE_MS away, not on every
    // background: on Android the gallery, camera, file picker, share sheet and
    // dialer all background the app, so attaching a photo asked for the PIN
    // and the lock screen (which replaces the navigator) lost the screen and
    // the picked file.
    let backgroundedAt: number | null = null;
    const subscription = AppState.addEventListener("change", (nextAppState) => {
      // "inactive" (iOS control center, share sheet, incoming call) is too
      // noisy to lock on; only a real background transition counts.
      if (nextAppState === "background") {
        backgroundedAt = Date.now();
        return;
      }
      if (nextAppState !== "active" || backgroundedAt === null) return;
      const away = Date.now() - backgroundedAt;
      backgroundedAt = null;
      if (away < LOCK_GRACE_MS || lockStateRef.current !== "unlocked") return;
      Promise.all([isBiometricEnabledFor(session.user.id), getAppLockMethod(session.user.id)])
        .then(([biometricOn, lockMethod]) => {
          if (biometricOn || lockMethod) setLockState("locked");
        })
        .catch(() => {});
    });
    return () => subscription.remove();
  }, [session, isPasswordRecovery]);

  // Logging out during this run: if a PIN / pattern or fingerprint/face login is set, go straight to
  // the lock screen (log back in with it) instead of the login page.
  const previousUserId = useRef<string | null>(null);
  useEffect(() => {
    const currentUserId = session?.user.id ?? null;
    const loggedOut = previousUserId.current !== null && currentUserId === null;
    previousUserId.current = currentUserId;
    if (!loggedOut || isPasswordRecovery) return;
    let active = true;
    getSavedLoginUser()
      .then(async (userId) => {
        if (!active || !userId || !((await getAppLockMethod(userId)) || (await isBiometricEnabledFor(userId)))) return;
        setSavedUserId(userId);
        setLockState("login");
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [session, isPasswordRecovery]);

  // When recovery starts, the screen the user was on becomes locked and the
  // router would otherwise fall back to any public route (e.g. /legal/terms)
  // — send them to the reset screen explicitly instead.
  const navigatorReady = !isLoading && lockState === "unlocked";
  useEffect(() => {
    if (!navigatorReady) return;
    if (isPasswordRecovery) router.replace("/reset-password");
    // A failed link leaves /reset-password locked; show the sign-in screen
    // (which explains the error) rather than a fallback public page.
    else if (deepLinkError && !session) router.replace("/");
  }, [isPasswordRecovery, navigatorReady, deepLinkError, session]);

  const checkingConsent = !!session && !isPasswordRecovery && consentStatus === "checking";
  if (isLoading || lockState === "checking" || (checkingConsent && lockState === "unlocked")) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <LoadingView />
      </View>
    );
  }

  if (lockState === "login" && savedUserId && !session) {
    return (
      <AppLockScreen
        userId={savedUserId}
        mode="login"
        onUnlock={async () => {
          const { error } = await loginWithSavedSession();
          // Stay on the lock screen: the saved login still works once online.
          if (error === NETWORK_ERROR_MESSAGE) return alertMessage(t("msg.loginFailed"), error);
          if (error) alertMessage(t("msg.pleaseLogIn"), error);
          setLockState("unlocked");
        }}
        onSignedOut={() => setLockState("unlocked")}
      />
    );
  }

  if (lockState === "locked" && session) {
    return (
      <AppLockScreen userId={session.user.id} onUnlock={() => setLockState("unlocked")} onSignedOut={() => setLockState("unlocked")} />
    );
  }

  if (needsConsent) return <ConsentScreen />;

  // Only for the account it was found for: after a sign-out, the next account saw the previous one's restore prompt.
  if (pendingRestore && session && pendingRestore.userId === session.user.id) {
    return (
      <MessageRestoreScreen
        userId={pendingRestore.userId}
        backup={pendingRestore.backup}
        onDone={() => setPendingRestore(null)}
      />
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      {/* A password-recovery deep link establishes a real session (that's how
          updateUser() is allowed to work), so it's checked before the normal
          session guard below — otherwise the user would be dropped straight
          into the authenticated app instead of the "set new password" screen. */}
      <Stack.Protected guard={isPasswordRecovery}>
        <Stack.Screen name="reset-password" />
      </Stack.Protected>
      <Stack.Protected guard={!isPasswordRecovery && !session}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Protected guard={!isPasswordRecovery && consentOk}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      {/* Social sign-in redirect target; just forwards into the app. */}
      <Stack.Screen name="auth-callback" />
      {/* Public legal pages (Privacy Policy, Terms, account deletion) — kept
          outside the (auth)/(app) guards so their Vercel URLs work for
          signed-out visitors and Play Store review. */}
      <Stack.Screen name="legal" />
    </Stack>
  );
}

/**
 * Feeds the app palette to React Navigation. Without this the navigators
 * keep their default light background, which shows through anywhere a
 * screen or the tab bar doesn't paint itself — e.g. a white strip behind the
 * tab bar's rounded corners in dark mode.
 */
function NavigationTheme({ children }: { children: React.ReactNode }) {
  const { colors, scheme } = useTheme();
  const base = scheme === "dark" ? DarkTheme : DefaultTheme;
  return (
    <ThemeProvider
      value={{
        ...base,
        colors: {
          ...base.colors,
          primary: colors.brand,
          background: colors.background,
          card: colors.surface,
          text: colors.textPrimary,
          border: colors.border,
          notification: colors.danger,
        },
      }}
    >
      {/* Clock/battery icons follow the app's own theme: with Settings → dark
          on a light phone they stayed dark on the dark header. */}
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      {children}
    </ThemeProvider>
  );
}

export default function RootLayout() {
  useEffect(() => {
    // Blocks screenshots and screen recording for the whole app (Android:
    // FLAG_SECURE, shows a black screen to anything that tries; iOS 13+:
    // the OS itself refuses the capture). Case, client and financial data
    // shown here should never end up in a photo library or a recording.
    // Not available on web, which has no OS-level capture to block.
    // EXPO_PUBLIC_ALLOW_SCREEN_CAPTURE=1 is set only in the automated-testing
    // build (lexxbridge-testers), whose agents work from screenshots — never
    // in the EAS store builds.
    if (Platform.OS !== "web" && process.env.EXPO_PUBLIC_ALLOW_SCREEN_CAPTURE !== "1") {
      preventScreenCaptureAsync().catch(() => {});
    }

    restoreThemePreference();
    restoreLanguagePreference();
    // iOS can't block the app-switcher snapshot the same way, so this blurs
    // it instead of leaving sensitive content visible when the app isn't focused.
    if (Platform.OS === "ios") enableAppSwitcherProtectionAsync().catch(() => {});

    return () => {
      if (Platform.OS !== "web") {
        allowScreenCaptureAsync().catch(() => {});
      }
    };
  }, []);

  return (
    <NavigationTheme>
      <AppFrame>
        <WebAlertHost />
        <WebTooltipHost />
        <AuthProvider>
          <PresenceProvider>
            <RootNavigator />
          </PresenceProvider>
        </AuthProvider>
        <HoldLabelHost />
      </AppFrame>
    </NavigationTheme>
  );
}
