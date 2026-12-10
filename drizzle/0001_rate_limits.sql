-- Shared fixed-window rate-limit counters.
-- One row per bucket + window start. `INSERT ... ON CONFLICT DO UPDATE count = count + 1`
-- makes the limit atomic across serverless instances.
CREATE TABLE IF NOT EXISTS "rate_limits" (
  "bucket" text NOT NULL,
  "window_start" timestamp with time zone NOT NULL,
  "count" integer DEFAULT 0 NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "rate_limits_bucket_window_start_pk" PRIMARY KEY ("bucket", "window_start")
);

CREATE INDEX IF NOT EXISTS "rate_limits_window_start_idx"
  ON "rate_limits" ("window_start");

-- Optional housekeeping (run periodically, e.g. a cron job):
-- DELETE FROM "rate_limits" WHERE "window_start" < now() - interval '1 day';
