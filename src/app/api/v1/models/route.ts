import { randomUUID } from "crypto";
import {
  errorResponse,
  getAutoCapabilities,
  listEnabledModels,
  listRoutableModels,
  toOpenAIModelObject,
  type CanonicalModel,
} from "@/lib/gateway";
import { resolveGatewayAuth } from "@/lib/auth/request-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function autoModel(routable: CanonicalModel[], fallback: CanonicalModel[]): CanonicalModel {
  const pool = routable.length > 0 ? routable : fallback;
  const first = pool[0];
  return {
    canonicalId: "mabdaa/auto",
    displayName: "Mabdaa Auto",
    description: "Automatic routing across every healthy configured provider",
    provider: "mabdaa",
    upstreamModelId: "mabdaa/auto",
    routingBackend: first?.routingBackend ?? "omniroute",
    capabilities: getAutoCapabilities(pool),
    contextLimit: null,
    tier: "auto",
    enabled: true,
    available: pool.length > 0,
    simulated: false,
  };
}

function toAutoObject(model: CanonicalModel) {
  const object = toOpenAIModelObject(model);
  object.id = "mabdaa/auto";
  object.root = "mabdaa/auto";
  object.mabdaa.display_name = "Mabdaa Auto";
  object.mabdaa.upstream_model_id = "mabdaa/auto";
  object.mabdaa.routing_backend = "auto" as unknown as CanonicalModel["routingBackend"];
  object.mabdaa.tier = "auto";
  return object;
}

export async function GET(req: Request) {
  const requestId = randomUUID();

  try {
    const auth = await resolveGatewayAuth(req);
    const allowed = auth.allowedModels;
    const isAllowed = (id: string) =>
      !allowed ||
      allowed.length === 0 ||
      allowed.includes("*") ||
      allowed.includes(id);

    let [models, routable] = await Promise.all([
      listEnabledModels(),
      listRoutableModels(),
    ]);

    if (allowed && allowed.length > 0 && !allowed.includes("*")) {
      models = models.filter((m) => allowed.includes(m.canonicalId));
      routable = routable.filter((m) => allowed.includes(m.canonicalId));
    }

    const data = models.map(toOpenAIModelObject);

    if (isAllowed("mabdaa/auto") || isAllowed("auto")) {
      data.unshift(toAutoObject(autoModel(routable, models)));
    }

    return Response.json(
      { object: "list", data },
      { headers: { "X-Request-Id": requestId } },
    );
  } catch (err) {
    return errorResponse(err, { requestId });
  }
}
