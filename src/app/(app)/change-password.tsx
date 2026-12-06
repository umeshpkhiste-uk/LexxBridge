import { zodResolver } from "@hookform/resolvers/zod";
import { router } from "expo-router";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Text } from "react-native";
import { Pressable } from "@/shared/ui/Pressable";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { requestPasswordReset, signOut, updatePassword, verifyCurrentPassword } from "@/features/auth/api";
import { useAuth } from "@/features/auth/AuthProvider";
import { forgetSavedLogin } from "@/features/biometric/biometric";
import { clearDeviceNotifications, unregisterPushToken } from "@/features/notifications/device";
import { alertMessage, confirmAlert } from "@/shared/lib/alert";
import { Button } from "@/shared/ui/Button";
import { ScreenContainer } from "@/shared/ui/ScreenContainer";
import { TextField } from "@/shared/ui/TextField";
import { localizeMessage, NETWORK_ERROR_MESSAGE } from "@/shared/lib/errors";
import { useTheme } from "@/shared/ui/theme";

const schema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password"),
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

/** Profile → Change password: change it in-app with the current password,
 * instead of always emailing a reset link. Someone who's forgotten their
 * current password falls back to that email link below the form. */
export default function ChangePasswordScreen() {
  const { colors, spacing, typography } = useTheme();
  const { t } = useTranslation();
  const { session } = useAuth();
  const email = session?.user.email ?? null;
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const {
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { currentPassword: "", password: "", confirmPassword: "" },
  });

  const onSubmit = async (values: Values) => {
    if (!email) return;
    setSubmitError(null);
    setIsSubmitting(true);

    const verify = await verifyCurrentPassword(email, values.currentPassword);
    if (verify.error) {
      setIsSubmitting(false);
      if (verify.error === NETWORK_ERROR_MESSAGE) setSubmitError(verify.error);
      else setError("currentPassword", { message: "That's not your current password." });
      return;
    }

    const { error } = await updatePassword(values.password);
    setIsSubmitting(false);
    if (error) {
      setSubmitError(error);
      return;
    }

    // Sign this device out too, so the next sign-in proves the new
    // password. Done straight away rather than when the alert is dismissed,
    // so closing the app on the alert can't leave the old session behind.
    // Push is unregistered first (it needs the session), and any saved
    // Face ID / PIN login is dropped — it would otherwise skip the new
    // password. signOut() revokes every session, this one included.
    await unregisterPushToken().catch(() => {});
    await clearDeviceNotifications().catch(() => {});
    await forgetSavedLogin().catch(() => {});
    await signOut();
    router.replace("/(auth)");
    alertMessage(t("changePw.updatedTitle"), t("changePw.updatedBody"));
  };

  const handleForgotPassword = () => {
    if (!email) return;
    confirmAlert(t("changePw.forgotTitle"), t("changePw.emailLink", { email }), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("changePw.sendLink"),
        onPress: async () => {
          const { error } = await requestPasswordReset(email);
          if (error) alertMessage(t("changePw.sendFailed"), error);
          else alertMessage(t("changePw.checkEmail"), t("changePw.openLink"));
        },
      },
    ]);
  };

  return (
    <ScreenContainer scroll>
      <Text style={[typography.title, { color: colors.textPrimary, marginBottom: spacing.xs }]}>{t("header.changePassword")}</Text>
      <Text style={[typography.body, { color: colors.textSecondary, marginBottom: spacing.lg }]}>
        {t("changePw.subtitle")}
      </Text>

      <Controller
        control={control}
        name="currentPassword"
        render={({ field }) => (
          <TextField
            label={t("changePw.current")}
            placeholder={t("changePw.currentPlaceholder")}
            secureTextEntry
            autoComplete="current-password"
            value={field.value}
            onChangeText={field.onChange}
            error={errors.currentPassword?.message}
          />
        )}
      />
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
            autoComplete="new-password"
            value={field.value}
            onChangeText={field.onChange}
            error={errors.confirmPassword?.message}
          />
        )}
      />

      {submitError ? <Text style={[typography.caption, { color: colors.danger, marginBottom: spacing.md }]}>{localizeMessage(submitError)}</Text> : null}

      <Button label={t("reset.update")} onPress={handleSubmit(onSubmit)} loading={isSubmitting} />

      <Pressable onPress={handleForgotPassword} style={{ marginTop: spacing.lg, alignSelf: "center" }}>
        <Text style={[typography.body, { color: colors.brand }]}>{t("changePw.forgotTitle")}</Text>
      </Pressable>
    </ScreenContainer>
  );
}
