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
  const { uri: printed, base64 } = await Print.printToFileAsync({ html, base64: true });
  // Only its contents are needed; the file itself (client names, amounts) stayed behind.
  FileSystem.deleteAsync(printed, { idempotent: true }).catch(() => {});
  const uri = `${FileSystem.cacheDirectory}${pdfFileName(title)}`;
  await FileSystem.writeAsStringAsync(uri, base64 ?? "", { encoding: "base64" });
  await Sharing.shareAsync(uri, { mimeType: "application/pdf", dialogTitle: title, UTI: "com.adobe.pdf" });
}

export const DATA_EXPORT_FILE = "lexxbridge-data-export.json";

/** Shares the data export as a file: as a share-sheet text message it hit
 * Android's ~1 MB limit, so a long-used account's export failed. */
export async function shareDataExport(json: string) {
  if (!(await Sharing.isAvailableAsync())) {
    alertMessage(t("msg.sharingUnavailable"), t("msg.sharingUnavailableBody"));
    return;
  }
  const uri = `${FileSystem.cacheDirectory}${DATA_EXPORT_FILE}`;
  await FileSystem.writeAsStringAsync(uri, json);
  await Sharing.shareAsync(uri, { mimeType: "application/json", UTI: "public.json" });
}

/** Where the document picker, photo picker and photo resizer leave their
 * copies of picked files (client documents, receipts, ID photos). */
const PICKER_CACHE_DIRS = ["DocumentPicker", "ImagePicker", "ImageManipulator"];

/** Deletes shared PDFs (and the data export) kept in the app's cache, on sign-out. They can't go
 * right after sharing (the receiving app may still be reading the file). Also the
 * pickers' copies of uploaded files, which otherwise stayed for the next account. */
export async function clearSharedPdfs(): Promise<void> {
  const dir = FileSystem.cacheDirectory;
  if (!dir) return;
  const names = await FileSystem.readDirectoryAsync(dir);
  await Promise.all(
    names
      .filter((n) => n.endsWith(".pdf") || n === DATA_EXPORT_FILE || PICKER_CACHE_DIRS.includes(n))
      .map((n) => FileSystem.deleteAsync(`${dir}${n}`, { idempotent: true })),
  );
}
