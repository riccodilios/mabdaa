import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  NEXT_PUBLIC_MABDAA_API_URL: z.string().url().optional(),

  // Clerk
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: z.string().optional(),
  CLERK_SECRET_KEY: z.string().optional(),
  NEXT_PUBLIC_CLERK_SIGN_IN_URL: z.string().default("/sign-in"),
  NEXT_PUBLIC_CLERK_SIGN_UP_URL: z.string().default("/sign-up"),
  /** @deprecated Clerk prefers FALLBACK_REDIRECT_URL; kept for older dashboards */
  NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL: z.string().default("/app"),
  NEXT_PUBLIC_CLERK_AFTER_SIGN_UP_URL: z.string().default("/app"),
  NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL: z.string().default("/app"),
  NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL: z.string().default("/app"),

  // Database (Neon — neon deploy pulls these into .env.local)
  DATABASE_URL: z.string().optional(),
  /** Direct (unpooled) URL — prefer for migrations / drizzle-kit. */
  DATABASE_URL_UNPOOLED: z.string().optional(),
  NEON_BRANCH: z.string().optional(),
  NEON_BRANCH_ID: z.string().optional(),
  NEON_FUNCTION_HOST_SUFFIX: z.string().optional(),

  // OpenAI-compatible inference routers (server-side only)
  GROQ_API_KEY: z.string().optional(),
  /** Optional override; default https://api.groq.com/openai/v1 */
  GROQ_BASE_URL: z.string().url().optional(),

  // OpenAI-compatible routers
  OMNIROUTE_BASE_URL: z.string().url().optional(),
  OMNIROUTE_API_KEY: z.string().optional(),
  FREELLMAPI_BASE_URL: z.string().url().optional(),
  FREELLMAPI_API_KEY: z.string().optional(),

  // Gateway — Netlify Functions hard-cap ~60s; stay under it
  GATEWAY_DEFAULT_TIMEOUT_MS: z.coerce.number().default(55_000),
  GATEWAY_ENABLE_TEST_ADAPTER: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),

  // File storage
  FILE_STORAGE_DIR: z.string().default("./uploads"),
  FILE_MAX_SIZE_BYTES: z.coerce.number().default(10 * 1024 * 1024),

  // Quotas — Mabdaa is free/open-source; enforcement off by default (stats still recorded)
  MABDAA_ENFORCE_USER_QUOTAS: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  MABDAA_ENFORCE_GLOBAL_QUOTAS: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  DEFAULT_DAILY_TOKEN_LIMIT: z.coerce.number().default(2_000_000_000),
  DEFAULT_MONTHLY_TOKEN_LIMIT: z.coerce.number().default(2_000_000_000),
  DEFAULT_DAILY_REQUEST_LIMIT: z.coerce.number().default(2_000_000),
  DEFAULT_MONTHLY_REQUEST_LIMIT: z.coerce.number().default(2_000_000),
  DEFAULT_RATE_LIMIT_RPM: z.coerce.number().default(120),

  // Platform-wide caps (only when MABDAA_ENFORCE_GLOBAL_QUOTAS=true)
  MABDAA_GLOBAL_DAILY_REQUEST_LIMIT: z.coerce.number().default(2_000_000),
  MABDAA_GLOBAL_DAILY_TOKEN_LIMIT: z.coerce.number().default(2_000_000_000),

  // Admin bootstrap (comma-separated Clerk user IDs)
  MABDAA_SUPER_ADMIN_CLERK_IDS: z.string().optional(),

  /**
   * Development-only Mabdaa API bearer token. Ignored when NODE_ENV=production.
   * Example: MABDAA_DEV_API_KEY=mabdaa_dev_local_only
   */
  MABDAA_DEV_API_KEY: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | null = null;

export function getEnv(): Env {
  if (cached) return cached;
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  cached = parsed.data;
  return cached;
}

/** Clear cached env (tests / hot reload after env mutation). */
export function resetEnvCache() {
  cached = null;
}

export function isClerkConfigured(): boolean {
  const env = getEnv();
  return Boolean(
    env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && env.CLERK_SECRET_KEY,
  );
}

export function isDatabaseConfigured(): boolean {
  return Boolean(getEnv().DATABASE_URL);
}

export function getConfiguredBackends(): {
  groq: boolean;
  omniroute: boolean;
  freellmapi: boolean;
  test: boolean;
} {
  const env = getEnv();
  return {
    groq: Boolean(env.GROQ_API_KEY),
    omniroute: Boolean(env.OMNIROUTE_BASE_URL && env.OMNIROUTE_API_KEY),
    freellmapi: Boolean(env.FREELLMAPI_BASE_URL && env.FREELLMAPI_API_KEY),
    test:
      env.NODE_ENV !== "production" &&
      (env.GATEWAY_ENABLE_TEST_ADAPTER || env.NODE_ENV === "test"),
  };
}

/** Soft validation used at startup / health — does not throw for optional services. */
export function validateStartupConfig(): {
  ok: boolean;
  warnings: string[];
  errors: string[];
} {
  const warnings: string[] = [];
  const errors: string[] = [];

  try {
    getEnv();
  } catch (e) {
    errors.push(e instanceof Error ? e.message : String(e));
    return { ok: false, warnings, errors };
  }

  if (!isClerkConfigured()) {
    warnings.push(
      "Clerk is not configured. Auth routes will show setup instructions.",
    );
  }
  if (!isDatabaseConfigured()) {
    warnings.push(
      "DATABASE_URL is not set. Persistence features require Neon PostgreSQL.",
    );
  }
  const backends = getConfiguredBackends();
  const env = getEnv();
  if (
    !backends.groq &&
    !backends.omniroute &&
    !backends.freellmapi &&
    !backends.test
  ) {
    warnings.push(
      "No inference backends configured. Set OMNIROUTE_*/FREELLMAPI_* and/or GROQ_API_KEY. Test adapter remains non-production only.",
    );
  }

  return { ok: errors.length === 0, warnings, errors };
}
