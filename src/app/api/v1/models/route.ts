import { listEnabledModels, toOpenAIModelObject, toOpenAIError } from "@/lib/gateway";
import { authenticateApiKey } from "@/lib/auth/api-key-auth";
import { tryAuthenticateDevToken } from "@/lib/auth/dev-token";
import { requireSession, sessionToGatewayAuth } from "@/lib/auth/session";
import { GatewayError } from "@/lib/gateway";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function resolveAuth(req: Request) {
  const authHeader = req.headers.get("authorization");
  const dev = await tryAuthenticateDevToken(authHeader);
  if (dev) return dev;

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
    let models = await listEnabledModels();

    if (
      auth.allowedModels &&
      !auth.allowedModels.includes("*") &&
      auth.allowedModels.length > 0
    ) {
      models = models.filter((m) =>
        auth.allowedModels!.includes(m.canonicalId),
      );
    }

    const data = models.map(toOpenAIModelObject);
    if (!data.some((m) => m.id === "mabdaa/auto" || m.id === "auto")) {
      data.unshift({
        id: "mabdaa/auto",
        object: "model" as const,
        created: Math.floor(Date.now() / 1000),
        owned_by: "mabdaa",
        permission: [],
        root: "mabdaa/auto",
        parent: null,
        mabdaa: {
          display_name: "Mabdaa Auto",
          provider: "mabdaa",
          upstream_model_id: "mabdaa/auto",
          routing_backend: "freellmapi",
          capabilities: { text: true },
          context_limit: null,
          tier: "free",
          simulated: false,
          last_synced_at: undefined,
        },
      } as (typeof data)[number]);
    }

    return Response.json({
      object: "list",
      data,
    });
  } catch (err) {
    const { status, body } = toOpenAIError(err);
    return Response.json(body, { status });
  }
}
