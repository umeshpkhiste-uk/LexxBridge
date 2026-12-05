import * as FileSystem from "expo-file-system/legacy";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { t } from "@/shared/i18n/instance";
import { alertMessage } from "./alert";

/** "Payment statement — A. Kumar" → "Payment statement - A. Kumar.pdf" */
export function pdfFileName(title: string): string {
  // Only characters a file name can't hold; Hindi/Marathi titles stay readable.
  const name = title.replace(/[—–]/g, "-").replace(/[\\/:*?"<>|#%]+/g, "").replace(/\s+/g, " ").trim();
  return `${name || "document"}.pdf`;
}

/** Renders html to a PDF and opens the share sheet (native only).
 * expo-print writes outside the folder expo-sharing may read in Expo Go, so
 * sharing its file fails on Android with ERR_SHARING_INVALID_ARGS; the PDF
 * is written into our own cache folder instead, under a readable name. */
export async function sharePdf(html: string, title: string) {
  if (!(await Sharing.isAvailableAsync())) {
    alertMessage(t("msg.sharingUnavailable"), t("msg.sharingUnavailableBody"));
    return;
  }
  const { base64 } = await Print.printToFileAsync({ html, base64: true });
  const uri = `${FileSystem.cacheDirectory}${pdfFileName(title)}`;
  await FileSystem.writeAsStringAsync(uri, base64 ?? "", { encoding: "base64" });
  await Sharing.shareAsync(uri, { mimeType: "application/pdf", dialogTitle: title, UTI: "com.adobe.pdf" });
}
