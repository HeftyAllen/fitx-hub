import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { createHash } from "node:crypto";

export default defineConfig(({ mode }) => {
  const base = mode === "pages" ? "/fitx-hub/" : "/";
  return {
  base,
  server: {
    host: "::",
    port: 8080,
    allowedHosts: true,
    hmr: {
      overlay: false,
    },
  },
  plugins: [
    react(),
    {
      // The real list is written during a build. Without this the background script crashes on localhost,
      // and push notifications cannot be tested there.
      name: "fitx-offline-manifest-dev",
      apply: "serve",
      configureServer(server) {
        server.middlewares.use(`${base}offline-assets.js`, (_request, response) => {
          response.setHeader("Content-Type", "text/javascript");
          response.setHeader("Cache-Control", "no-store");
          response.end('self.FITX_BUILD="dev";self.FITX_ASSETS=[];');
        });
      },
    },
    {
      name: "fitx-offline-manifest",
      apply: "build",
      // Written last: files that only held styles are dropped at the end, and one missing file stops the whole offline copy.
      generateBundle: { order: "post", handler(_, bundle) {
        const assets = [
          `${base}index.html`,
          `${base}manifest.webmanifest`,
          `${base}favicon.ico`,
          `${base}placeholder.svg`,
          `${base}icon-192.png`,
          `${base}icon-512.png`,
          ...Object.keys(bundle)
            // The map library is large and useless without a connection, so it is only fetched when a map is opened.
            .filter((name) => name.startsWith("assets/") && !/maplibre/i.test(name))
            .map((name) => `${base}${name}`),
        ];
        const build = createHash("sha256")
          .update(JSON.stringify(assets))
          .digest("hex")
          .slice(0, 12);
        this.emitFile({
          type: "asset",
          fileName: "offline-assets.js",
          source: `self.FITX_BUILD=${JSON.stringify(build)};self.FITX_ASSETS=${JSON.stringify(assets)};`,
        });
        if (mode === "pages") {
          this.emitFile({
            type: "asset",
            fileName: "404.html",
            source: `<!doctype html><meta charset="utf-8"><title>Opening FitX Journey</title><script>var base=${JSON.stringify(base)};var route=location.pathname.startsWith(base)?location.pathname.slice(base.length):"";location.replace(base+"#/"+route+location.search+location.hash);</script><a href="${base}">Open FitX Journey</a>`,
          });
          this.emitFile({ type: "asset", fileName: ".nojekyll", source: "" });
        }
      } },
    },
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
    dedupe: [
      "react",
      "react-dom",
      "react/jsx-runtime",
      "react/jsx-dev-runtime",
      "@tanstack/react-query",
      "@tanstack/query-core",
    ],
  },
  };
});
