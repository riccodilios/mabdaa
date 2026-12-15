import { eq, and } from "drizzle-orm";
import { tryGetDb } from "@/lib/db";
import { models, type ModelCapabilities } from "@/lib/db/schema";
import type { BackendType, DiscoveredModel } from "./types";
import { getAdapters, getRealAdapters, hasRealInferenceConfigured } from "./adapters";
import { getEnv } from "@/lib/env";
import {
  BASE_CAPABILITIES,
  normalizeCapabilities,
} from "./capabilities";

export type CanonicalModel = {
  canonicalId: string;
  displayName: string;
  description?: string | null;
  provider: string;
  upstreamModelId: string;
  routingBackend: BackendType;
  capabilities: ModelCapabilities;
  contextLimit?: number | null;
  tier: string;
  enabled: boolean;
  available: boolean;
  lastSyncedAt?: string;
  simulated?: boolean;
};

const DEFAULT_CAPS: ModelCapabilities = BASE_CAPABILITIES;

/** In-memory fallback when DB is unavailable (dev without Neon). */
let memoryRegistry: CanonicalModel[] = [];
let lastSyncAt: Date | null = null;

function toCanonicalId(backend: BackendType, upstreamId: string): string {
  const safe = upstreamId.replace(/\s+/g, "-").toLowerCase();
  return `mabdaa/${backend}/${safe}`;
}

function mapDiscovered(
  backend: BackendType,
  m: DiscoveredModel,
  syncedAt: Date,
): CanonicalModel {
  return {
    canonicalId: toCanonicalId(backend, m.upstreamId),
    displayName: backend === "test" ? `[SIMULATED] ${m.displayName}` : m.displayName,
    description: backend === "test" ? "Simulated echo adapter — not real inference" : null,
    provider: m.provider,
    upstreamModelId: m.upstreamId,
    routingBackend: backend,
    capabilities: normalizeCapabilities({ ...DEFAULT_CAPS, ...m.capabilities }),
    contextLimit: m.contextLimit ?? null,
    tier: backend === "test" ? "simulated" : "free",
    enabled: true,
    available: m.available,
    lastSyncedAt: syncedAt.toISOString(),
    simulated: backend === "test",
  };
}

/**
 * Sync models from configured backends.
 * Real backends always win. Test models are only advertised when no real
 * backends are configured, or GATEWAY_ENABLE_TEST_ADAPTER is true for explicit selection.
 */
export async function syncModelsFromBackends(): Promise<CanonicalModel[]> {
  const syncedAt = new Date();
  const realAdapters = getRealAdapters();
  const env = getEnv();
  const adapters =
    realAdapters.length > 0
      ? [
          ...realAdapters,
          ...(env.GATEWAY_ENABLE_TEST_ADAPTER || env.NODE_ENV === "test"
            ? getAdapters({ includeTest: true }).filter((a) => a.type === "test")
            : []),
        ]
      : getAdapters({ includeTest: true });

  const discovered: CanonicalModel[] = [];

  for (const adapter of adapters) {
    try {
      const list = await adapter.listModels();
      for (const m of list) {
        discovered.push(mapDiscovered(adapter.type, m, syncedAt));
      }
    } catch {
      // skip unhealthy adapter discovery
    }
  }

  lastSyncAt = syncedAt;

  const db = tryGetDb();
  if (!db) {
    memoryRegistry = discovered;
    return filterForCatalogue(discovered);
  }

  // Mark previously known models from backends we just synced as unavailable
  // if they disappeared — do not delete historical rows.
  const seen = new Set(discovered.map((m) => m.canonicalId));

  for (const m of discovered) {
    const existing = await db
      .select()
      .from(models)
      .where(eq(models.canonicalId, m.canonicalId))
      .limit(1);

    if (existing[0]) {
      await db
        .update(models)
        .set({
          displayName: m.displayName,
          provider: m.provider,
          upstreamModelId: m.upstreamModelId,
          available: m.available,
          contextLimit: m.contextLimit,
          capabilities: m.capabilities,
          metadata: {
            ...(existing[0].metadata ?? {}),
            lastSyncedAt: syncedAt.toISOString(),
            simulated: m.simulated ?? false,
          },
          updatedAt: new Date(),
        })
        .where(eq(models.id, existing[0].id));
    } else {
      await db.insert(models).values({
        canonicalId: m.canonicalId,
        displayName: m.displayName,
        description: m.description,
        provider: m.provider,
        upstreamModelId: m.upstreamModelId,
        routingBackend: m.routingBackend,
        capabilities: m.capabilities,
        contextLimit: m.contextLimit,
        tier: m.tier,
        enabled: true,
        available: m.available,
        metadata: {
          lastSyncedAt: syncedAt.toISOString(),
          simulated: m.simulated ?? false,
        },
      });
    }
  }

  // Soft-disable models from backends that were queried but no longer list them
  const backendTypes = new Set(adapters.map((a) => a.type));
  const existingRows = await db.select().from(models);
  for (const row of existingRows) {
    if (
      backendTypes.has(row.routingBackend as BackendType) &&
      !seen.has(row.canonicalId) &&
      row.available
    ) {
      await db
        .update(models)
        .set({
          available: false,
          updatedAt: new Date(),
          metadata: {
            ...(row.metadata ?? {}),
            lastSyncedAt: syncedAt.toISOString(),
            unavailableReason: "missing_from_backend_catalogue",
          },
        })
        .where(eq(models.id, row.id));
    }
  }

  return listEnabledModels();
}

