import { defineConfig } from "astro/config";

export default defineConfig({
  compressHTML: true,
  // Die Content-Security-Policy in server.js verbietet eingebettete Stile und Skripte.
  build: { inlineStylesheets: "never" },
  vite: {
    build: { assetsInlineLimit: 0 },
    // Beim Entwickeln beantwortet server.js die API. changeOrigin bleibt aus, sonst lehnt die Herkunftsprüfung ab.
    server: { proxy: { "/api": { target: "http://127.0.0.1:3210", changeOrigin: false } } },
  },
});
