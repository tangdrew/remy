import tailwindcss from "@tailwindcss/vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig, type Plugin } from "vite";
import viteTsConfigPaths from "vite-tsconfig-paths";

/**
 * Vite plugin to prevent nitro dev middleware HeadersTimeoutError from crashing
 * the server. During agent tool execution, the nitro Worker thread can be slow
 * to respond, causing the proxy fetch to time out. Nitro's async middleware
 * doesn't catch this, and Connect doesn't handle async rejections, so it becomes
 * an unhandled rejection that kills the process.
 *
 * The async `nitroDevMiddleware` is called from a sync wrapper
 * (`nitroDevMiddlewarePre`) that doesn't return the promise, so wrapping
 * middleware.use() isn't enough. We must use process.on('unhandledRejection').
 */
function nitroDevErrorGuard(): Plugin {
	return {
		name: "nitro-dev-error-guard",
		enforce: "pre",
		configureServer(server) {
			// --- Diagnostic: track slow requests to find the one that times out ---
			const SLOW_THRESHOLD_MS = 30_000;
			let reqCounter = 0;
			const pending = new Map<
				number,
				{ url: string; method: string; start: number; timer: ReturnType<typeof setTimeout> }
			>();

			server.middlewares.use((req: any, res: any, next: any) => {
				// Skip Vite internal and static asset requests
				if (
					req.url?.startsWith("/@") ||
					req.url?.startsWith("/node_modules") ||
					req.url?.match(/\.(js|css|ts|tsx|svg|png|ico|woff2?)(\?|$)/)
				) {
					return next();
				}

				const id = ++reqCounter;
				const method = req.method || "?";
				const url = req.url || "?";
				const start = Date.now();

				const timer = setTimeout(() => {
					console.warn(
						`[vite-diag] SLOW REQUEST #${id}: ${method} ${url} has been pending for ${SLOW_THRESHOLD_MS / 1000}s+`,
					);
				}, SLOW_THRESHOLD_MS);

				pending.set(id, { url, method, start, timer });

				const cleanup = () => {
					const entry = pending.get(id);
					if (entry) {
						clearTimeout(entry.timer);
						pending.delete(id);
						const elapsed = Date.now() - entry.start;
						if (elapsed > 5000) {
							console.log(
								`[vite-diag] Request #${id} ${method} ${url} completed in ${(elapsed / 1000).toFixed(1)}s`,
							);
						}
					}
				};

				res.on("finish", cleanup);
				res.on("close", cleanup);
				next();
			});

			// --- Suppress HeadersTimeoutError to prevent crash ---
			process.on("unhandledRejection", (reason: unknown) => {
				const err = reason as any;
				if (
					err?.cause?.code === "UND_ERR_HEADERS_TIMEOUT" ||
					err?.code === "UND_ERR_HEADERS_TIMEOUT"
				) {
					// Log what's still pending
					for (const [id, entry] of pending) {
						const age = ((Date.now() - entry.start) / 1000).toFixed(1);
						console.warn(
							`[vite-diag] Still pending at crash: #${id} ${entry.method} ${entry.url} (${age}s)`,
						);
					}
					console.warn(
						"[vite] Nitro dev proxy HeadersTimeoutError suppressed. Agent run continues.",
					);
					return;
				}
				throw reason;
			});
		},
	};
}

const config = defineConfig({
	server: {
		port: 3000,
		// Listen on all interfaces for Tailscale access
		host: true,
		// Allow requests from Docker containers and Tailscale hosts
		// This is required for zero-cache to call the API endpoints
		allowedHosts: ["localhost", "host.docker.internal", ".ts.net"],
	},
	resolve: {
		// Force production conditions for devlop package to suppress verbose
		// markdown tokenizer logging from micromark/remark in development
		conditions: ["module", "browser", "production"],
	},
	plugins: [
		nitroDevErrorGuard(),
		devtools(),
		nitro(),
		// this is the plugin that enables path aliases
		viteTsConfigPaths({
			projects: ["./tsconfig.json"],
		}),
		tailwindcss(),
		tanstackStart({
			tsr: {
				srcDirectory: "src",
			},
			// SPA mode - Zero doesn't support SSR yet
			// SSR'ing even the shell results in slower overall startup
			spa: {
				enabled: true,
			},
		}),
		viteReact(),
	],
});

export default config;