function filterForCatalogue(all: CanonicalModel[]): CanonicalModel[] {
  const configuredBackends = new Set(getRealAdapters().map((a) => a.type));
  const configuredReal = all.filter(
    (m) =>
      m.routingBackend !== "test" &&
      m.enabled &&
      m.available &&
      configuredBackends.has(m.routingBackend),
  );

  if (configuredReal.length > 0) {
    // Every configured real backend stays discoverable. Auto failover needs
    // the full multi-provider pool; suppressing a configured backend here
    // would turn Auto into a single-provider proxy.
    return configuredReal;
  }
  // No real backends — allow simulated catalogue only if test adapter enabled
  return all.filter((m) => m.enabled && m.available);
}

/**
 * Models that may serve requests right now, across every configured real
 * backend. This deliberately ignores presentation preferences so Auto can
 * fail over to another provider.
 */
export async function listRoutableModels(): Promise<CanonicalModel[]> {
  const configuredBackends = new Set(getRealAdapters().map((a) => a.type));
  return (await listEnabledModels({ includeSimulated: true })).filter(
    (m) =>
      !m.simulated &&
      m.routingBackend !== "test" &&
      m.enabled &&
      m.available &&
      configuredBackends.has(m.routingBackend),
  );
}

export function getAutoCapabilities(
  models: CanonicalModel[],
): ModelCapabilities {
  return {
    ...BASE_CAPABILITIES,
    text: models.some((m) => m.capabilities.text),
    streaming: models.some((m) => m.capabilities.streaming),
    vision: models.some((m) => m.capabilities.vision),
    fileInput: models.some((m) => m.capabilities.fileInput),
    toolCalling: models.some((m) => m.capabilities.toolCalling),
    streamingToolCalls: models.some((m) => m.capabilities.streamingToolCalls),
    webSearch: models.some((m) => m.capabilities.webSearch),
    imageGeneration: models.some((m) => m.capabilities.imageGeneration),
    audioInput: models.some((m) => m.capabilities.audioInput),
    audioOutput: models.some((m) => m.capabilities.audioOutput),
    embeddings: models.some((m) => m.capabilities.embeddings),
  };
}

export async function listEnabledModels(opts?: {
  includeSimulated?: boolean;
}): Promise<CanonicalModel[]> {
  const configuredBackends = new Set(getRealAdapters().map((a) => a.type));
  const allowModel = (m: CanonicalModel) =>
    m.routingBackend === "test" ||
    m.simulated ||
    configuredBackends.has(m.routingBackend);

  const db = tryGetDb();
  if (!db) {
    if (memoryRegistry.length === 0) {
      await syncModelsFromBackends();
    }
    const filtered = filterForCatalogue(memoryRegistry.filter(allowModel));
    if (opts?.includeSimulated) {
      return memoryRegistry.filter(
        (m) => m.enabled && m.available && allowModel(m),
      );
    }
    return filtered;
  }

  const rows = await db
    .select()
    .from(models)
    .where(and(eq(models.enabled, true), eq(models.available, true)));

  const mapped = rows.map((r) => ({
    canonicalId: r.canonicalId,
    displayName: r.displayName,
    description: r.description,
    provider: r.provider,
    upstreamModelId: r.upstreamModelId,
    routingBackend: r.routingBackend as BackendType,
    capabilities: normalizeCapabilities(r.capabilities),
    contextLimit: r.contextLimit,
    tier: r.tier,
    enabled: r.enabled,
    available: r.available,
    lastSyncedAt:
      typeof (r.metadata as { lastSyncedAt?: string } | null)?.lastSyncedAt ===
      "string"
        ? (r.metadata as { lastSyncedAt: string }).lastSyncedAt
        : undefined,
    simulated:
      r.routingBackend === "test" ||
      Boolean((r.metadata as { simulated?: boolean } | null)?.simulated),
  }));

  const configured = mapped.filter(allowModel);
  if (opts?.includeSimulated) return configured;
  return filterForCatalogue(configured);
}

