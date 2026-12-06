import Ionicons from "@expo/vector-icons/Ionicons";
import { forwardRef, useState } from "react";
import { StyleSheet, Text, TextInput, TextInputProps, View, type TextInputInstance } from "react-native";
import { Pressable } from "@/shared/ui/Pressable";
import { useTranslation } from "react-i18next";
import { useTheme } from "./theme";
import { holdLabel } from "./HoldLabel";
import { localizeMessage } from "@/shared/lib/errors";

type Props = TextInputProps & {
  label: string;
  error?: string;
};

export const TextField = forwardRef<TextInputInstance, Props>(function TextField(
  { label, error, style, secureTextEntry, multiline, ...inputProps },
  ref
) {
  const { colors, radius, spacing, typography } = useTheme();
  const { t } = useTranslation();
  const [isRevealed, setIsRevealed] = useState(false);
  const canToggleVisibility = secureTextEntry !== undefined;

  return (
    <View style={{ marginBottom: spacing.md }}>
      {label ? (
        <Text style={[typography.label, { color: colors.textSecondary, marginBottom: spacing.xs }]}>
          {label}
        </Text>
      ) : null}
      <View style={{ position: "relative", justifyContent: "center" }}>
        <TextInput
          ref={ref}
          placeholderTextColor={colors.textSecondary}
          secureTextEntry={canToggleVisibility ? secureTextEntry && !isRevealed : secureTextEntry}
          multiline={multiline}
          scrollEnabled={multiline ? false : undefined}
          style={[
            // Multi-line fields grow with their text; a fixed height here
            // fights the native text view and leaves the box uneditable.
            multiline ? [styles.multiline, { paddingVertical: spacing.sm + 4 }] : styles.input,
            typography.body,
            {
              color: colors.textPrimary,
              backgroundColor: colors.surface,
              borderColor: error ? colors.danger : colors.border,
              borderRadius: radius.lg,
              paddingHorizontal: spacing.md,
              paddingRight: canToggleVisibility ? spacing.xl + spacing.md : spacing.md,
            },
            style,
          ]}
          {...inputProps}
        />
        {canToggleVisibility ? (
          <Pressable
            onLongPress={holdLabel(isRevealed ? t("field.hidePassword") : t("field.showPassword"))}
            onPress={() => setIsRevealed((v) => !v)}
            hitSlop={8}
            accessibilityLabel={isRevealed ? t("field.hidePassword") : t("field.showPassword")}
            style={{ position: "absolute", right: spacing.md - 12, ...TAP_TARGET }}
          >
            <Ionicons name={isRevealed ? "eye-off-outline" : "eye-outline"} size={20} color={colors.textSecondary} />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Text style={[typography.caption, { color: colors.danger, marginTop: spacing.xs }]}>{localizeMessage(error)}</Text>
      ) : null}
    </View>
  );
});

// At least 44x44 so the small eye icon is easy to hit.
const TAP_TARGET = { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" } as const;

const styles = StyleSheet.create({
  input: {
    // min, not fixed: at large accessibility text a fixed 48 clipped the text.
    minHeight: 48,
    borderWidth: StyleSheet.hairlineWidth * 2,
  },
  multiline: {
    minHeight: 96,
    textAlignVertical: "top",
    borderWidth: StyleSheet.hairlineWidth * 2,
  },
});
