import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  assertRateLimitAllowed,
  consumeRateLimit,
  rateLimitHeaders,
  resetRateLimitsForTests,
} from "./index";
import { GatewayError, type GatewayAuthContext } from "@/lib/gateway/types";
import { resetEnvCache } from "@/lib/env";

function auth(overrides: Partial<GatewayAuthContext> = {}): GatewayAuthContext {
  return {
    userId: "user_1",
    apiKeyId: "key_1",
    role: "user",
    plan: "free",
    source: "api",
    allowedModels: ["*"],
    ...overrides,
  };
}

function req(ip = "203.0.113.9"): Request {
  return new Request("https://api.example.test/v1/chat/completions", {
    headers: { "x-forwarded-for": ip },
  });
}

const ORIGINAL = { ...process.env };

describe("rate limits", () => {
  beforeEach(() => {
    resetRateLimitsForTests();
    delete process.env.DATABASE_URL;
    process.env.MABDAA_RATE_LIMIT_ENABLED = "true";
    process.env.MABDAA_RATE_LIMIT_WINDOW_MS = "60000";
    process.env.MABDAA_API_KEY_RATE_LIMIT_RPM = "3";
    process.env.DEFAULT_RATE_LIMIT_RPM = "3";
    delete process.env.MABDAA_ACCOUNT_RATE_LIMIT_RPM;
    process.env.MABDAA_IP_RATE_LIMIT_RPM = "0";
    process.env.MABDAA_GLOBAL_RATE_LIMIT_RPM = "0";
    resetEnvCache();
  });

  afterEach(() => {
    process.env = { ...ORIGINAL };
    resetEnvCache();
  });

  it("allows the configured number of requests then returns 429", async () => {
    for (let i = 0; i < 3; i++) {
      const outcome = await consumeRateLimit(auth(), req());
      expect(outcome.allowed).toBe(true);
      expect(outcome.remaining).toBe(2 - i);
      assertRateLimitAllowed(outcome);
    }

    const blocked = await consumeRateLimit(auth(), req());
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.limit).toBe(3);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
    expect(blocked.retryAfterSeconds).toBeLessThanOrEqual(60);

    let error: unknown;
    try {
      assertRateLimitAllowed(blocked);
    } catch (err) {
      error = err;
    }
    expect(error).toBeInstanceOf(GatewayError);
    expect(error).toMatchObject({
      status: 429,
      category: "rate_limit",
      details: { code: "rate_limit_exceeded" },
    });
  });

  it("exposes X-RateLimit-Limit/Remaining/Reset and scope", async () => {
    const outcome = await consumeRateLimit(auth(), req());
    const headers = rateLimitHeaders(outcome);
    expect(headers["X-RateLimit-Limit"]).toBe("3");
    expect(headers["X-RateLimit-Remaining"]).toBe("2");
    expect(Number(headers["X-RateLimit-Reset"])).toBeGreaterThan(
      Math.floor(Date.now() / 1000) - 1,
    );
    expect(headers["X-RateLimit-Scope"]).toBe("api_key");
  });

  it("isolates limits per API key", async () => {
    for (let i = 0; i < 3; i++) await consumeRateLimit(auth(), req());
    const other = await consumeRateLimit(
      auth({ apiKeyId: "key_2", userId: "user_2" }),
      req(),
    );
    expect(other.allowed).toBe(true);
    expect(other.remaining).toBe(2);
  });

  it("honors a per-key override from the API key record", async () => {
    const first = await consumeRateLimit(auth({ rateLimitRpm: 1 }), req());
    expect(first.limit).toBe(1);
    const second = await consumeRateLimit(auth({ rateLimitRpm: 1 }), req());
    expect(second.allowed).toBe(false);
  });

  it("enforces the account scope when configured", async () => {
    process.env.MABDAA_ACCOUNT_RATE_LIMIT_RPM = "2";
    resetEnvCache();

    await consumeRateLimit(auth({ apiKeyId: "key_a" }), req());
    await consumeRateLimit(auth({ apiKeyId: "key_b" }), req());
    const third = await consumeRateLimit(auth({ apiKeyId: "key_c" }), req());

    expect(third.allowed).toBe(false);
    expect(third.scope).toBe("account");
  });

  it("enforces the IP scope for keyless/session traffic", async () => {
    process.env.MABDAA_IP_RATE_LIMIT_RPM = "1";
    resetEnvCache();

    const noKey = auth({ apiKeyId: null });
    const first = await consumeRateLimit(noKey, req("198.51.100.2"));
    expect(first.allowed).toBe(true);
    const second = await consumeRateLimit(noKey, req("198.51.100.2"));
    expect(second.allowed).toBe(false);
    expect(second.scope).toBe("ip");

    // A different address has its own bucket.
    const otherIp = await consumeRateLimit(noKey, req("198.51.100.3"));
    expect(otherIp.allowed).toBe(true);
  });

  it("enforces the global safety valve across keys", async () => {
    process.env.MABDAA_GLOBAL_RATE_LIMIT_RPM = "2";
    resetEnvCache();

    await consumeRateLimit(auth({ apiKeyId: "k1" }), req("10.0.0.1"));
    await consumeRateLimit(auth({ apiKeyId: "k2" }), req("10.0.0.2"));
    const third = await consumeRateLimit(auth({ apiKeyId: "k3" }), req("10.0.0.3"));
    expect(third.allowed).toBe(false);
    expect(third.scope).toBe("global");
  });

  it("is disabled by default (legacy opt-in only)", async () => {
    delete process.env.MABDAA_RATE_LIMIT_ENABLED;
    delete process.env.MABDAA_API_KEY_RATE_LIMIT_RPM;
    delete process.env.DEFAULT_RATE_LIMIT_RPM;
    resetEnvCache();

    for (let i = 0; i < 10; i++) {
      const outcome = await consumeRateLimit(auth(), req());
      expect(outcome.allowed).toBe(true);
      expect(outcome.scope).toBeNull();
      expect(rateLimitHeaders(outcome)).toEqual({});
    }
  });

  it("is a no-op when rate limiting is disabled", async () => {
    process.env.MABDAA_RATE_LIMIT_ENABLED = "false";
    resetEnvCache();

    for (let i = 0; i < 10; i++) {
      const outcome = await consumeRateLimit(auth(), req());
      expect(outcome.allowed).toBe(true);
      expect(outcome.scope).toBeNull();
      expect(rateLimitHeaders(outcome)).toEqual({});
    }
  });

  it("keeps Retry-After within the configured window", async () => {
    for (let i = 0; i < 4; i++) await consumeRateLimit(auth(), req());
    const blocked = await consumeRateLimit(auth(), req());
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
    expect(blocked.retryAfterSeconds).toBeLessThanOrEqual(60);
  });

  it("never denies a request when no scope is configured", async () => {
    process.env.MABDAA_API_KEY_RATE_LIMIT_RPM = "0";
    process.env.DEFAULT_RATE_LIMIT_RPM = "0";
    resetEnvCache();

    const outcome = await consumeRateLimit(auth(), req());
    expect(outcome.allowed).toBe(true);
    expect(outcome.scope).toBeNull();
  });
});
