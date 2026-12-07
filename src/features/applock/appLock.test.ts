import { setAppLock, verifyAppLock } from "./appLock";

const mockStore = new Map<string, string>();
jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async (k: string) => mockStore.get(k) ?? null),
  setItemAsync: jest.fn(async (k: string, v: string) => void mockStore.set(k, v)),
  deleteItemAsync: jest.fn(async (k: string) => void mockStore.delete(k)),
}));
jest.mock("expo-crypto", () => ({
  CryptoDigestAlgorithm: { SHA256: "SHA256" },
  digestStringAsync: jest.fn(async (_a: string, s: string) => `h(${s})`),
  getRandomBytes: jest.fn(() => new Uint8Array(16)),
}));

describe("verifyAppLock", () => {
  it("refuses even the right PIN once the wrong tries are used up", async () => {
    await setAppLock("u", "pin", "482913");
    for (let i = 0; i < 3; i++) expect((await verifyAppLock("u", "000000")).ok).toBe(false);
    // App closed at the "locked" alert, reopened:
    expect(await verifyAppLock("u", "482913")).toEqual({ ok: false, attemptsLeft: 0 });
  });

  it("still unlocks with the right PIN before the limit", async () => {
    await setAppLock("u", "pin", "482913");
    await verifyAppLock("u", "000000");
    expect(await verifyAppLock("u", "482913")).toEqual({ ok: true });
  });
});
