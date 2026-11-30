import { authenticateApiKey } from "@/lib/auth/api-key-auth";
import { requireSession, sessionToGatewayAuth } from "@/lib/auth/session";
import { getEnv } from "@/lib/env";
import {
  aggregateUsage,
  getUserQuotaSummary,
  toOpenAIError,
  GatewayError,
} from "@/lib/gateway";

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
    const unlimited = !getEnv().MABDAA_ENFORCE_USER_QUOTAS;
    const [summary, quota] = await Promise.all([
      aggregateUsage(auth.userId),
      getUserQuotaSummary(auth.userId),
    ]);

    return Response.json({
      object: "mabdaa.usage",
      user_id: auth.userId,
      totals: summary,
      quota: quota
        ? {
            unlimited,
            daily_tokens_used: quota.dailyTokensUsed,
            monthly_tokens_used: quota.monthlyTokensUsed,
            daily_requests_used: quota.dailyRequestsUsed,
            monthly_requests_used: quota.monthlyRequestsUsed,
            ...(unlimited
              ? {}
              : {
                  daily_token_limit: quota.dailyTokenLimit,
                  monthly_token_limit: quota.monthlyTokenLimit,
                  daily_request_limit: quota.dailyRequestLimit,
                  monthly_request_limit: quota.monthlyRequestLimit,
                  daily_reset_at: quota.dailyResetAt,
                  monthly_reset_at: quota.monthlyResetAt,
                }),
          }
        : null,
    });
  } catch (err) {
    const { status, body } = toOpenAIError(err);
    return Response.json(body, { status });
  }
}
