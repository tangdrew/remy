import tailwindcss from "@tailwindcss/vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";
import viteTsConfigPaths from "vite-tsconfig-paths";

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
