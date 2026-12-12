import { zodResolver } from "@hookform/resolvers/zod";
import { router } from "expo-router";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Platform, Text } from "react-native";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { updatePassword } from "@/features/auth/api";
import { useAuth } from "@/features/auth/AuthProvider";
import { Button } from "@/shared/ui/Button";
import { ScreenContainer } from "@/shared/ui/ScreenContainer";
import { TextField } from "@/shared/ui/TextField";
import { useTheme } from "@/shared/ui/theme";
import { confirmAlert } from "@/shared/lib/alert";
import { supabase } from "@/shared/lib/supabase";
import { isMobileWeb, openApp } from "@/shared/lib/openApp";

const isWeb = Platform.OS === "web";

const schema = z
  .object({
    password: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .regex(/[A-Z]/, "Include at least one uppercase letter")
      .regex(/[0-9]/, "Include at least one number"),
    confirmPassword: z.string(),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: "Passwords don't match",
    path: ["confirmPassword"],
  });
type Values = z.infer<typeof schema>;

export default function ResetPasswordScreen() {
  const { colors, spacing, typography } = useTheme();
  const { t } = useTranslation();
  const { clearPasswordRecovery } = useAuth();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { password: "", confirmPassword: "" },
  });

  const onSubmit = async (values: Values) => {
    setSubmitError(null);
    setIsSubmitting(true);
    const { error } = await updatePassword(values.password);
    setIsSubmitting(false);

    if (error) {
      setSubmitError(error);
      return;
    }

    // The recovery link left us with a temporary authenticated session;
    // sign out and send the advocate back through a normal sign-in with
    // their new password rather than silently keeping them logged in.
    await supabase.auth.signOut();
    const toSignIn = () => {
      clearPasswordRecovery();
      router.replace("/(auth)");
    };
    // Web: then stay on a "done" screen (still in recovery, so the route stays open) — the account is used in the app, not the browser.
    confirmAlert(t("reset.doneTitle"), t("reset.updatedPopup"), [{ text: t("common.ok"), onPress: isWeb ? undefined : toSignIn }]);
    if (isWeb) setDone(true);
  };

  if (done) {
    return (
      <ScreenContainer scroll>
        <Text style={[typography.title, { color: colors.textPrimary, marginBottom: spacing.xs }]}>
          {t("reset.doneTitle")}
        </Text>
        <Text style={[typography.body, { color: colors.textSecondary, marginBottom: spacing.lg }]}>
          {t(isMobileWeb ? "reset.doneBodyMobile" : "reset.doneBodyDesktop")}
        </Text>
        {isMobileWeb ? <Button label={t("reset.openApp")} onPress={openApp} /> : null}
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer scroll>
      <Text style={[typography.title, { color: colors.textPrimary, marginBottom: spacing.xs }]}>
        {t("reset.title")}
      </Text>
      <Text style={[typography.body, { color: colors.textSecondary, marginBottom: spacing.lg }]}>
        {t("reset.subtitle")}
      </Text>

      <Controller
        control={control}
        name="password"
        render={({ field }) => (
          <TextField
            label={t("reset.newPassword")}
            placeholder={t("reset.rules")}
            secureTextEntry
            autoComplete="new-password"
            value={field.value}
            onChangeText={field.onChange}
            error={errors.password?.message}
          />
        )}
      />
      <Controller
        control={control}
        name="confirmPassword"
        render={({ field }) => (
          <TextField
            label={t("reset.confirm")}
            placeholder={t("reset.reenter")}
            secureTextEntry
            value={field.value}
            onChangeText={field.onChange}
            error={errors.confirmPassword?.message}
          />
        )}
      />

      {submitError ? (
        <Text style={[typography.caption, { color: colors.danger, marginBottom: spacing.md }]}>
          {submitError}
        </Text>
      ) : null}

      <Button label={t("reset.update")} onPress={handleSubmit(onSubmit)} loading={isSubmitting} />
    </ScreenContainer>
  );
}
