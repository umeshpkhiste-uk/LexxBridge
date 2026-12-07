import { t } from "@/shared/i18n/instance";
import { confirmAlert } from "./alert";

/**
 * A yes/no confirmation as a promise. Built on confirmAlert, so a tap outside
 * (Android) or Escape (web) answers "no": with its own Alert.alert the promise
 * never settled then, and the guarded Delete button stayed dead.
 */
export function confirmAsync(title: string, message: string, confirmLabel = "Confirm"): Promise<boolean> {
  return new Promise((resolve) =>
    confirmAlert(title, message, [
      { text: t("common.cancel"), style: "cancel", onPress: () => resolve(false) },
      { text: confirmLabel, style: "destructive", onPress: () => resolve(true) },
    ]),
  );
}
