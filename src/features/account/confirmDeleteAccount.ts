import { t } from "@/shared/i18n/instance";
import { alertMessage, confirmAlert } from "@/shared/lib/alert";
import { friendlyErrorMessage } from "@/shared/lib/errors";
import { deleteMyAccount } from "./api";

/**
 * Two-step confirmation, then permanent deletion of the signed-in account:
 * profile, clients, cases, hearings, documents, transactions, posts, chats,
 * connections, notifications and every uploaded file. Signing out on success
 * sends the app back to the login screen.
 */
export function confirmDeleteAccount(setBusy: (busy: boolean) => void) {
  confirmAlert(
    t("msg.deleteTitle"),
    t("msg.deleteBody"),
    [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("msg.continue"),
        style: "destructive",
        onPress: () =>
          confirmAlert(t("msg.deleteSureTitle"), t("msg.deleteSureBody"), [
            { text: t("common.cancel"), style: "cancel" },
            {
              text: t("msg.deletePermanently"),
              style: "destructive",
              onPress: async () => {
                setBusy(true);
                try {
                  await deleteMyAccount();
                } catch (err) {
                  setBusy(false);
                  alertMessage(t("msg.deleteFailed"), friendlyErrorMessage(err));
                }
              },
            },
          ]),
      },
    ],
  );
}
