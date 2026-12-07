import { requestPhotoAccess } from "./photoAccess";

const mockStore = new Map<string, string>();
let mockChoice = "Allow";
jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: async (k: string) => mockStore.get(k) ?? null,
  setItem: async (k: string, v: string) => void mockStore.set(k, v),
}));
jest.mock("react-native", () => ({ Platform: { OS: "android" } }));
jest.mock("expo-image-picker", () => ({ requestMediaLibraryPermissionsAsync: async () => ({ granted: true }) }));
jest.mock("@/shared/i18n/instance", () => ({ t: (k: string) => k }));
const mockAsked = jest.fn();
jest.mock("./alert", () => ({
  confirmAlert: (_t: string, _m: string, buttons: { text: string; onPress?: () => void }[]) => {
    mockAsked();
    buttons.find((b) => b.text === (mockChoice === "Allow" ? "photoAccess.allow" : "photoAccess.deny"))?.onPress?.();
  },
}));

beforeEach(() => {
  mockStore.clear();
  mockAsked.mockClear();
});

it("asks the first time, and not again once allowed", async () => {
  mockChoice = "Allow";
  expect(await requestPhotoAccess()).toEqual({ granted: true });
  expect(await requestPhotoAccess()).toEqual({ granted: true });
  expect(mockAsked).toHaveBeenCalledTimes(1);
});

it("doesn't open the gallery after Don't allow, and asks again next time", async () => {
  mockChoice = "Deny";
  expect(await requestPhotoAccess()).toBeNull();
  expect(await requestPhotoAccess()).toBeNull();
  expect(mockAsked).toHaveBeenCalledTimes(2);
});
