import nacl from "tweetnacl";
import { ensureKeyPair, hasLocalKey } from "./encryption";

// In-memory keychain and a switchable signed-in account.
const mockStore = new Map<string, string>();
let mockUserId = "user-a";

jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async (k: string) => mockStore.get(k) ?? null),
  setItemAsync: jest.fn(async (k: string, v: string) => void mockStore.set(k, v)),
  deleteItemAsync: jest.fn(async (k: string) => void mockStore.delete(k)),
}));
jest.mock("@noble/hashes/scrypt.js", () => ({ scryptAsync: jest.fn() }));
jest.mock("@/shared/lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: mockUserId } } } }),
      getUser: async () => ({ data: { user: { id: mockUserId } }, error: null }),
    },
    from: () => ({ update: () => ({ eq: () => Promise.resolve({ error: null }) }) }),
  },
}));

describe("messaging key per account", () => {
  it("gives the old per-device key to the first account, and a new one to the next", async () => {
    const legacy = nacl.box.keyPair();
    mockStore.set("messaging-secret-key-v1", Buffer.from(legacy.secretKey).toString("base64"));

    mockUserId = "user-a";
    const a = await ensureKeyPair();
    expect(Buffer.from(a.publicKey)).toEqual(Buffer.from(legacy.publicKey));
    expect(mockStore.has("messaging-secret-key-v1")).toBe(false);

    mockUserId = "user-b";
    expect(await hasLocalKey()).toBe(false); // so B is offered their own backup
    const b = await ensureKeyPair();
    expect(Buffer.from(b.publicKey)).not.toEqual(Buffer.from(a.publicKey));

    mockUserId = "user-a";
    expect(Buffer.from((await ensureKeyPair()).publicKey)).toEqual(Buffer.from(legacy.publicKey));
  });
});
