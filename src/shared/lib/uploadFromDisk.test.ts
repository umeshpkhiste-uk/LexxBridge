import { uploadFileFromDisk } from "./uploadFromDisk";

const mockUpload = jest.fn();
jest.mock("react-native", () => ({ Platform: { OS: "web" } }));
jest.mock("expo-file-system/legacy", () => ({})); // no uploadAsync, like on the web
jest.mock("./supabase", () => ({ supabase: { storage: { from: () => ({ upload: mockUpload }) } } }));

beforeEach(() => {
  global.fetch = jest.fn(async () => ({ blob: async () => "BLOB" })) as unknown as typeof fetch;
  mockUpload.mockReset();
});

it("uploads the picked file on the web", async () => {
  mockUpload.mockResolvedValue({ error: null });
  await uploadFileFromDisk("post-videos", "me/1.mp4", "blob:x", "video/mp4", "too big");
  expect(mockUpload).toHaveBeenCalledWith("me/1.mp4", "BLOB", { contentType: "video/mp4" });
});

it("says the file is too large when Storage refuses its size", async () => {
  mockUpload.mockResolvedValue({ error: { message: "The object exceeded the maximum allowed size" } });
  await expect(uploadFileFromDisk("post-videos", "me/1.mp4", "blob:x", "video/mp4", "too big")).rejects.toThrow("too big");
});
