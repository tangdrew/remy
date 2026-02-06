/**
 * Create Extension Tool - allows the agent to create new extensions at runtime
 *
 * Enables malleable software: the agent can enhance itself by creating
 * extensions that register new tools, commands, or event handlers.
 *
 * Extensions are:
 * - Stored in the database for versioning and management
 * - Written to disk at ~/.remy/extensions/ for hot-reloading
 * - Validated for dangerous patterns before saving
 */

import { Type } from "@sinclair/typebox";
import {
	createExtension,
	getExtensionByName,
	updateExtension,
} from "@/db/queries/extensions";
import { syncToolCatalog } from "@/services/tool-catalog";
import type { PiToolDefinition } from "./worker-tools";

const EXTENSIONS_DIR = `${process.env.HOME}/.remy/extensions`;

/**
 * Dangerous patterns that should not be in extension code
 */
const DANGEROUS_PATTERNS = [
	{ pattern: /process\.exit/, desc: "process.exit" },
	{
		pattern: /require\s*\(\s*['"]child_process['"]\s*\)/,
		desc: "child_process require",
	},
	{ pattern: /eval\s*\(/, desc: "eval()" },
	{ pattern: /Function\s*\(/, desc: "Function constructor" },
	{ pattern: /fs\.(rm|unlink|rmdir)Sync/, desc: "destructive fs operations" },
	{ pattern: /execSync/, desc: "execSync" },
];

/**
 * Create the create_extension tool for agent use
 */
export function createExtensionTool(): PiToolDefinition[] {
	const tool: PiToolDefinition = {
		name: "create_extension",
		label: "Create Extension",
		description: `Create a new extension to add capabilities to yourself.

Extensions can register:
- Tools: New capabilities you can use
- Commands: Slash commands for users
- Event handlers: React to your own actions

Write valid TypeScript that exports a default function receiving an ExtensionAPI object.

Example:
\`\`\`typescript
import { Type } from "@sinclair/typebox";

export default function(pi) {
  pi.registerTool({
    name: "my_tool",
    description: "Does something useful",
    parameters: Type.Object({
      input: Type.String(),
    }),
    async execute(id, params, signal, onUpdate, ctx) {
      return { content: [{ type: "text", text: "Result" }] };
    }
  });
}
\`\`\``,
		parameters: Type.Object({
			name: Type.String({
				description:
					"Extension name (alphanumeric, dashes, underscores only)",
			}),
			description: Type.String({
				description: "What the extension does",
			}),
			code: Type.String({
				description: "TypeScript extension code",
			}),
		}),
		execute: async (_toolCallId, params) => {
			const { name, description, code } = params as {
				name: string;
				description: string;
				code: string;
			};

			// Validate name format
			if (!/^[a-zA-Z0-9_-]+$/.test(name)) {
				return {
					content: [
						{
							type: "text",
							text: "Invalid extension name. Use only alphanumeric characters, dashes, and underscores.",
						},
					],
					isError: true,
				};
			}

			// Check for dangerous patterns
			for (const { pattern, desc } of DANGEROUS_PATTERNS) {
				if (pattern.test(code)) {
					return {
						content: [
							{
								type: "text",
								text: `Extension code contains potentially dangerous pattern: ${desc}`,
							},
						],
						isError: true,
					};
				}
			}

			try {
				// Ensure extensions directory exists
				const fs = await import("node:fs/promises");
				await fs.mkdir(EXTENSIONS_DIR, { recursive: true });

				// Write extension file to disk
				const extPath = `${EXTENSIONS_DIR}/${name}.ts`;
				await fs.writeFile(extPath, code, "utf-8");

				// Check if extension already exists in database
				const existing = await getExtensionByName(name);

				if (existing) {
					// Update existing extension
					await updateExtension(existing.id, {
						code,
						description,
						version: existing.version + 1,
					});

					// Trigger catalog sync in background
					syncToolCatalog().catch((err) => {
						console.error("[extension-tool] Catalog sync failed:", err);
					});

					return {
						content: [
							{
								type: "text",
								text: `Extension "${name}" updated to version ${existing.version + 1}.

Description: ${description}
File: ${extPath}

The extension has been saved. It will be available after the next session reload.`,
							},
						],
					};
				}

				// Create new extension
				await createExtension({
					name,
					description,
					code,
					enabled: true,
					createdBy: "agent",
				});

				// Trigger catalog sync in background
				syncToolCatalog().catch((err) => {
					console.error("[extension-tool] Catalog sync failed:", err);
				});

				return {
					content: [
						{
							type: "text",
							text: `Extension "${name}" created successfully!

Description: ${description}
File: ${extPath}

The extension has been saved. It will be available after the next session reload.`,
						},
					],
				};
			} catch (error) {
				return {
					content: [
						{
							type: "text",
							text: `Failed to create extension: ${error instanceof Error ? error.message : String(error)}`,
						},
					],
					isError: true,
				};
			}
		},
	};

	return [tool];
}
