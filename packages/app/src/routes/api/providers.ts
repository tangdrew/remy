/**
 * Providers API Endpoint
 *
 * GET /api/providers - List available LLM providers and their models
 *
 * Returns the Pi SDK's available providers and models for the settings UI.
 */

import { createFileRoute } from "@tanstack/react-router";
import { getProviders, getModels } from "@mariozechner/pi-ai";

/**
 * Curated list of commonly-used providers to show first
 */
const FEATURED_PROVIDERS = [
	"anthropic",
	"openai",
	"google",
	"mistral",
	"openrouter",
	"xai",
	"groq",
];

export const Route = createFileRoute("/api/providers")({
	ssr: false,
	server: {
		handlers: {
			GET: async ({ request }: { request: Request }) => {
				try {
					const url = new URL(request.url);
					const providerParam = url.searchParams.get("provider");

					if (providerParam) {
						// Return models for a specific provider
						const modelObjects = getModels(providerParam as any);
						const modelIds = (modelObjects || []).map(
							(m: any) => m.id as string,
						);
						return Response.json({
							provider: providerParam,
							models: modelIds,
						});
					}

					// Return list of providers
					const allProviders = getProviders();

					// Sort: featured providers first, then alphabetical
					const sorted = [...allProviders].sort((a, b) => {
						const aIdx = FEATURED_PROVIDERS.indexOf(a);
						const bIdx = FEATURED_PROVIDERS.indexOf(b);
						if (aIdx !== -1 && bIdx !== -1) return aIdx - bIdx;
						if (aIdx !== -1) return -1;
						if (bIdx !== -1) return 1;
						return a.localeCompare(b);
					});

					return Response.json({ providers: sorted });
				} catch (error) {
					console.error("[providers] Error:", error);
					return Response.json(
						{
							error: "Failed to list providers",
							message:
								error instanceof Error ? error.message : "Unknown error",
						},
						{ status: 500 },
					);
				}
			},
		},
	},
});
