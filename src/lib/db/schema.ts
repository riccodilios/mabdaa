import {
  pgTable,
  text,
  timestamp,
  uuid,
  boolean,
  integer,
  bigint,
  jsonb,
  pgEnum,
  index,
  uniqueIndex,
  numeric,
  primaryKey,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

export const userRoleEnum = pgEnum("user_role", [
  "user",
  "admin",
  "super_admin",
]);

export const accountStatusEnum = pgEnum("account_status", [
  "active",
  "suspended",
  "deleted",
]);

export const planEnum = pgEnum("plan", [
  "free",
  "pro",
  "developer",
  "enterprise",
]);

export const messageRoleEnum = pgEnum("message_role", [
  "system",
  "user",
  "assistant",
  "tool",
]);

export const backendTypeEnum = pgEnum("backend_type", [
  "groq",
  "omniroute",
  "freellmapi",
  "native",
  "test",
]);

export const healthStatusEnum = pgEnum("health_status", [
  "healthy",
  "degraded",
  "unhealthy",
  "unknown",
]);

export const requestStatusEnum = pgEnum("request_status", [
  "success",
  "error",
  "cancelled",
  "quota_exceeded",
  "rate_limited",
]);

export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    clerkId: text("clerk_id").notNull(),
    email: text("email").notNull(),
    displayName: text("display_name"),
    imageUrl: text("image_url"),
    role: userRoleEnum("role").notNull().default("user"),
    status: accountStatusEnum("status").notNull().default("active"),
    plan: planEnum("plan").notNull().default("free"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("users_clerk_id_idx").on(t.clerkId),
    uniqueIndex("users_email_idx").on(t.email),
    index("users_role_idx").on(t.role),
  ],
);

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("projects_user_id_idx").on(t.userId)],
);

export const conversations = pgTable(
  "conversations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => projects.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull().default("New conversation"),
    modelId: text("model_id"),
    archived: boolean("archived").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("conversations_user_id_idx").on(t.userId),
    index("conversations_project_id_idx").on(t.projectId),
    index("conversations_updated_at_idx").on(t.updatedAt),
  ],
);

export const messages = pgTable(
  "messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    role: messageRoleEnum("role").notNull(),
    content: text("content").notNull(),
    attachments: jsonb("attachments").$type<AttachmentMeta[]>().default([]),
    modelId: text("model_id"),
    actualModelId: text("actual_model_id"),
    backend: text("backend"),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    totalTokens: integer("total_tokens"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().default({}),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("messages_conversation_id_idx").on(t.conversationId),
    index("messages_created_at_idx").on(t.createdAt),
  ],
);

export type AttachmentMeta = {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  url?: string;
};

export const models = pgTable(
  "models",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    canonicalId: text("canonical_id").notNull(),
    displayName: text("display_name").notNull(),
    description: text("description"),
    provider: text("provider").notNull(),
    upstreamModelId: text("upstream_model_id").notNull(),
    routingBackend: backendTypeEnum("routing_backend").notNull(),
    capabilities: jsonb("capabilities")
      .$type<ModelCapabilities>()
      .notNull()
      .default({
        text: true,
        streaming: true,
        vision: false,
        fileInput: false,
        toolCalling: false,
        streamingToolCalls: false,
        webSearch: false,
        imageGeneration: false,
        audioInput: false,
        audioOutput: false,
        embeddings: false,
      }),
    contextLimit: integer("context_limit"),
    pricing: jsonb("pricing").$type<ModelPricing>(),
    tier: text("tier").notNull().default("free"),
    enabled: boolean("enabled").notNull().default(true),
    available: boolean("available").notNull().default(true),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().default({}),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("models_canonical_id_idx").on(t.canonicalId),
    index("models_backend_idx").on(t.routingBackend),
    index("models_enabled_idx").on(t.enabled),
  ],
);

