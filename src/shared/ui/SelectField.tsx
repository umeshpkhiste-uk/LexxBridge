import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Keyboard, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View, type ViewInstance } from "react-native";
import { Pressable } from "@/shared/ui/Pressable";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppModal } from "./AppModal";
import { measureAnchor, type MenuAnchor } from "./menuAnchor";
import { useTranslation } from "react-i18next";
import { useTheme } from "./theme";

export type SelectOption<T extends string> = {
  value: T;
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
};

type Props<T extends string> = {
  label: string;
  value: T | null;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  placeholder?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  /** Adds a search box to the sheet (for long lists). */
  searchable?: boolean;
  /** Lets the user pick what they typed when it isn't in the list. */
  allowCustom?: boolean;
  /** Keyboard for the search box, e.g. "number-pad" for PIN codes. */
  searchKeyboard?: "default" | "number-pad";
  disabled?: boolean;
  /** Shown instead of the options while they load. */
  loading?: boolean;
  /** Text under the field when there's nothing to choose yet, etc. */
  hint?: string;
  error?: string | null;
};

const GAP = 4;
const LIST_MAX_HEIGHT = 320;
// Opens upward only when there's less room than this below the field.
const MIN_ROOM_BELOW = 200;

/** Dropdown field: looks like the app's text/date fields and opens its
 * options right under the field (or above it, near the bottom of the
 * screen), the same width as the field, with a check beside the current one. */
