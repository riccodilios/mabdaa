CREATE TYPE "public"."user_role" AS ENUM('user', 'admin', 'super_admin');
CREATE TYPE "public"."account_status" AS ENUM('active', 'suspended', 'deleted');
CREATE TYPE "public"."plan" AS ENUM('free', 'pro', 'developer', 'enterprise');
CREATE TYPE "public"."message_role" AS ENUM('system', 'user', 'assistant', 'tool');
CREATE TYPE "public"."backend_type" AS ENUM('omniroute', 'freellmapi', 'native', 'test');
CREATE TYPE "public"."health_status" AS ENUM('healthy', 'degraded', 'unhealthy', 'unknown');
CREATE TYPE "public"."request_status" AS ENUM('success', 'error', 'cancelled', 'quota_exceeded', 'rate_limited');

CREATE TABLE IF NOT EXISTS "users" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "clerk_id" text NOT NULL,
  "email" text NOT NULL,
  "display_name" text,
  "image_url" text,
  "role" "user_role" DEFAULT 'user' NOT NULL,
  "status" "account_status" DEFAULT 'active' NOT NULL,
  "plan" "plan" DEFAULT 'free' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "users_clerk_id_idx" ON "users" ("clerk_id");
CREATE UNIQUE INDEX IF NOT EXISTS "users_email_idx" ON "users" ("email");
CREATE INDEX IF NOT EXISTS "users_role_idx" ON "users" ("role");

CREATE TABLE IF NOT EXISTS "projects" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "name" text NOT NULL,
  "description" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "projects_user_id_idx" ON "projects" ("user_id");

CREATE TABLE IF NOT EXISTS "conversations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "project_id" uuid REFERENCES "projects"("id") ON DELETE set null,
  "title" text DEFAULT 'New conversation' NOT NULL,
  "model_id" text,
  "archived" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "conversations_user_id_idx" ON "conversations" ("user_id");
CREATE INDEX IF NOT EXISTS "conversations_project_id_idx" ON "conversations" ("project_id");
CREATE INDEX IF NOT EXISTS "conversations_updated_at_idx" ON "conversations" ("updated_at");

CREATE TABLE IF NOT EXISTS "messages" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "conversation_id" uuid NOT NULL REFERENCES "conversations"("id") ON DELETE cascade,
  "role" "message_role" NOT NULL,
  "content" text NOT NULL,
  "attachments" jsonb DEFAULT '[]'::jsonb,
  "model_id" text,
  "actual_model_id" text,
  "backend" text,
  "input_tokens" integer,
  "output_tokens" integer,
  "total_tokens" integer,
  "metadata" jsonb DEFAULT '{}'::jsonb,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "messages_conversation_id_idx" ON "messages" ("conversation_id");
CREATE INDEX IF NOT EXISTS "messages_created_at_idx" ON "messages" ("created_at");

CREATE TABLE IF NOT EXISTS "models" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "canonical_id" text NOT NULL,
  "display_name" text NOT NULL,
  "description" text,
  "provider" text NOT NULL,
  "upstream_model_id" text NOT NULL,
  "routing_backend" "backend_type" NOT NULL,
  "capabilities" jsonb DEFAULT '{"text":true,"streaming":true,"vision":false,"fileInput":false,"toolCalling":false,"webSearch":false,"imageGeneration":false,"audioInput":false,"audioOutput":false,"embeddings":false}'::jsonb NOT NULL,
  "context_limit" integer,
  "pricing" jsonb,
  "tier" text DEFAULT 'free' NOT NULL,
  "enabled" boolean DEFAULT true NOT NULL,
  "available" boolean DEFAULT true NOT NULL,
  "metadata" jsonb DEFAULT '{}'::jsonb,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "models_canonical_id_idx" ON "models" ("canonical_id");
CREATE INDEX IF NOT EXISTS "models_backend_idx" ON "models" ("routing_backend");
CREATE INDEX IF NOT EXISTS "models_enabled_idx" ON "models" ("enabled");

CREATE TABLE IF NOT EXISTS "routing_backends" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "name" text NOT NULL,
  "type" "backend_type" NOT NULL,
  "base_url" text NOT NULL,
  "priority" integer DEFAULT 100 NOT NULL,
  "enabled" boolean DEFAULT true NOT NULL,
  "health_status" "health_status" DEFAULT 'unknown' NOT NULL,
  "last_health_check_at" timestamp with time zone,
  "cooldown_until" timestamp with time zone,
  "failure_count" integer DEFAULT 0 NOT NULL,
  "config" jsonb DEFAULT '{}'::jsonb,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "routing_backends_type_idx" ON "routing_backends" ("type");
CREATE INDEX IF NOT EXISTS "routing_backends_priority_idx" ON "routing_backends" ("priority");

