/// <reference types="vitest/config" />
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { visualizer } from "rollup-plugin-visualizer";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // ANALYZE=1 npm run build -> dist/stats.html (treemap of what each chunk contains)
    ...(process.env.ANALYZE ? [visualizer({ filename: "dist/stats.html", gzipSize: true, template: "treemap" })] : []),
  ],
  test: {
    environment: "jsdom", globals: true, setupFiles: ["./src/test-setup.ts"], css: false,
    exclude: ["e2e/**", "node_modules/**"],
  },
});
