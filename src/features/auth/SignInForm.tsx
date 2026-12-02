import { zodResolver } from "@hookform/resolvers/zod";
import { Link } from "expo-router";
import { useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Text, View, type TextInputInstance } from "react-native";
import { useTranslation } from "react-i18next";
import { GENERIC_ERROR_MESSAGE, localizeMessage } from "@/shared/lib/errors";
import { useGuardedPress } from "@/shared/lib/useGuardedPress";
import { Button } from "@/shared/ui/Button";
import { TextField } from "@/shared/ui/TextField";
import { useTheme } from "@/shared/ui/theme";
import { signInWithEmail } from "./api";
import { SignInValues, signInSchema } from "./schemas";

/**
 * Email + password sign-in: the fields, "Forgot Password?" link, and Sign
 * In button, with no surrounding layout of its own. Embedded directly on
 * the welcome screen and reused as-is on the dedicated sign-in screen, so
 * both stay in sync.
 */
export function SignInForm() {
  const { colors, spacing, typography } = useTheme();
  const { t } = useTranslation();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<SignInValues>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: "", password: "" },
  });

  const onSubmit = async (values: SignInValues) => {
    setSubmitError(null);
    setIsSubmitting(true);
    try {
      const { error } = await signInWithEmail(values);
      // On success, AuthProvider's onAuthStateChange updates the session and
      // the root navigator's Stack.Protected guard switches to the (app) group.
      if (error) setSubmitError(error);
    } catch {
      // Thrown, not returned: e.g. the keychain refused to save the session.
      // Without this the button spun forever.
      setSubmitError(GENERIC_ERROR_MESSAGE);
    } finally {
      setIsSubmitting(false);
    }
  };
  // Enter key and the button share one guard, so pressing both (or Enter
  // twice) while signing in sends one request.
  const submit = useGuardedPress(() => handleSubmit(onSubmit)());

  const passwordRef = useRef<TextInputInstance>(null);

  return (
    <View>
      <Controller
        control={control}
        name="email"
        render={({ field }) => (
          <TextField
            label={t("signIn.email")}
            placeholder="you@example.com"
            autoCapitalize="none"
            keyboardType="email-address"
            autoComplete="email"
            returnKeyType="next"
            onSubmitEditing={() => passwordRef.current?.focus()}
            value={field.value}
            onChangeText={field.onChange}
            error={errors.email?.message}
          />
        )}
      />
      <Controller
        control={control}
        name="password"
        render={({ field }) => (
          <TextField
            ref={passwordRef}
            label={t("signIn.password")}
            placeholder={t("signIn.passwordPlaceholder")}
            secureTextEntry
            autoComplete="password"
            // The keyboard's action key signs in, so the button it may cover isn't needed.
            returnKeyType="go"
            onSubmitEditing={submit}
            value={field.value}
            onChangeText={field.onChange}
            error={errors.password?.message}
          />
        )}
      />

      <Link href="/(auth)/forgot-password" style={{ alignSelf: "flex-end", paddingVertical: 12, marginTop: -12, marginBottom: spacing.lg - 12 }}>
        <Text style={[typography.caption, { color: colors.accent, fontWeight: "600" }]}>{t("signIn.forgot")}</Text>
      </Link>

      {submitError ? (
        <Text style={[typography.caption, { color: colors.danger, marginBottom: spacing.md }]}>{localizeMessage(submitError)}</Text>
      ) : null}

      <Button label={t("signIn.submit")} onPress={submit} loading={isSubmitting} pill />
    </View>
  );
}
