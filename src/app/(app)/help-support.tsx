import { router } from "expo-router";
import { useState } from "react";
import { Text } from "react-native";
import { useTranslation } from "react-i18next";
import { countWords, FEEDBACK_MAX_CHARS, FEEDBACK_MAX_WORDS, submitFeedback } from "@/features/feedback/api";
import { alertMessage, confirmAlert } from "@/shared/lib/alert";
import { friendlyErrorMessage } from "@/shared/lib/errors";
import { Button } from "@/shared/ui/Button";
import { ScreenContainer } from "@/shared/ui/ScreenContainer";
import { TextField } from "@/shared/ui/TextField";
import { useTheme } from "@/shared/ui/theme";

export default function HelpSupportScreen() {
  const { colors, spacing, typography } = useTheme();
  const { t } = useTranslation();
  const [comment, setComment] = useState("");
  const [isSending, setIsSending] = useState(false);

  const wordCount = countWords(comment);
  const overWordLimit = wordCount > FEEDBACK_MAX_WORDS;
  const overCharLimit = comment.length > FEEDBACK_MAX_CHARS;
  const overLimit = overWordLimit || overCharLimit;

  const handleSend = async () => {
    setIsSending(true);
    try {
      await submitFeedback(comment);
      setComment("");
      // Tapping OK is what was leaving people stuck on this screen before —
      // go back to Profile right after they acknowledge it.
      confirmAlert(t("help.thanks"), t("help.sent"), [
        { text: t("common.ok"), onPress: () => router.back() },
      ]);
    } catch (err) {
      alertMessage(t("help.sendFailed"), friendlyErrorMessage(err));
    } finally {
      setIsSending(false);
    }
  };

  return (
    <ScreenContainer scroll>
      <Text style={[typography.body, { color: colors.textSecondary, marginBottom: spacing.lg }]}>
        Have an idea, a complaint, or something that isn&apos;t working right? Tell us about it below and it&apos;ll
        go straight to the LexxBridge team.
      </Text>

      <TextField
        label={t("help.label")}
        value={comment}
        onChangeText={setComment}
        placeholder={t("help.placeholder")}
        multiline
        numberOfLines={8}
        maxLength={FEEDBACK_MAX_CHARS}
        style={{ minHeight: 160, textAlignVertical: "top" }}
        error={
          overCharLimit
            ? t("help.maxChars", { count: FEEDBACK_MAX_CHARS })
            : overWordLimit
              ? t("help.maxWords", { count: FEEDBACK_MAX_WORDS })
              : undefined
        }
      />

      <Text
        style={[
          typography.caption,
          { color: overLimit ? colors.danger : colors.textSecondary, marginTop: -spacing.sm, marginBottom: spacing.lg, textAlign: "right" },
        ]}
      >
        {wordCount} / {FEEDBACK_MAX_WORDS} words · {comment.length} / {FEEDBACK_MAX_CHARS} characters
      </Text>

      <Button label={t("reminder.send")} onPress={handleSend} loading={isSending} disabled={!comment.trim() || overLimit} />
    </ScreenContainer>
  );
}
