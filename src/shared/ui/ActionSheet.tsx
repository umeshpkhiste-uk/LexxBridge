import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Pressable } from "@/shared/ui/Pressable";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppModal } from "./AppModal";
import { useTheme } from "./theme";
import { t } from "@/shared/i18n/instance";

export type SheetAction = {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  /** Renders the icon and label in the danger color — for irreversible
   * actions like "Delete". */
  destructive?: boolean;
};

type Props = {
  visible: boolean;
  title?: string;
  actions: SheetAction[];
  onClose: () => void;
};

/** Bottom sheet of actions — Android's Alert caps out at three buttons. */
export function ActionSheet({ visible, title, actions, onClose }: Props) {
  const { colors, spacing, radius, typography } = useTheme();
  const insets = useSafeAreaInsets();
  // The sheet closes on the first tap, but two fast taps (two fingers, or a
  // tap landing right as the sheet starts to dismiss) can both land before
  // it unmounts — this guards against firing two actions from one open.
  // Keyed on `title` too, not just `visible`: a caller that opens a second
  // sheet from inside the first one's onPress (e.g. picking a period, then
  // immediately showing the share-channel sheet) never sees `visible` go
  // false in between — React batches both state updates — so relying on
  // `visible` alone left the guard permanently tripped for every sheet
  // after the first. `title` changing is what actually marks a new sheet.
  const firedRef = useRef(false);
  useEffect(() => {
    firedRef.current = false;
  }, [visible, title]);

  const content = (
    <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel={t("common.closeMenu")}>
      <Pressable
        style={[
          styles.sheet,
          {
            backgroundColor: colors.surface,
            borderTopLeftRadius: radius.lg,
            borderTopRightRadius: radius.lg,
            paddingBottom: insets.bottom + spacing.sm,
            paddingTop: spacing.sm,
          },
        ]}
      >
        {title ? (
          <Text
            numberOfLines={1}
            style={[typography.label, { color: colors.textSecondary, padding: spacing.md, paddingBottom: spacing.sm }]}
          >
            {title}
          </Text>
        ) : null}
        {actions.map((action) => (
          <Pressable
            key={action.label}
            onPress={() => {
              if (firedRef.current) return;
              firedRef.current = true;
              onClose();
              action.onPress();
            }}
            style={({ pressed }) => [
              styles.action,
              { paddingHorizontal: spacing.md, backgroundColor: pressed ? colors.surfaceAlt : "transparent" },
            ]}
          >
            <Ionicons
              name={action.icon}
              size={22}
              color={action.destructive ? colors.danger : colors.textSecondary}
              style={{ width: 36 }}
            />
            <Text style={[typography.body, { color: action.destructive ? colors.danger : colors.textPrimary, fontSize: 16 }]}>
              {action.label}
            </Text>
          </Pressable>
        ))}
        <View style={{ height: spacing.xs }} />
      </Pressable>
    </Pressable>
  );

  return (
    <AppModal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {content}
    </AppModal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(15, 23, 42, 0.4)" },
  sheet: {},
  action: { flexDirection: "row", alignItems: "center", minHeight: 52 },
});