export async function resolveModel(
  canonicalOrUpstream: string,
): Promise<CanonicalModel | null> {
  // Always sync lazily if empty so discovery reflects live backends
  if (memoryRegistry.length === 0 && !tryGetDb()) {
    await syncModelsFromBackends();
  }

  const all = await listEnabledModels({ includeSimulated: true });
  const exact = all.find(
    (m) =>
      m.canonicalId === canonicalOrUpstream ||
      m.upstreamModelId === canonicalOrUpstream,
  );
  if (exact) {
    // Block simulated models unless explicitly enabled
    if (exact.simulated || exact.routingBackend === "test") {
      const env = getEnv();
      if (!env.GATEWAY_ENABLE_TEST_ADAPTER && env.NODE_ENV !== "test") {
        return null;
      }
    }
    return exact;
  }

  // mabdaa/auto — prefer the internal free routers first, then any other real
  // configured backend. Test is never a silent production substitute.
  if (canonicalOrUpstream === "mabdaa/auto" || canonicalOrUpstream === "auto") {
    const real = all.filter(
      (m) =>
        m.capabilities.text &&
        m.available &&
        m.enabled &&
        m.routingBackend !== "test" &&
        !m.simulated,
    );
    // Prefer FreeLLMAPI fast lanes first (OmniRoute headless often 503s).
    const free = real.filter((m) => m.routingBackend === "freellmapi");
    const pickFast = (list: CanonicalModel[]) => {
      const score = (m: CanonicalModel) => {
        const id = `${m.canonicalId} ${m.displayName}`.toLowerCase();
        const upstream = m.upstreamModelId.toLowerCase();
        if (id.includes("auto:fast") || id.includes("auto-fast")) return 0;
        if (id.includes("free-router")) return 1;
        if (
          upstream === "auto" ||
          upstream === "kilo-auto" ||
          upstream.startsWith("auto:") ||
          upstream.startsWith("auto/")
        ) {
          return 2;
        }
        if (/\bfast\b|lightning|flash|nano/.test(id)) return 3;
        return 10;
      };
      return [...list].sort((a, b) => score(a) - score(b))[0];
    };
    const freePick = pickFast(free);
    if (freePick) return freePick;

    const omni = real.find((m) => m.routingBackend === "omniroute");
    if (omni) return omni;

    const otherReal = real.find(
      (m) =>
        m.routingBackend !== "omniroute" &&
        m.routingBackend !== "freellmapi" &&
        !/whisper|guard|tts|orpheus/i.test(m.upstreamModelId),
    );
    if (otherReal) return otherReal;

    const anyReal = real[0];
    if (anyReal) return anyReal;

    if (!hasRealInferenceConfigured()) {
      const env = getEnv();
      if (env.GATEWAY_ENABLE_TEST_ADAPTER || env.NODE_ENV === "test") {
        return all.find((m) => m.routingBackend === "test") ?? null;
      }
    }
    return null;
  }

  return null;
}

/**
 * Generic router aliases are NOT portable across backends — "auto" on
 * OmniRoute is not the same as "auto" on FreeLLMAPI.
 */
function isPortableUpstreamId(upstreamId: string): boolean {
  const id = upstreamId.trim().toLowerCase();
  if (!id) return false;
  if (id === "auto" || id.startsWith("auto/") || id.startsWith("auto:")) {
    return false;
  }
  // Require a provider-qualified id (contains "/") so bare aliases do not merge.
  return id.includes("/");
}

/**
 * Find another backend entry that serves the same upstream model ID.
 * Used for eligible failover without silent model substitution.
 * Never merges models solely because display names look similar.
 */
export async function findAlternateBackendMapping(
  model: CanonicalModel,
): Promise<CanonicalModel | null> {
  return (await findAlternateBackendMappings(model))[0] ?? null;
}

/**
 * All other configured real backends that serve the exact same portable
 * upstream model ID. Used for explicit-model failover without substituting a
 * different model.
 */
export async function findAlternateBackendMappings(
  model: CanonicalModel,
): Promise<CanonicalModel[]> {
  if (!isPortableUpstreamId(model.upstreamModelId)) return [];
  const all = await listRoutableModels();
  return all.filter(
    (m) =>
      m.upstreamModelId === model.upstreamModelId &&
      m.routingBackend !== model.routingBackend,
  );
}

export function getLastSyncAt(): Date | null {
  return lastSyncAt;
}

export function toOpenAIModelObject(m: CanonicalModel) {
  const capabilities = normalizeCapabilities(m.capabilities);
  const supportedParameters = [
    "temperature",
    "top_p",
    "max_tokens",
    "stream",
    ...(capabilities.toolCalling ? ["tools", "tool_choice", "parallel_tool_calls"] : []),
    ...(capabilities.vision ? ["vision"] : []),
  ];
  return {
    id: m.canonicalId,
    object: "model" as const,
    created: Math.floor(Date.now() / 1000),
    owned_by: "mabdaa",
    permission: [],
    root: m.canonicalId,
    parent: null,
    // OpenRouter-compatible capability hint used by agent frameworks.
    supported_parameters: supportedParameters,
    mabdaa: {
      display_name: m.displayName,
      provider: m.provider,
      upstream_model_id: m.upstreamModelId,
      routing_backend: m.routingBackend,
      capabilities,
      context_limit: m.contextLimit,
      tier: m.tier,
      simulated: m.simulated ?? false,
      last_synced_at: m.lastSyncedAt,
      supported_parameters: supportedParameters,
    },
  };
}
