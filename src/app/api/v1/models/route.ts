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

    return Response.json({
      object: "list",
      data: models.map(toOpenAIModelObject),
    });
  } catch (err) {
    const { status, body } = toOpenAIError(err);
    return Response.json(body, { status });
  }
}
