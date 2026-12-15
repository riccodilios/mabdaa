import { randomUUID } from "crypto";
import { resolveGatewayAuth } from "@/lib/auth/request-auth";
import { getUserById } from "@/lib/auth/users";
import { errorResponse, getUserQuotaSummary } from "@/lib/gateway";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const requestId = randomUUID();

  try {
    const auth = await resolveGatewayAuth(req);
    const user = await getUserById(auth.userId);
    const quota = await getUserQuotaSummary(auth.userId);
    // Mabdaa is free and unlimited: no credit, token, request, or RPM caps.
    const unlimited = true;

    return Response.json(
      {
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
      },
      { headers: { "X-Request-Id": requestId } },
    );
  } catch (err) {
    return errorResponse(err, { requestId });
  }
}
