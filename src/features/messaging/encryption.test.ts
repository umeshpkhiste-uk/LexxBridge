import { decryptAttachment, encryptAttachment } from "./encryption";

jest.mock("@/shared/lib/supabase", () => ({ supabase: {} }));
jest.mock("expo-secure-store", () => ({ getItemAsync: jest.fn(), setItemAsync: jest.fn() }));
jest.mock("@noble/hashes/scrypt.js", () => ({ scryptAsync: jest.fn() })); // key backup only; ESM jest can't load

describe("chat attachment encryption", () => {
  const file = new Uint8Array(Array.from({ length: 1000 }, (_, i) => i % 251));

  it("uploads only ciphertext and decrypts back to the exact file", () => {
    const { data, key, nonce } = encryptAttachment(file);
    expect(Buffer.from(data).includes(Buffer.from(file.subarray(0, 64)))).toBe(false);
    // Standalone buffers: `.buffer` is exactly the bytes (no tweetnacl padding).
    expect(data.byteOffset).toBe(0);
    expect(data.buffer.byteLength).toBe(data.length);
    const plain = decryptAttachment(data, key, nonce)!;
    expect(plain.byteOffset).toBe(0);
    expect(plain.buffer.byteLength).toBe(file.length);
    expect(Array.from(plain)).toEqual(Array.from(file));
  });

  it("uses a new key for every file", () => {
    expect(encryptAttachment(file).key).not.toBe(encryptAttachment(file).key);
  });

  it("rejects a wrong key or a tampered file", () => {
    const { data, key, nonce } = encryptAttachment(file);
    expect(decryptAttachment(data, encryptAttachment(file).key, nonce)).toBeNull();
    const tampered = data.slice();
    tampered[10] ^= 1;
    expect(decryptAttachment(tampered, key, nonce)).toBeNull();
  });
});
