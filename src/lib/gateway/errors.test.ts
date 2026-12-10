import { describe, expect, it } from "vitest";
import { z } from "zod";
import { GatewayError } from "./types";
import { errorResponse, normalizePublicError } from "./errors";

function shape(body: unknown) {
  const error = (body as { error: Record<string, unknown> }).error;
  return {
    keys: Object.keys(error).sort(),
    type: error.type,
    code: error.code,
    param: error.param ?? null,
    request_id: error.request_id,
  };
}

describe("public error schema", () => {
  it("normalizes every failure to the same OpenAI shape", () => {
    const samples: unknown[] = [
      new GatewayError("boom", 502, "server_error", true),
      new GatewayError("nope", 401, "auth", false),
      new GatewayError("bad", 400, "invalid_request", false),
      new GatewayError("429", 429, "rate_limit", false),
      new SyntaxError("Unexpected token"),
      new Error("kaboom"),
      "a string thrown somewhere",
    ];

    for (const sample of samples) {
      const normalized = normalizePublicError(sample, "req_123");
      const keys = Object.keys(normalized.body.error).sort();
      expect(keys).toEqual([
        "code",
        "message",
        "param",
        "request_id",
        "type",
      ]);
      expect(normalized.body.error.request_id).toBe("req_123");
      expect(typeof normalized.body.error.message).toBe("string");
    }
  });

  it("maps categories to stable statuses and codes", () => {
    expect(
      shape(
        normalizePublicError(
          new GatewayError("x", 500, "auth", false),
        ).body,
      ),
    ).toMatchObject({ type: "authentication_error", code: "invalid_api_key" });

    expect(
      normalizePublicError(new GatewayError("x", 400, "not_found", false)).status,
    ).toBe(404);

    expect(
      normalizePublicError(new GatewayError("x", 502, "timeout", true)).status,
    ).toBe(504);

    expect(
      normalizePublicError(new GatewayError("x", 500, "quota", false)).status,
    ).toBe(429);

    expect(
      normalizePublicError(new GatewayError("x", 500, "unknown", false)).status,
    ).toBe(500);
  });

  it("turns Zod failures into readable invalid_request errors", () => {
    const schema = z.object({
      model: z.string().min(1),
      temperature: z.number().max(2),
    });
    const parsed = schema.safeParse({ model: "", temperature: 9 });
    expect(parsed.success).toBe(false);
    if (parsed.success) return;

    const normalized = normalizePublicError(parsed.error);
    expect(normalized.status).toBe(400);
    expect(normalized.body.error.type).toBe("invalid_request_error");
    expect(normalized.body.error.code).toBe("invalid_request");
    expect(normalized.body.error.param).toBe("model");
    // No zod issue arrays / invalid_union internals.
    expect(normalized.body.error.message).not.toMatch(
      /invalid_union|ZodError|\[\s*\{/,
    );
    expect(JSON.stringify(normalized.body)).not.toContain('"issues"');
  });

  it("never leaks stack traces or bearer tokens", () => {
    const err = new GatewayError(
      "upstream failed with Bearer sk-live-SECRET123\n    at /srv/app/route.ts:44:9",
      502,
      "server_error",
      true,
    );
    const normalized = normalizePublicError(err);
    const text = JSON.stringify(normalized.body);
    expect(text).not.toContain("SECRET123");
    expect(text).not.toContain("/srv/app/route.ts");
    expect(normalized.body.error.message).toBe("upstream failed with Bearer [redacted]");
  });

  it("keeps curated auth guidance while still redacting credentials", () => {
    const guidance = normalizePublicError(
      new GatewayError("Unauthorized. Provide a Bearer API key.", 401, "auth", false),
    );
    expect(guidance.body.error.message).toBe(
      "Unauthorized. Provide a Bearer API key.",
    );

    const leaked = normalizePublicError(
      new GatewayError("Unauthorized. Provide a Bearer mabdaa_live_abc123.", 401, "auth", false),
    );
    expect(leaked.body.error.message).not.toContain("mabdaa_live_abc123");
    expect(leaked.body.error.message).toContain("Bearer [redacted]");
  });

  it("does not forward raw upstream envelopes", () => {
    const err = new GatewayError("provider said no", 502, "server_error", true, {
      upstreamStatus: 502,
      upstreamCode: "provider_internal",
      body: { secret_key: "abc", user_email: "someone@example.com" },
    });
    const text = JSON.stringify(normalizePublicError(err).body);
    expect(text).not.toContain("secret_key");
    expect(text).not.toContain("someone@example.com");
  });

  it("preserves Retry-After only for rate-limit categories", () => {
    const limited = errorResponse(
      new GatewayError("slow down", 429, "rate_limit", false, {
        retryAfterSeconds: 17,
      }),
      { requestId: "req_rl" },
    );
    expect(limited.status).toBe(429);
    expect(limited.headers.get("Retry-After")).toBe("17");
    expect(limited.headers.get("X-Request-Id")).toBe("req_rl");

    const failure = errorResponse(
      new GatewayError("boom", 502, "server_error", true, {
        retryAfterSeconds: 30,
      }),
    );
    expect(failure.headers.get("Retry-After")).toBeNull();
  });

  it("marks upstream rate limits distinctly from customer limits", () => {
    const normalized = normalizePublicError(
      new GatewayError("upstream is busy", 429, "rate_limit", true, {
        code: "upstream_rate_limited",
      }),
    );
    expect(normalized.body.error.code).toBe("upstream_rate_limited");
  });

  it("returns JSON content type and never a 499 body to HTTP clients", () => {
    const cancelled = errorResponse(
      new GatewayError("client left", 499, "cancelled", false),
    );
    // 499 is not a valid client response code; normalize to a safe 500.
    expect(cancelled.status).toBe(500);
    expect(cancelled.headers.get("Content-Type")).toContain("application/json");
  });
});