export type ModelCapabilities = {
  text: boolean;
  streaming: boolean;
  vision: boolean;
  fileInput: boolean;
  toolCalling: boolean;
  /** Whether the model can emit OpenAI-style tool-call deltas while streaming. */
  streamingToolCalls: boolean;
  webSearch: boolean;
  imageGeneration: boolean;
  audioInput: boolean;
  audioOutput: boolean;
  embeddings: boolean;
};

export type ModelPricing = {
  inputPerMillion?: number;
  outputPerMillion?: number;
  currency?: string;
  estimated?: boolean;
};

export const routingBackends = pgTable(
  "routing_backends",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    type: backendTypeEnum("type").notNull(),
    baseUrl: text("base_url").notNull(),
    priority: integer("priority").notNull().default(100),
    enabled: boolean("enabled").notNull().default(true),
    healthStatus: healthStatusEnum("health_status")
      .notNull()
      .default("unknown"),
    lastHealthCheckAt: timestamp("last_health_check_at", {
      withTimezone: true,
    }),
    cooldownUntil: timestamp("cooldown_until", { withTimezone: true }),
    failureCount: integer("failure_count").notNull().default(0),
    config: jsonb("config").$type<Record<string, unknown>>().default({}),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("routing_backends_type_idx").on(t.type),
    index("routing_backends_priority_idx").on(t.priority),
  ],
);

export const apiKeys = pgTable(
  "api_keys",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    keyPrefix: text("key_prefix").notNull(),
    keyHash: text("key_hash").notNull(),
    permissions: jsonb("permissions")
      .$type<ApiKeyPermissions>()
      .notNull()
      .default({ models: ["*"], scopes: ["chat", "models", "usage", "account"] }),
    modelRestrictions: jsonb("model_restrictions").$type<string[]>().default([]),
    rateLimitRpm: integer("rate_limit_rpm"),
    dailyTokenLimit: bigint("daily_token_limit", { mode: "number" }),
    monthlyTokenLimit: bigint("monthly_token_limit", { mode: "number" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("api_keys_user_id_idx").on(t.userId),
    uniqueIndex("api_keys_key_prefix_idx").on(t.keyPrefix),
    index("api_keys_key_hash_idx").on(t.keyHash),
  ],
);

export type ApiKeyPermissions = {
  models: string[];
  scopes: string[];
};

export const quotas = pgTable(
  "quotas",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    apiKeyId: uuid("api_key_id").references(() => apiKeys.id, {
      onDelete: "cascade",
    }),
    dailyTokenLimit: bigint("daily_token_limit", { mode: "number" })
      .notNull()
      .default(100_000),
    monthlyTokenLimit: bigint("monthly_token_limit", { mode: "number" })
      .notNull()
      .default(1_000_000),
    dailyRequestLimit: integer("daily_request_limit").notNull().default(100),
    monthlyRequestLimit: integer("monthly_request_limit")
      .notNull()
      .default(2_000),
    rateLimitRpm: integer("rate_limit_rpm").notNull().default(20),
    spendingLimit: numeric("spending_limit", { precision: 12, scale: 6 }),
    periodStart: timestamp("period_start", { withTimezone: true })
      .notNull()
      .defaultNow(),
    dailyTokensUsed: bigint("daily_tokens_used", { mode: "number" })
      .notNull()
      .default(0),
    monthlyTokensUsed: bigint("monthly_tokens_used", { mode: "number" })
      .notNull()
      .default(0),
    dailyRequestsUsed: integer("daily_requests_used").notNull().default(0),
    monthlyRequestsUsed: integer("monthly_requests_used").notNull().default(0),
    dailyResetAt: timestamp("daily_reset_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    monthlyResetAt: timestamp("monthly_reset_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("quotas_user_id_idx").on(t.userId),
    index("quotas_api_key_id_idx").on(t.apiKeyId),
  ],
);

export const usageRecords = pgTable(
  "usage_records",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    requestId: text("request_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    apiKeyId: uuid("api_key_id").references(() => apiKeys.id, {
      onDelete: "set null",
    }),
    conversationId: uuid("conversation_id").references(() => conversations.id, {
      onDelete: "set null",
    }),
    requestedModel: text("requested_model").notNull(),
    actualModel: text("actual_model"),
    provider: text("provider"),
    routingBackend: text("routing_backend"),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    totalTokens: integer("total_tokens").notNull().default(0),
    usageEstimated: boolean("usage_estimated").notNull().default(false),
    estimatedCost: numeric("estimated_cost", { precision: 12, scale: 8 }),
    durationMs: integer("duration_ms"),
    status: requestStatusEnum("status").notNull(),
    errorCategory: text("error_category"),
    errorMessage: text("error_message"),
    source: text("source").notNull().default("chat"), // chat | api
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("usage_records_request_id_idx").on(t.requestId),
    index("usage_records_user_id_idx").on(t.userId),
    index("usage_records_created_at_idx").on(t.createdAt),
    index("usage_records_model_idx").on(t.requestedModel),
    index("usage_records_backend_idx").on(t.routingBackend),
  ],
);

