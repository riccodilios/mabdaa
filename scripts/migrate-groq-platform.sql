-- Mabdaa: Groq backend enum + platform-wide daily usage
-- Run against Neon (production branch) before deploying Groq gateway.

ALTER TYPE backend_type ADD VALUE IF NOT EXISTS 'groq';

CREATE TABLE IF NOT EXISTS platform_usage (
  day_key text PRIMARY KEY,
  requests_used integer NOT NULL DEFAULT 0,
  tokens_used integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
