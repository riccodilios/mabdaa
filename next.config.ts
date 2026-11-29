import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // cacheComponents disabled: AFAQ relies on dynamic auth, streaming APIs, and live model catalogues
  async rewrites() {
    return [
      // OpenAI-compatible public surface at /v1 → App Router handlers under /api/v1
      { source: "/v1/:path*", destination: "/api/v1/:path*" },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
