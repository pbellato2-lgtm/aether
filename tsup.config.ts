import { defineConfig } from "tsup";

const base = {
  format: ["esm"] as ("esm")[],
  platform: "node" as const,
  target: "node22",
  sourcemap: true,
  clean: true,
  splitting: false,
  skipNodeModulesBundle: true,
  noExternal: [/^@aether\//],
  external: ["@electric-sql/pglite", "pg", "nodemailer", "pino-pretty"],
};

export default defineConfig([
  {
    ...base,
    entry: { index: "apps/api/src/index.ts" },
    outDir: "apps/api/dist",
  },
  {
    ...base,
    entry: { index: "apps/mcp-server/src/index.ts" },
    outDir: "apps/mcp-server/dist",
    banner: { js: "#!/usr/bin/env node" },
  },
  {
    ...base,
    entry: { index: "apps/worker/src/index.ts" },
    outDir: "apps/worker/dist",
  },
]);
