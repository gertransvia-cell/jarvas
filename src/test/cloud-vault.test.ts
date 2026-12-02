import { describe, expect, it } from "vitest";
import { decodeEncryptedPayload, decryptBytes, derivePasswordKey, encodeEncryptedPayload, encryptBytes, generateAesKey } from "@/lib/cloud/crypto";

describe("encrypted cloud document envelope", () => {
  it("preserves the AES-GCM IV and ciphertext across remote storage encoding", async () => {
    const key = await generateAesKey();
    const original = new TextEncoder().encode("documento protegido");
    const encrypted = await encryptBytes(original, key);
    const envelope = encodeEncryptedPayload(encrypted);
    const decoded = decodeEncryptedPayload(envelope);
    expect(decoded.ivB64).toBe(encrypted.ivB64);
    expect(decoded.ciphertextB64).toBe(encrypted.ciphertextB64);
    expect(Array.from(await decryptBytes(decoded, key))).toEqual(Array.from(original));
  });

  it("supports empty files while preserving the authentication tag", async () => {
    const key = await generateAesKey();
    const encrypted = await encryptBytes(new Uint8Array(), key);
    const decoded = decodeEncryptedPayload(encodeEncryptedPayload(encrypted));
    expect(Array.from(await decryptBytes(decoded, key))).toEqual([]);
  });

  it("rejects weak or unreasonable password derivation parameters", async () => {
    await expect(derivePasswordKey("senha", new Uint8Array(16), 1000)).rejects.toThrow("Parâmetro de derivação do cofre inválido.");
    await expect(derivePasswordKey("senha", new Uint8Array(8), 250000)).rejects.toThrow("Salt do cofre inválido.");
  });

  it("rejects malformed envelopes", () => {
    expect(() => decodeEncryptedPayload(new Uint8Array(12))).toThrow("Envelope cifrado inválido.");
    expect(() => encodeEncryptedPayload({ ivB64: "AA==", ciphertextB64: "AA==" })).toThrow("Payload cifrado inválido.");
  });
});
