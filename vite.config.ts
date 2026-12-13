import { env } from "node:process";
import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import tsConfigPaths from "vite-tsconfig-paths";
import { nitro } from "nitro/vite";

const devPort = Number(env.PORT) || 3000;
const previewPort = Number(env.PREVIEW_PORT) || 4173;

export default defineConfig({
  plugins: [
    tsConfigPaths(),
    tanstackStart({
      server: {
        entry: "./src/server.ts",
      },
    }),
    viteReact(),
    tailwindcss(),
    nitro({ preset: "cloudflare_module" }),
  ],
  resolve: {
    dedupe: [
      "react",
      "react-dom",
      "@tanstack/react-router",
      "@tanstack/react-query",
      "@tanstack/react-start",
    ],
  },
  server: {
    host: "0.0.0.0",
    port: devPort,
    strictPort: false,
  },
  preview: {
    host: "0.0.0.0",
    port: previewPort,
    strictPort: false,
  },
});
