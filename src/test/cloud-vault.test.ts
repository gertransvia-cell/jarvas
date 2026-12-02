import { describe, expect, it } from "vitest";
import { decodeEncryptedPayload, decryptBytes, encodeEncryptedPayload, encryptBytes, generateAesKey } from "@/lib/cloud/crypto";

describe("encrypted cloud document envelope", () => {
  it("preserves the AES-GCM IV and ciphertext across remote storage encoding", async () => {
    const key = await generateAesKey();
    const original = new TextEncoder().encode("documento protegido");
    const encrypted = await encryptBytes(original, key);
    const envelope = encodeEncryptedPayload(encrypted);
    const decoded = decodeEncryptedPayload(envelope);
    expect(decoded).toEqual(encrypted);
    expect(await decryptBytes(decoded, key)).toEqual(original);
  });

  it("supports empty files while preserving the authentication tag", async () => {
    const key = await generateAesKey();
    const encrypted = await encryptBytes(new Uint8Array(), key);
    const decoded = decodeEncryptedPayload(encodeEncryptedPayload(encrypted));
    expect(await decryptBytes(decoded, key)).toEqual(new Uint8Array());
  });

  it("rejects malformed envelopes", () => {
    expect(() => decodeEncryptedPayload(new Uint8Array(12))).toThrow("Envelope cifrado inválido.");
    expect(() => encodeEncryptedPayload({ ivB64: "AA==", ciphertextB64: "AA==" })).toThrow("Payload cifrado inválido.");
  });
});
