import { HeaderShownContext } from "expo-router/react-navigation";
import { PropsWithChildren, useContext, useEffect, useRef } from "react";
import { Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View, ViewStyle, type ScrollViewInstance } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme } from "./theme";

type Props = PropsWithChildren<{
  scroll?: boolean;
  style?: ViewStyle;
}>;

const BELOW_FIELD = 96;
const TOP_KEEP = 96;

export function ScreenContainer({ children, scroll = false, style }: Props) {
  const { colors, spacing } = useTheme();
  // A navigation header already clears the status bar; adding the top inset
  // again would leave a blank band under it.
  const hasHeader = useContext(HeaderShownContext);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const offsetY = useRef(0);

  // The padding below shrinks the scroll area for the keyboard, but nothing
  // scrolls the field being typed in back into view: do that here.
  useEffect(() => {
    if (!scroll || Platform.OS === "web") return;
    const sub = Keyboard.addListener("keyboardDidShow", (e) => {
      // Wait a frame or two for the padding to apply, so the scroll range exists.
      setTimeout(() => {
        TextInput.State.currentlyFocusedInput()?.measureInWindow((_x, y, _w, h) => {
          // Also bring ~one button's height below the field into view, so the
          // form's next action (Sign In, Save) isn't left under the keyboard —
          // but never scroll the field itself up past the top of the screen.
          const hidden = y + h + spacing.md + BELOW_FIELD - e.endCoordinates.screenY;
          const scrollBy = Math.min(hidden, y - TOP_KEEP);
          if (scrollBy > 0) scrollRef.current?.scrollTo({ y: offsetY.current + scrollBy });
        });
      }, 100);
    });
    return () => sub.remove();
  }, [scroll, spacing.md]);

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: colors.background }]} edges={hasHeader ? ["bottom"] : ["top", "bottom"]}>
      {/* "padding" on Android too: with edge-to-edge the window no longer
          resizes for the keyboard, so forms ended up under it. */}
      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        {scroll ? (
          <ScrollView
            ref={scrollRef}
            onScroll={(e) => (offsetY.current = e.nativeEvent.contentOffset.y)}
            scrollEventThrottle={64}
            contentContainerStyle={[styles.content, { padding: spacing.lg }, style]}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>
        ) : (
          <View style={[styles.content, { padding: spacing.lg }, style]}>{children}</View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { flexGrow: 1 },
});
