import { defineConfig } from "vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import viteTsConfigPaths from "vite-tsconfig-paths";
import tailwindcss from "@tailwindcss/vite";
// import { nitro } from "nitro/vite";

// Custom plugin to add COOP/COEP headers to ALL responses
// Required for SharedArrayBuffer support in OPFS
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
    // devtools(),
    // nitro(),
    // this is the plugin that enables path aliases
    viteTsConfigPaths({
      projects: ["./tsconfig.json"],
    }),
    tailwindcss(),
    tanstackStart(),
    viteReact(),
  ],
  server: {
    // Allow Tailscale MagicDNS hosts (*.ts.net) for remote development
    allowedHosts: [".ts.net"],
  },
  // Required for web workers
  worker: { format: "es" },
  // Optimize dependencies
  optimizeDeps: {
    exclude: [
      "@remy/hub",
      // Native Node.js modules that can't be bundled by esbuild
      "fsevents",
      "lightningcss",
    ],
  },
});

export default config;