export const providerEvents = pgTable(
  "provider_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    backend: text("backend").notNull(),
    eventType: text("event_type").notNull(),
    error: text("error"),
    latencyMs: integer("latency_ms"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().default({}),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("provider_events_backend_idx").on(t.backend),
    index("provider_events_created_at_idx").on(t.createdAt),
  ],
);

export const adminAuditLogs = pgTable(
  "admin_audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    actorId: uuid("actor_id").references(() => users.id, {
      onDelete: "set null",
    }),
    action: text("action").notNull(),
    targetType: text("target_type"),
    targetId: text("target_id"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().default({}),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("admin_audit_logs_actor_idx").on(t.actorId),
    index("admin_audit_logs_created_at_idx").on(t.createdAt),
  ],
);

export const files = pgTable(
  "files",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    conversationId: uuid("conversation_id").references(() => conversations.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    mimeType: text("mime_type").notNull(),
    size: integer("size").notNull(),
    storagePath: text("storage_path").notNull(),
    extractedText: text("extracted_text"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("files_user_id_idx").on(t.userId),
    index("files_conversation_id_idx").on(t.conversationId),
  ],
);

// Relations
export const usersRelations = relations(users, ({ many }) => ({
  conversations: many(conversations),
  projects: many(projects),
  apiKeys: many(apiKeys),
  quotas: many(quotas),
  usageRecords: many(usageRecords),
  files: many(files),
}));

export const conversationsRelations = relations(
  conversations,
  ({ one, many }) => ({
    user: one(users, {
      fields: [conversations.userId],
      references: [users.id],
    }),
    project: one(projects, {
      fields: [conversations.projectId],
      references: [projects.id],
    }),
    messages: many(messages),
  }),
);

export const messagesRelations = relations(messages, ({ one }) => ({
  conversation: one(conversations, {
    fields: [messages.conversationId],
    references: [conversations.id],
  }),
}));

/** Platform-wide daily counters for fail-closed global budgets. */
export const platformUsage = pgTable(
  "platform_usage",
  {
    dayKey: text("day_key").primaryKey(),
    requestsUsed: integer("requests_used").notNull().default(0),
    tokensUsed: integer("tokens_used").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
);

/**
 * Shared fixed-window rate-limit counters. A row per bucket + window start is
 * incremented atomically, so multiple serverless instances enforce one limit.
 */
export const rateLimits = pgTable(
  "rate_limits",
  {
    bucket: text("bucket").notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    count: integer("count").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.bucket, t.windowStart] }),
    index("rate_limits_window_start_idx").on(t.windowStart),
  ],
);

export const projectsRelations = relations(projects, ({ one, many }) => ({
  user: one(users, {
    fields: [projects.userId],
    references: [users.id],
  }),
  conversations: many(conversations),
}));

export const apiKeysRelations = relations(apiKeys, ({ one }) => ({
  user: one(users, {
    fields: [apiKeys.userId],
    references: [users.id],
  }),
}));
