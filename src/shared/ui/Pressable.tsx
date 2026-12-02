import { type ComponentRef, forwardRef } from "react";
import { type GestureResponderEvent, Pressable as RNPressable, type PressableProps as RNPressableProps } from "react-native";
import { useGuardedPress } from "@/shared/lib/useGuardedPress";

export type PressableProps = RNPressableProps & {
  /** Let fast repeated taps through — only for controls where that is the
   * intended input (month arrows). Keypads use react-native's Pressable. */
  repeatable?: boolean;
};

/**
 * Drop-in for react-native's Pressable that ignores a double tap: a second
 * tap is dropped until an async onPress settles, or for 400 ms after a sync
 * one (see useGuardedPress). Use this everywhere instead of react-native's.
 */
export const Pressable = forwardRef<ComponentRef<typeof RNPressable>, PressableProps>(function Pressable({ onPress, repeatable, ...rest }, ref) {
  const guarded = useGuardedPress((event: GestureResponderEvent) => onPress?.(event) as void | Promise<void>);
  return <RNPressable ref={ref} {...rest} onPress={onPress && !repeatable ? guarded : onPress} />;
});
