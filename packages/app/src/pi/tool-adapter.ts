/**
 * Pi Tool Adapter
 *
 * Converts JSON Schema tool definitions to Pi's ToolDefinition format
 * using TypeBox for parameter schemas.
 */

import { Type, type TSchema } from "@sinclair/typebox";
import type { JsonSchema } from "@remy/core/types/tool";

/**
 * Convert a JSON Schema to TypeBox schema
 *
 * Handles common JSON Schema types and maps them to TypeBox equivalents.
 * This is needed because Pi tools use TypeBox for parameter definitions.
 */
export function jsonSchemaToTypeBox(schema: JsonSchema | undefined): TSchema {
	if (!schema || !schema.type) {
		return Type.Any();
	}

	// Unwrap Vercel AI SDK schema wrappers
	const unwrapped = unwrapSchema(schema);

	switch (unwrapped.type) {
		case "string": {
			if (unwrapped.enum && Array.isArray(unwrapped.enum)) {
				return Type.Union(
					(unwrapped.enum as string[]).map((v) => Type.Literal(v)),
				);
			}
			return unwrapped.description
				? Type.String({ description: unwrapped.description })
				: Type.String();
		}
		case "number":
		case "integer":
			return unwrapped.description
				? Type.Number({ description: unwrapped.description })
				: Type.Number();
		case "boolean":
			return unwrapped.description
				? Type.Boolean({ description: unwrapped.description })
				: Type.Boolean();
		case "array": {
			const items = unwrapped.items
				? jsonSchemaToTypeBox(unwrapped.items)
				: Type.Any();
			return unwrapped.description
				? Type.Array(items, { description: unwrapped.description })
				: Type.Array(items);
		}
		case "object": {
			const properties: Record<string, TSchema> = {};
			const required = unwrapped.required || [];

			for (const [key, propSchema] of Object.entries(
				unwrapped.properties || {},
			)) {
				const converted = jsonSchemaToTypeBox(
					propSchema as JsonSchema,
				);
				properties[key] = required.includes(key)
					? converted
					: Type.Optional(converted);
			}

			return Object.keys(properties).length > 0
				? Type.Object(properties)
				: Type.Object({});
		}
		default:
			return Type.Any();
	}
}

/**
 * Unwrap Vercel AI SDK schema wrappers
 */
function unwrapSchema(schema: unknown): JsonSchema {
	if (!schema || typeof schema !== "object") {
		return schema as JsonSchema;
	}

	const maybeWrapper = schema as Record<string | symbol, unknown>;
	const VERCEL_AI_SCHEMA_SYMBOL = Symbol.for("vercel.ai.schema");

	if (
		maybeWrapper[VERCEL_AI_SCHEMA_SYMBOL] === true ||
		("jsonSchema" in maybeWrapper &&
			typeof maybeWrapper.jsonSchema === "object")
	) {
		return maybeWrapper.jsonSchema as JsonSchema;
	}

	return schema as JsonSchema;
}
