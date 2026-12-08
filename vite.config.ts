import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vitest/config";
import type { Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const base = process.env.VITE_BASE ?? "/";

/**
 * Social share previews need absolute URLs (WhatsApp ignores a relative og:image). Set SITE_URL to the public
 * address of the deployed app, e.g. SITE_URL=https://example.org/grid-twin/ npm run build. Without it the tags
 * fall back to paths relative to the site, which work for browsers but not for link previews.
 */
function shareMeta(): Plugin {
  const raw = process.env.SITE_URL ?? process.env.VITE_SITE_URL ?? "";
  const site = raw ? (raw.endsWith("/") ? raw : `${raw}/`) : "";
  return {
    name: "share-meta",
    transformIndexHtml: {
      order: "pre",
      handler(html, ctx) {
        if (!site && !ctx.server) console.warn("\n[share-meta] SITE_URL is not set: og:image is relative, so WhatsApp and other apps will not show the preview image.\n");
        return html
          .replaceAll("%SITE_URL%", site || base)
          .replaceAll("%BASE%", base)
          .replace("%OG_URL%", site ? `<meta property="og:url" content="${site}" />\n    <link rel="canonical" href="${site}" />` : "");
      },
    },
  };
}

// `base` lets the static build be served from a sub-path (e.g. GitHub Pages).
export default defineConfig({
  base,
  plugins: [react(), tailwindcss(), shareMeta()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["tests/**/*.test.ts"],
  },
});
