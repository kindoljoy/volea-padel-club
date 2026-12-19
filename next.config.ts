import type { NextConfig } from "next";

// Frontend-only phase: all data is dummy and lives in the browser (localStorage).
// cacheComponents is off so client pages can read the clock and storage freely;
// revisit when the Cloudflare (OpenNext) backend is added.
const nextConfig: NextConfig = {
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
