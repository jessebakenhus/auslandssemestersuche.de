import { defineConfig } from "astro/config";
import node from "@astrojs/node";

export default defineConfig({
  output: "server",
  // Lauscht nur auf localhost; Base64-PDFs bis 30 MB.
  adapter: node({ mode: "standalone", bodySizeLimit: 30 * 1024 * 1024 }),
  server: { port: 3210 },
  compressHTML: true,
  // Die Content-Security-Policy in src/middleware.js verbietet eingebettete Stile und Skripte.
  build: { inlineStylesheets: "never" },
  vite: { build: { assetsInlineLimit: 0 } },
});
