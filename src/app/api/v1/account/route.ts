import { authenticateApiKey } from "@/lib/auth/api-key-auth";
import { requireSession, sessionToGatewayAuth } from "@/lib/auth/session";
import { getUserById } from "@/lib/auth/users";
import { getEnv } from "@/lib/env";
import { getUserQuotaSummary, toOpenAIError, GatewayError } from "@/lib/gateway";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function resolveAuth(req: Request) {
  const authHeader = req.headers.get("authorization");
  if (authHeader?.startsWith("Bearer mabdaa_")) {
    return authenticateApiKey(authHeader);
  }
  const session = await requireSession();
  if (session?.user || session?.clerkId) {
    return sessionToGatewayAuth(session, "api");
  }
  if (authHeader) return authenticateApiKey(authHeader);
  throw new GatewayError("Unauthorized", 401, "auth", false);
}

export async function GET(req: Request) {
  try {
    const auth = await resolveAuth(req);
    const user = await getUserById(auth.userId);
    const quota = await getUserQuotaSummary(auth.userId);
    const unlimited = !getEnv().MABDAA_ENFORCE_USER_QUOTAS;

    return Response.json({
      object: "mabdaa.account",
      id: auth.userId,
      email: user?.email ?? null,
      plan: "free",
      role: user?.role ?? auth.role,
      status: user?.status ?? "active",
      billing: { mode: "free_open_source", metered: false },
      quota: quota
        ? {
            unlimited,
            daily_tokens_used: quota.dailyTokensUsed,
            monthly_tokens_used: quota.monthlyTokensUsed,
            daily_tokens_remaining: unlimited
              ? null
              : Math.max(0, quota.dailyTokenLimit - quota.dailyTokensUsed),
            monthly_tokens_remaining: unlimited
              ? null
              : Math.max(0, quota.monthlyTokenLimit - quota.monthlyTokensUsed),
            daily_requests_remaining: unlimited
              ? null
              : Math.max(0, quota.dailyRequestLimit - quota.dailyRequestsUsed),
            monthly_requests_remaining: unlimited
              ? null
              : Math.max(
                  0,
                  quota.monthlyRequestLimit - quota.monthlyRequestsUsed,
                ),
          }
        : null,
    });
  } catch (err) {
    const { status, body } = toOpenAIError(err);
    return Response.json(body, { status });
  }
}
