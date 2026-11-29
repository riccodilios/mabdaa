import { createHash, randomBytes, timingSafeEqual } from "crypto";

const KEY_PREFIX = "mabdaa";

/**
 * Generate a cryptographically secure Mabdaa API key.
 * Format: mabdaa_<prefix8>_<secret>
 * Only the hash is stored; plaintext is returned once at creation.
 */
export function generateApiKey(): {
  plaintext: string;
  prefix: string;
  hash: string;
} {
  const id = randomBytes(6).toString("hex"); // 12 hex chars
  const secret = randomBytes(24).toString("base64url");
  const plaintext = `${KEY_PREFIX}_${id}_${secret}`;
  const prefix = `${KEY_PREFIX}_${id}`;
  const hash = hashApiKey(plaintext);
  return { plaintext, prefix, hash };
}

export function hashApiKey(plaintext: string): string {
  return createHash("sha256").update(plaintext, "utf8").digest("hex");
}

export function extractPrefix(plaintext: string): string | null {
  const parts = plaintext.split("_");
  if (parts.length < 3 || parts[0] !== KEY_PREFIX) return null;
  return `${parts[0]}_${parts[1]}`;
}

/** Constant-time comparison of hex hashes. */
export function hashesEqual(a: string, b: string): boolean {
  try {
    const bufA = Buffer.from(a, "hex");
    const bufB = Buffer.from(b, "hex");
    if (bufA.length !== bufB.length) return false;
    return timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}

export function maskKey(prefix: string): string {
  return `${prefix}_••••••••••••••••`;
}