export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  placeholder = "Select",
  icon,
  searchable,
  allowCustom,
  searchKeyboard = "default",
  disabled,
  loading,
  hint,
  error,
}: Props<T>) {
  const { colors, spacing, radius, typography } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const fieldRef = useRef<ViewInstance>(null);
  const overlayRef = useRef<ViewInstance>(null);
  const [anchor, setAnchor] = useState<MenuAnchor | null>(null);
  // Where the overlay starts in the window — not 0 on the web, where the app
  // sits in a centred column (see AppModal.web.tsx).
  const [origin, setOrigin] = useState<{ x: number; y: number } | null>(null);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const open = anchor !== null;
  const setOpen = (next: boolean) => {
    if (next) measureAnchor(fieldRef, setAnchor);
    else {
      setAnchor(null);
      setOrigin(null);
    }
  };

  useEffect(() => {
    if (!open || !searchable) return;
    const show = Keyboard.addListener("keyboardDidShow", (e) =>
      setKeyboardHeight(e.endCoordinates.height),
    );
    const hide = Keyboard.addListener("keyboardDidHide", () =>
      setKeyboardHeight(0),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, [open, searchable]);
  const [query, setQuery] = useState("");
  // A saved value that isn't in the list (e.g. a typed-in town) still shows.
  const selected =
    options.find((o) => o.value === value) ??
    (value ? { value, label: value } : null);
  const needle = query.trim().toLowerCase();
  const visible = needle
    ? options.filter((o) => o.label.toLowerCase().includes(needle))
    : options;
  const canUseTyped =
    allowCustom &&
    !!query.trim() &&
    !options.some((o) => o.label.toLowerCase() === needle);

  const choose = (next: T) => {
    onChange(next);
    setOpen(false);
    setQuery("");
  };

  return (
    <View style={{ marginBottom: spacing.md }}>
      <Text
        style={[
          typography.label,
          { color: colors.textSecondary, marginBottom: spacing.xs },
        ]}
      >
        {label}
      </Text>
      <Pressable
        ref={fieldRef}
        onPress={() => setOpen(true)}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityState={{ disabled: !!disabled }}
        accessibilityLabel={`${label}: ${selected?.label ?? t("select.notSelected")}`}
        style={[
          styles.field,
          {
            borderColor: error ? colors.danger : colors.border,
            borderRadius: radius.lg,
            backgroundColor: disabled ? colors.surfaceAlt : colors.surface,
            paddingHorizontal: spacing.md,
            opacity: disabled ? 0.6 : 1,
          },
        ]}
      >
        {selected?.icon || icon ? (
          <Ionicons
            name={selected?.icon ?? icon!}
            size={20}
            color={colors.brand}
          />
        ) : null}
        <Text
          style={[
            typography.body,
            {
              flex: 1,
              color: selected ? colors.textPrimary : colors.textSecondary,
            },
          ]}
          numberOfLines={1}
        >
          {selected?.label ?? placeholder}
        </Text>
        <Ionicons name="chevron-down" size={18} color={colors.textSecondary} />
      </Pressable>
      {error ? (
        <Text
          style={[typography.caption, { color: colors.danger, marginTop: 4 }]}
        >
          {error}
        </Text>
      ) : hint ? (
        <Text
          style={[
            typography.caption,
            { color: colors.textSecondary, marginTop: 4 },
          ]}
        >
          {hint}
        </Text>
      ) : null}

      <AppModal
        visible={open}
        transparent
        animationType="none"
        onRequestClose={() => setOpen(false)}
      >
        <Pressable
          ref={overlayRef}
          style={StyleSheet.absoluteFill}
          onLayout={() =>
            overlayRef.current?.measureInWindow((x, y) => setOrigin({ x, y }))
          }
          onPress={() => setOpen(false)}
          accessibilityLabel={t("common.close")}
        >
          {anchor && origin
            ? (() => {
                const fieldTop = anchor.y - origin.y;
                const fieldBottom = fieldTop + anchor.height;
                const screenBottom =
                  windowHeight -
                  origin.y -
                  Math.max(insets.bottom, keyboardHeight);
                const roomBelow = screenBottom - fieldBottom - GAP - spacing.sm;
                const roomAbove = fieldTop - GAP - insets.top - spacing.sm;
                const below =
                  roomBelow >= MIN_ROOM_BELOW || roomBelow >= roomAbove;
                return (
                  <Pressable
                    style={[
                      styles.list,
                      {
                        left: anchor.x - origin.x,
                        width: anchor.width,
                        maxHeight: Math.min(
                          LIST_MAX_HEIGHT,
                          below ? roomBelow : roomAbove,
                        ),
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                        borderRadius: radius.md,
                      },
                      below
                        ? { top: fieldBottom + GAP }
                        : { bottom: windowHeight - origin.y - fieldTop + GAP },
                    ]}
                  >
                    {searchable ? (
                      <View
                        style={[
                          styles.search,
                          {
                            borderColor: colors.border,
                            backgroundColor: colors.background,
                            margin: spacing.sm,
                          },
                        ]}
                      >
                        <Ionicons
                          name="search"
                          size={18}
                          color={colors.textSecondary}
                        />
                        <TextInput
                          value={query}
                          onChangeText={setQuery}
                          placeholder={
                            allowCustom ? t("select.searchOrType") : t("select.search")
                          }
                          placeholderTextColor={colors.textSecondary}
                          keyboardType={searchKeyboard}
                          autoCorrect={false}
                          style={[
                            typography.body,
                            {
                              flex: 1,
                              color: colors.textPrimary,
                              paddingVertical: 10,
                            },
                          ]}
                        />
                      </View>
                    ) : null}
                    <ScrollView
                      keyboardShouldPersistTaps="handled"
                      style={{ flexGrow: 0 }}
                    >
                      {loading ? (
                        <ActivityIndicator
                          color={colors.brand}
                          style={{ margin: spacing.lg }}
                        />
                      ) : null}
                      {canUseTyped ? (
                        <Pressable
                          onPress={() => choose(query.trim() as T)}
                          style={({ pressed }) => [
                            styles.option,
                            {
                              paddingHorizontal: spacing.md,
                              backgroundColor: pressed
                                ? colors.surfaceAlt
                                : "transparent",
                            },
                          ]}
                        >
                          <Ionicons
                            name="add-circle-outline"
                            size={20}
                            color={colors.brand}
                          />
                          <Text
                            style={[
                              typography.body,
                              { flex: 1, color: colors.brand },
                            ]}
                          >
                            Use “{query.trim()}”
                          </Text>
                        </Pressable>
                      ) : null}
                      {!loading && visible.length === 0 && !canUseTyped ? (
                        <Text
                          style={[
                            typography.body,
                            {
                              color: colors.textSecondary,
                              textAlign: "center",
                              padding: spacing.lg,
                            },
                          ]}
                        >
                          {t("select.noMatches")}
                        </Text>
                      ) : null}
                      {visible.map((option) => {
                        const isSelected = option.value === value;
                        return (
                          <Pressable
                            key={option.value}
                            onPress={() => choose(option.value)}
                            accessibilityRole="button"
                            accessibilityState={{ selected: isSelected }}
                            style={({ pressed }) => [
                              styles.option,
                              {
                                paddingHorizontal: spacing.md,
                                backgroundColor:
                                  pressed || isSelected
                                    ? colors.surfaceAlt
                                    : "transparent",
                              },
                            ]}
                          >
                            {option.icon ? (
                              <Ionicons
                                name={option.icon}
                                size={20}
                                color={colors.textSecondary}
                              />
                            ) : null}
                            <Text
                              style={[
                                typography.body,
                                {
                                  flex: 1,
                                  color: colors.textPrimary,
                                  fontWeight: isSelected ? "600" : "400",
                                },
                              ]}
                            >
                              {option.label}
                            </Text>
                            {isSelected ? (
                              <Ionicons
                                name="checkmark"
                                size={20}
                                color={colors.brand}
                              />
                            ) : null}
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                  </Pressable>
                );
              })()
            : null}
        </Pressable>
      </AppModal>
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    height: 48,
    borderWidth: StyleSheet.hairlineWidth * 2,
  },
  list: {
    position: "absolute",
    overflow: "hidden",
    paddingVertical: 4,
    borderWidth: StyleSheet.hairlineWidth * 2,
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 46,
  },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
