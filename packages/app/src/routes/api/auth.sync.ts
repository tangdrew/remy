/**
 * Auth Sync API Endpoint
 *
 * POST /api/auth/sync - Sync auth status from Pi AuthStorage into the settings DB
 *
 * Reads the current credential state for the configured provider and persists
 * it as a setting so the frontend can display it reactively via Zero.
 */

import { createFileRoute } from "@tanstack/react-router";
import { eq } from "drizzle-orm";
import { getAuthStorage } from "@/pi/index";
import { getDb } from "@/db/instance";
import { settings } from "@/db/schema";
import type { AuthStatusInfo } from "@/types/settings";

/** Map provider IDs to their conventional env var names */
const PROVIDER_ENV_VARS: Record<string, string> = {
	anthropic: "ANTHROPIC_API_KEY",
	openai: "OPENAI_API_KEY",
	google: "GOOGLE_API_KEY",
	mistral: "MISTRAL_API_KEY",
	groq: "GROQ_API_KEY",
	xai: "XAI_API_KEY",
	openrouter: "OPENROUTER_API_KEY",
};

export const Route = createFileRoute("/api/auth/sync")({
	ssr: false,
	server: {
		handlers: {
			POST: async () => {
				try {
					// Determine the configured provider
					let provider = "anthropic";
					const db = getDb();

					try {
						const [row] = await db
							.select()
							.from(settings)
							.where(eq(settings.key, "llm_config"))
							.limit(1);
						if (row?.value) {
							const config = row.value as { provider?: string };
							if (config.provider) provider = config.provider;
						}
					} catch {
						// DB may not be ready; use default
					}

					// Check Pi AuthStorage for credentials
					const authStorage = getAuthStorage();
					const credential = authStorage.get(provider);

					let authStatus: AuthStatusInfo;

					if (credential) {
						if (credential.type === "oauth") {
							authStatus = {
								provider,
								type: "oauth",
								expires: (credential as any).expires,
							};
						} else if (credential.type === "api_key") {
							authStatus = {
								provider,
								type: "api_key",
							};
						} else {
							authStatus = { provider, type: "api_key" };
						}
					} else {
						// Check environment variables as fallback
						const envVar = PROVIDER_ENV_VARS[provider];
						if (envVar && process.env[envVar]) {
							authStatus = { provider, type: "env" };
						} else {
							authStatus = { provider, type: "none" };
						}
					}

					// Persist to settings table
					await db
						.insert(settings)
						.values({
							key: "auth_status",
							value: authStatus,
							updated_at: new Date().toISOString(),
						})
						.onConflictDoUpdate({
							target: settings.key,
							set: {
								value: authStatus,
								updated_at: new Date().toISOString(),
							},
						});

					return Response.json(authStatus);
				} catch (error) {
					console.error("[auth.sync] Error:", error);
					return Response.json(
						{
							error: "Failed to sync auth status",
							message:
								error instanceof Error
									? error.message
									: "Unknown error",
						},
						{ status: 500 },
					);
				}
			},
		},
	},
});
