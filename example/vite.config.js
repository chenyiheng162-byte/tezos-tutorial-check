import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";

export default defineConfig({
  plugins: [svelte()],
  define: { global: {} },
  build: { target: "esnext" },
  server: { port: 4000 },
  resolve: {
    alias: {
      "readable-stream": "vite-compatible-readable-stream",
      stream: "vite-compatible-readable-stream",
    },
  },
});
