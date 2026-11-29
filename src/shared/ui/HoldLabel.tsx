import { useEffect, useState } from "react";
import { GestureResponderEvent, Platform, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useTheme } from "./theme";

type Shown = { label: string; x: number; y: number; key: number };
let listener: ((shown: Shown) => void) | null = null;
let counter = 0;

const SHOW_MS = 1500;
const MAX_WIDTH = 220;

/** onLongPress handler for an icon-only button: shows its name next to the
 * finger for a moment — the phone stand-in for the web's hover tooltip
 * (WebTooltipHost). Usage: <Pressable onLongPress={holdLabel("Edit case")} …> */
export function holdLabel(label: string) {
  return (e: GestureResponderEvent) => {
    if (Platform.OS === "web") return; // the web shows it on hover instead
    listener?.({ label, x: e.nativeEvent.pageX, y: e.nativeEvent.pageY, key: ++counter });
  };
}

/** Draws holdLabel()'s bubble. Mount once at the app root, above the
 * screens. (A button inside a bottom sheet shows it under the sheet.) */
export function HoldLabelHost() {
  const { colors, typography } = useTheme();
  const { width } = useWindowDimensions();
  const [shown, setShown] = useState<Shown | null>(null);

  useEffect(() => {
    listener = setShown;
    return () => {
      listener = null;
    };
  }, []);

  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(() => setShown(null), SHOW_MS);
    return () => clearTimeout(timer);
  }, [shown]);

  if (!shown) return null;
  // Above the finger so the hand doesn't cover it; kept inside the screen.
  const left = Math.min(Math.max(shown.x - MAX_WIDTH / 2, 8), width - MAX_WIDTH - 8);
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 2000 }]}>
      <View style={{ position: "absolute", left, width: MAX_WIDTH, top: Math.max(shown.y - 64, 8), alignItems: "center" }}>
        <Text
          key={shown.key}
          style={[
            typography.caption,
            { fontWeight: "500", color: colors.background, backgroundColor: colors.textPrimary },
            styles.bubble,
          ]}
        >
          {shown.label}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bubble: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, overflow: "hidden" },
});
