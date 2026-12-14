import { defineConfig } from "astro/config";
import node from "@astrojs/node";

// PUBLIC_OHNE_KI=1 baut statische Dateien für GitHub Pages: ohne Server, ohne API, ohne KI.
const statisch = Boolean(process.env.PUBLIC_OHNE_KI);

export default defineConfig({
  // Für Canonical-Links und Vorschauen in Suchmaschinen und Messengern.
  site: "https://auslandssemestersuche.de",
  ...(statisch ? { output: "static", outDir: "./dist-pages" } : {
    output: "server",
    // Lauscht nur auf localhost; Base64-PDFs bis 30 MB.
    adapter: node({ mode: "standalone", bodySizeLimit: 30 * 1024 * 1024 }),
    integrations: [{
      name: "api",
      hooks: { "astro:config:setup": ({ injectRoute }) => injectRoute({ pattern: "/api/[route]", entrypoint: "./src/api/route.js" }) },
    }],
  }),
  server: { port: 3210 },
  compressHTML: true,
  // Die Content-Security-Policy in src/middleware.js verbietet eingebettete Stile und Skripte.
  build: { inlineStylesheets: "never" },
  vite: { build: { assetsInlineLimit: 0 } },
});
