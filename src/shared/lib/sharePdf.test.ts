import * as FileSystem from "expo-file-system/legacy";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { clearSharedPdfs, pdfFileName, sharePdf } from "./sharePdf";

jest.mock("expo-file-system/legacy", () => ({ cacheDirectory: "file:///cache/", writeAsStringAsync: jest.fn(), deleteAsync: jest.fn(() => Promise.resolve()), readDirectoryAsync: jest.fn() }));
jest.mock("expo-print", () => ({ printToFileAsync: jest.fn() }));
jest.mock("expo-sharing", () => ({ isAvailableAsync: jest.fn(), shareAsync: jest.fn() }));

describe("pdfFileName", () => {
  it("keeps the title readable, without characters a file name can't hold", () => {
    expect(pdfFileName("Case summary — W.P.(C) 1234/2025")).toBe("Case summary - W.P.(C) 12342025.pdf");
    expect(pdfFileName("भुगतान विवरण — राम")).toBe("भुगतान विवरण - राम.pdf");
    expect(pdfFileName(" / ")).toBe("document.pdf");
  });
});

describe("sharePdf", () => {
  it("shares a copy in the app's own cache, not expo-print's file", async () => {
    (Sharing.isAvailableAsync as jest.Mock).mockResolvedValue(true);
    (Print.printToFileAsync as jest.Mock).mockResolvedValue({ uri: "file:///elsewhere/Print/x.pdf", base64: "JVBERi0=" });
    await sharePdf("<p>x</p>", "Statement");
    expect(FileSystem.writeAsStringAsync).toHaveBeenCalledWith("file:///cache/Statement.pdf", "JVBERi0=", { encoding: "base64" });
    expect(Sharing.shareAsync).toHaveBeenCalledWith("file:///cache/Statement.pdf", expect.objectContaining({ mimeType: "application/pdf" }));
    // expo-print's own copy (client names, amounts) isn't left behind.
    expect(FileSystem.deleteAsync).toHaveBeenCalledWith("file:///elsewhere/Print/x.pdf", { idempotent: true });
  });
});

describe("clearSharedPdfs", () => {
  it("also removes the pickers' copies of uploaded files, and nothing else", async () => {
    (FileSystem.readDirectoryAsync as jest.Mock).mockResolvedValue(["Statement.pdf", "DocumentPicker", "ImagePicker", "ImageManipulator", "chat-1.jpg", "other"]);
    (FileSystem.deleteAsync as jest.Mock).mockClear();
    await clearSharedPdfs();
    const deleted = (FileSystem.deleteAsync as jest.Mock).mock.calls.map((c) => c[0]).sort();
    expect(deleted).toEqual(["file:///cache/DocumentPicker", "file:///cache/ImageManipulator", "file:///cache/ImagePicker", "file:///cache/Statement.pdf"]);
  });
});
