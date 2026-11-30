import { listEnabledModels, syncModelsFromBackends } from "@/lib/gateway";
import { requireSession } from "@/lib/auth/session";
import { tryAuthenticateDevToken } from "@/lib/auth/dev-token";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const sync = searchParams.get("sync") === "true";

  // Public catalogue for marketing; sync requires session or dev token
  if (sync) {
    const session = await requireSession();
    const dev = await tryAuthenticateDevToken(
      req.headers.get("authorization"),
    );
    if (!session && !dev) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }
    const models = await syncModelsFromBackends();
    return Response.json({ models, synced: true });
  }

  // Always refresh from backends so exhausted / needsKey models drop out of the UI.
  const models = await syncModelsFromBackends();
  return Response.json({ models, synced: true });
}
