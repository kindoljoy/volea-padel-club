import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import vinext from "vinext";
import { cloudflare } from "@cloudflare/vite-plugin";

export default defineConfig({
  resolve: {
    // On Workers the database is the D1 binding, not the local SQLite file used by `next dev`.
    alias: [{ find: /^@\/server\/platform$/, replacement: fileURLToPath(new URL("./src/server/platform.workers.ts", import.meta.url)) }],
  },
  plugins: [
    vinext(),
    cloudflare({
      viteEnvironment: {
        name: "rsc",
        childEnvironments: ["ssr"],
      },
    }),
  ],
});
