import { authenticateApiKey } from "./api-key-auth";
import { tryAuthenticateDevToken } from "./dev-token";
import { requireSession, sessionToGatewayAuth } from "./session";
import {
  GatewayError,
  type GatewayAuthContext,
} from "@/lib/gateway/types";

/**
 * Resolve an OpenAI-compatible API caller.
 *
 * Order matters:
 *  1. Development bearer token (non-production only)
 *  2. Mabdaa API key (`mabdaa_...`)
 *  3. Clerk browser session (dashboard playground)
 *  4. Any remaining bearer token, so a malformed key gets a precise 401
 *
 * Routes must not duplicate this logic; keeping it here guarantees every
 * endpoint returns the same auth errors and never leaks which step failed.
 */
export async function resolveGatewayAuth(
  req: Request,
  source: "api" | "chat" = "api",
): Promise<GatewayAuthContext> {
  const authHeader = req.headers.get("authorization");

  const dev = await tryAuthenticateDevToken(authHeader);
  if (dev) return source === "chat" ? { ...dev, source: "chat" } : dev;

  // A caller that presents credentials is API traffic. Never let a browsing
  // session silently override an explicitly supplied (possibly invalid) key.
  if (authHeader?.startsWith("Bearer ")) {
    return authenticateApiKey(authHeader);
  }

  const session = await requireSession();
  if (session?.user || session?.clerkId) {
    return sessionToGatewayAuth(session, source);
  }

  throw new GatewayError("Unauthorized. Provide a Bearer API key.", 401, "auth", false);
}
