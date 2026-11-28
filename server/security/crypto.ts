import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

/**
 * Integration tokens are encrypted with AES-256-GCM before storage.
 * Key: INTEGRATION_ENCRYPTION_KEY (64 hex chars) when supplied; otherwise a key
 * derived with HKDF from the platform signing secret. Rotating the source
 * secret invalidates stored tokens (users must reconnect), which fails closed.
 */
let cachedKey: Buffer | null = null;

function getKey(): Buffer {
  if (cachedKey) return cachedKey;
  const explicit = process.env.INTEGRATION_ENCRYPTION_KEY;
  if (explicit && /^[0-9a-fA-F]{64}$/.test(explicit)) {
    cachedKey = Buffer.from(explicit, "hex");
    return cachedKey;
  }
  const base = process.env.MANUS_JWT_SECRET || process.env.JWT_SECRET;
  if (!base) throw new Error("Encryption key material is not configured");
  cachedKey = Buffer.from(
    hkdfSync("sha256", base, "neura-ai", "integration-token-encryption-v1", 32)
  );
  return cachedKey;
}

const VERSION = "v1";

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getKey(), iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString("base64"), tag.toString("base64"), enc.toString("base64")].join(":");
}

export function decryptSecret(payload: string): string {
  const [version, iv, tag, data] = payload.split(":");
  if (version !== VERSION || !iv || !tag || !data) throw new Error("Invalid ciphertext");
  const decipher = createDecipheriv("aes-256-gcm", getKey(), Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(data, "base64")),
    decipher.final(),
  ]).toString("utf8");
}

/** Test hook. */
export function __resetKeyCache() {
  cachedKey = null;
}
