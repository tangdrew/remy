/**
 * Model Factory - Creates AI SDK language model instances
 *
 * Handles:
 * - Creating Anthropic AI SDK model instances
 * - Providing default model configuration
 * - Model configuration for different environments
 */

import { createAnthropic } from "@ai-sdk/anthropic";
import type { LanguageModel } from "ai";

/**
 * Model configuration interface
 */
export interface ModelConfig {
	provider: "anthropic";
	modelId: string;
	apiKey?: string;
}

/**
 * Create an AI SDK language model instance
 *
 * @param config - Model configuration
 * @returns AI SDK LanguageModel instance
 */
export function createModel(config: ModelConfig): LanguageModel {
	if (config.provider !== "anthropic") {
		throw new Error(`Unsupported provider: ${config.provider}`);
	}

	const anthropic = createAnthropic({
		apiKey: config.apiKey || process.env.ANTHROPIC_API_KEY,
	});

	return anthropic(config.modelId);
}

/**
 * Get default model configuration from environment
 *
 * Environment variables:
 * - ANTHROPIC_API_KEY: Anthropic API key (required)
 * - MODEL_ID: Model identifier (defaults to claude-sonnet-4-20250514)
 *
 * @returns Default model configuration
 */
export function getDefaultModelConfig(): ModelConfig {
	return {
		provider: "anthropic",
		modelId: process.env.MODEL_ID || "claude-sonnet-4-20250514",
		apiKey: process.env.ANTHROPIC_API_KEY,
	};
}
