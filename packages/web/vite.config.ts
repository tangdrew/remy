import { defineConfig } from "vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import viteTsConfigPaths from "vite-tsconfig-paths";
import tailwindcss from "@tailwindcss/vite";
// import { nitro } from "nitro/vite";
// TODO: livestoreDevtoolsPlugin conflicts with TanStack Start/Nitro SSR - "invoke was called before connect"
import { livestoreDevtoolsPlugin } from "@livestore/devtools-vite";

// Custom plugin to add COOP/COEP headers to ALL responses
// Required for SharedArrayBuffer support in LiveStore/wa-sqlite
const coopCoepPlugin = () => ({
  name: "coop-coep-headers",
  configureServer(server: {
    middlewares: {
      use: (
        fn: (
          req: unknown,
          res: { setHeader: (name: string, value: string) => void },
          next: () => void
        ) => void
      ) => void;
    };
  }) {
    server.middlewares.use((_req, res, next) => {
      res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
      res.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
      next();
    });
  },
});

const config = defineConfig({
  plugins: [
    // IMPORTANT: This must be FIRST to ensure headers are set before other plugins handle responses
    coopCoepPlugin(),
    devtools(),
    // nitro(),
    // this is the plugin that enables path aliases
    viteTsConfigPaths({
      projects: ["./tsconfig.json"],
    }),
    tailwindcss(),
    tanstackStart(),
    viteReact(),
    // TODO: LiveStore devtools disabled - conflicts with SSR
    livestoreDevtoolsPlugin({
      schemaPath: "./src/store/schema.ts",
    }),
  ],
  // Required for LiveStore workers
  worker: { format: "es" },
  // Required for @livestore/wa-sqlite - see https://github.com/vitejs/vite/issues/8427
  // Also exclude @livestore/livestore to prevent Vite from incorrectly bundling namespace exports
  // effect is excluded because the sync backend uses it
  optimizeDeps: {
    exclude: [
      "@livestore/wa-sqlite",
      "@livestore/livestore",
      "@livestore/adapter-web",
      "@livestore/react",
      "@remy/hub",
      "effect",
      // Native Node.js modules that can't be bundled by esbuild
      "fsevents",
      "lightningcss",
    ],
  },
});

export default config;
