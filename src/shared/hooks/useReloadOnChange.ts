import { useCallback, useEffect, useRef } from "react";
import { useFocusEffect } from "expo-router";
import { subscribeDataChanged } from "@/shared/lib/dataChanged";

/**
 * Re-runs `reload` whenever something is saved while this screen is the one
 * on top — a delete from a menu, a sheet, a tick on a list — so every section
 * on it (the calendar too) shows the change straight away. Saves made on
 * another screen are picked up by the screen's own reload-on-focus when the
 * user comes back, so a hidden screen doesn't reload twice.
 */
export function useReloadOnChange(reload: () => unknown) {
  const reloadRef = useRef(reload);
  useEffect(() => {
    reloadRef.current = reload;
  });

  const focused = useRef(false);
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      return () => {
        focused.current = false;
      };
    }, []),
  );

  useEffect(
    () =>
      subscribeDataChanged(() => {
        if (focused.current) reloadRef.current();
      }),
    [],
  );
}
