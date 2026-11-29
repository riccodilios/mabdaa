import { defineConfig } from "@neon/config/v1";

/**
 * Mabdaa Neon policy — Postgres for Drizzle persistence
 * (users, conversations, models, usage, API keys, quotas).
 *
 * Apply with: neon deploy
 * Env pull:   DATABASE_URL, DATABASE_URL_UNPOOLED, NEON_BRANCH, …
 */
export default defineConfig({
  // Postgres is always available; Auth / Data API not enabled for this app.
  auth: false,
  dataApi: false,
  branch: (branch) => {
    if (branch.isDefault) {
      return {};
    }
    if (!branch.exists) {
      // Ephemeral preview branches expire after a week
      return { ttl: "7d" };
    }
    return {};
  },
});
