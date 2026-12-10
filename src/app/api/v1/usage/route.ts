import { randomUUID } from "crypto";
import { resolveGatewayAuth } from "@/lib/auth/request-auth";
import { getEnv } from "@/lib/env";
import {
  aggregateUsage,
  errorResponse,
  getUserQuotaSummary,
} from "@/lib/gateway";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const requestId = randomUUID();

  try {
    const auth = await resolveGatewayAuth(req);
    const unlimited = !getEnv().MABDAA_ENFORCE_USER_QUOTAS;
    const [summary, quota] = await Promise.all([
      aggregateUsage(auth.userId),
      getUserQuotaSummary(auth.userId),
    ]);

    return Response.json(
      {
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
      },
      { headers: { "X-Request-Id": requestId } },
    );
  } catch (err) {
    return errorResponse(err, { requestId });
  }
}
