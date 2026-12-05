import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));
const apiTarget = process.env.AETHER_DEV_API_URL ?? "http://127.0.0.1:4000";

export default defineConfig({
  root,
  plugins: [react()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: true,
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": { target: apiTarget, changeOrigin: false },
      "/mcp": {
        target: apiTarget,
        changeOrigin: false,
        bypass: (request) => {
          const accept = request.headers.accept ?? "";
          if (request.method === "GET" && accept.includes("text/html")) {
            return "/index.html";
          }
          return undefined;
        },
      },
    },
  },
});
