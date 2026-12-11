import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const wrapperRoot = fileURLToPath(new URL(".", import.meta.url));
const sourceRoot = fileURLToPath(new URL("../src", import.meta.url));
export default defineConfig({
  root: wrapperRoot,
  base: "./",
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": sourceRoot }, dedupe: ["react", "react-dom"] },
  server: { host: "127.0.0.1", port: 1420, strictPort: true, fs: { allow: [fileURLToPath(new URL("..", import.meta.url))] } },
  build: { outDir: fileURLToPath(new URL("./www", import.meta.url)), emptyOutDir: true, assetsDir: "assets", target: "es2022", sourcemap: false }
});