import { describe, expect, it } from "vitest";
import {
  extractPrefix,
  generateApiKey,
  hashApiKey,
  hashesEqual,
  maskKey,
} from "./crypto";

describe("api key crypto", () => {
  it("generates mabdaa_ prefixed keys with unique prefix and hash", () => {
    const a = generateApiKey();
    const b = generateApiKey();
    expect(a.plaintext.startsWith("mabdaa_")).toBe(true);
    expect(a.prefix.startsWith("mabdaa_")).toBe(true);
    expect(a.hash).toHaveLength(64);
    expect(a.plaintext).not.toEqual(b.plaintext);
    expect(a.prefix).not.toEqual(b.prefix);
    expect(hashApiKey(a.plaintext)).toEqual(a.hash);
  });

  it("extracts prefix and masks keys", () => {
    const { plaintext, prefix } = generateApiKey();
    expect(extractPrefix(plaintext)).toEqual(prefix);
    expect(extractPrefix("sk-bad")).toBeNull();
    expect(maskKey(prefix)).toContain("••••");
  });

  it("compares hashes in constant-time style", () => {
    const { hash } = generateApiKey();
    expect(hashesEqual(hash, hash)).toBe(true);
    expect(hashesEqual(hash, "0".repeat(64))).toBe(false);
  });
});