CREATE TABLE IF NOT EXISTS "api_keys" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "name" text NOT NULL,
  "key_prefix" text NOT NULL,
  "key_hash" text NOT NULL,
  "permissions" jsonb DEFAULT '{"models":["*"],"scopes":["chat","models","usage","account"]}'::jsonb NOT NULL,
  "model_restrictions" jsonb DEFAULT '[]'::jsonb,
  "rate_limit_rpm" integer,
  "daily_token_limit" bigint,
  "monthly_token_limit" bigint,
  "expires_at" timestamp with time zone,
  "last_used_at" timestamp with time zone,
  "revoked_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "api_keys_user_id_idx" ON "api_keys" ("user_id");
CREATE UNIQUE INDEX IF NOT EXISTS "api_keys_key_prefix_idx" ON "api_keys" ("key_prefix");
CREATE INDEX IF NOT EXISTS "api_keys_key_hash_idx" ON "api_keys" ("key_hash");

CREATE TABLE IF NOT EXISTS "quotas" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "api_key_id" uuid REFERENCES "api_keys"("id") ON DELETE cascade,
  "daily_token_limit" bigint DEFAULT 100000 NOT NULL,
  "monthly_token_limit" bigint DEFAULT 1000000 NOT NULL,
  "daily_request_limit" integer DEFAULT 100 NOT NULL,
  "monthly_request_limit" integer DEFAULT 2000 NOT NULL,
  "rate_limit_rpm" integer DEFAULT 20 NOT NULL,
  "spending_limit" numeric(12, 6),
  "period_start" timestamp with time zone DEFAULT now() NOT NULL,
  "daily_tokens_used" bigint DEFAULT 0 NOT NULL,
  "monthly_tokens_used" bigint DEFAULT 0 NOT NULL,
  "daily_requests_used" integer DEFAULT 0 NOT NULL,
  "monthly_requests_used" integer DEFAULT 0 NOT NULL,
  "daily_reset_at" timestamp with time zone DEFAULT now() NOT NULL,
  "monthly_reset_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "quotas_user_id_idx" ON "quotas" ("user_id");
CREATE INDEX IF NOT EXISTS "quotas_api_key_id_idx" ON "quotas" ("api_key_id");

CREATE TABLE IF NOT EXISTS "usage_records" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "request_id" text NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "api_key_id" uuid REFERENCES "api_keys"("id") ON DELETE set null,
  "conversation_id" uuid REFERENCES "conversations"("id") ON DELETE set null,
  "requested_model" text NOT NULL,
  "actual_model" text,
  "provider" text,
  "routing_backend" text,
  "input_tokens" integer DEFAULT 0 NOT NULL,
  "output_tokens" integer DEFAULT 0 NOT NULL,
  "total_tokens" integer DEFAULT 0 NOT NULL,
  "usage_estimated" boolean DEFAULT false NOT NULL,
  "estimated_cost" numeric(12, 8),
  "duration_ms" integer,
  "status" "request_status" NOT NULL,
  "error_category" text,
  "error_message" text,
  "source" text DEFAULT 'chat' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "usage_records_request_id_idx" ON "usage_records" ("request_id");
CREATE INDEX IF NOT EXISTS "usage_records_user_id_idx" ON "usage_records" ("user_id");
CREATE INDEX IF NOT EXISTS "usage_records_created_at_idx" ON "usage_records" ("created_at");
CREATE INDEX IF NOT EXISTS "usage_records_model_idx" ON "usage_records" ("requested_model");
CREATE INDEX IF NOT EXISTS "usage_records_backend_idx" ON "usage_records" ("routing_backend");

CREATE TABLE IF NOT EXISTS "provider_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "backend" text NOT NULL,
  "event_type" text NOT NULL,
  "error" text,
  "latency_ms" integer,
  "metadata" jsonb DEFAULT '{}'::jsonb,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "provider_events_backend_idx" ON "provider_events" ("backend");
CREATE INDEX IF NOT EXISTS "provider_events_created_at_idx" ON "provider_events" ("created_at");

CREATE TABLE IF NOT EXISTS "admin_audit_logs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "actor_id" uuid REFERENCES "users"("id") ON DELETE set null,
  "action" text NOT NULL,
  "target_type" text,
  "target_id" text,
  "metadata" jsonb DEFAULT '{}'::jsonb,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "admin_audit_logs_actor_idx" ON "admin_audit_logs" ("actor_id");
CREATE INDEX IF NOT EXISTS "admin_audit_logs_created_at_idx" ON "admin_audit_logs" ("created_at");

CREATE TABLE IF NOT EXISTS "files" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "conversation_id" uuid REFERENCES "conversations"("id") ON DELETE set null,
  "name" text NOT NULL,
  "mime_type" text NOT NULL,
  "size" integer NOT NULL,
  "storage_path" text NOT NULL,
  "extracted_text" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "files_user_id_idx" ON "files" ("user_id");
CREATE INDEX IF NOT EXISTS "files_conversation_id_idx" ON "files" ("conversation_id");
