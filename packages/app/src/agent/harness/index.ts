/**
 * Agent Harness Factory
 *
 * Re-exports types and provides factory function for creating harnesses.
 */

export { ClaudeCodeHarness } from "./claude-code";
// Re-export all types
export * from "./types";
// Export harness implementations
export { VercelHarness } from "./vercel";

import { ClaudeCodeHarness } from "./claude-code";
// Import for factory
import type { AgentHarness, HarnessConfig } from "./types";
import { VercelHarness } from "./vercel";

/**
 * Create a harness instance based on configuration
 */
export function createHarness(config: HarnessConfig): AgentHarness {
	switch (config.type) {
		case "vercel":
			return new VercelHarness(config.vercel);
		case "claude-code":
			return new ClaudeCodeHarness();
		default:
			throw new Error(`Unknown harness type: ${(config as any).type}`);
	}
}
