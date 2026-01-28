/**
 * Schema conversion utilities for converting between JSON Schema and SDK-specific formats
 */

import type { JsonSchema } from "@remy/core/types/tool";
import { z } from "zod";

/**
 * Symbol used by Vercel AI SDK to identify schema wrappers
 */
const VERCEL_AI_SCHEMA_SYMBOL = Symbol.for("vercel.ai.schema");

/**
 * Unwrap a schema that may be wrapped by Vercel AI SDK's jsonSchema() helper.
 * The AI SDK wraps schemas in an object with the actual schema at .jsonSchema
 *
 * @param schema - Either a plain JSON Schema or a Vercel AI SDK schema wrapper
 * @returns The unwrapped JSON Schema
 */
function unwrapSchema(schema: unknown): JsonSchema {
	if (!schema || typeof schema !== "object") {
		return schema as JsonSchema;
	}

	// Check for Vercel AI SDK schema wrapper (has Symbol.for("vercel.ai.schema") or .jsonSchema property)
	const maybeWrapper = schema as Record<string | symbol, unknown>;
	if (
		maybeWrapper[VERCEL_AI_SCHEMA_SYMBOL] === true ||
		("jsonSchema" in maybeWrapper && typeof maybeWrapper.jsonSchema === "object")
	) {
		return maybeWrapper.jsonSchema as JsonSchema;
	}

	return schema as JsonSchema;
}

/**
 * Convert a JSON Schema to a Zod schema
 * Used by Vercel AI SDK for tool parameter validation
 *
 * @param schema - JSON Schema definition (or Vercel AI SDK schema wrapper)
 * @returns Zod schema instance
 */
export function jsonSchemaToZod(schema: JsonSchema): z.ZodType {
	// Unwrap if it's a Vercel AI SDK schema wrapper
	const unwrapped = unwrapSchema(schema);

	// Handle undefined or empty schema
	if (!unwrapped || !unwrapped.type) {
		return z.unknown();
	}

	const type = unwrapped.type;

	// Handle primitive types
	if (type === "string") {
		let zodSchema = z.string();

		if (unwrapped.description) {
			zodSchema = zodSchema.describe(unwrapped.description);
		}

		if (unwrapped.enum && Array.isArray(unwrapped.enum)) {
			// Handle enum values
			const enumValues = unwrapped.enum as [string, ...string[]];
			if (enumValues.length > 0) {
				return z.enum(enumValues as [string, ...string[]]);
			}
		}

		return zodSchema;
	}

	if (type === "number" || type === "integer") {
		let zodSchema = z.number();

		if (unwrapped.description) {
			zodSchema = zodSchema.describe(unwrapped.description);
		}

		return zodSchema;
	}

	if (type === "boolean") {
		let zodSchema = z.boolean();

		if (unwrapped.description) {
			zodSchema = zodSchema.describe(unwrapped.description);
		}

		return zodSchema;
	}

	if (type === "array") {
		let zodSchema = z.array(
			unwrapped.items ? jsonSchemaToZod(unwrapped.items) : z.unknown(),
		);

		if (unwrapped.description) {
			zodSchema = zodSchema.describe(unwrapped.description);
		}

		return zodSchema;
	}

	if (type === "object") {
		const properties = unwrapped.properties || {};
		const required = unwrapped.required || [];

		// Build Zod object schema
		const shape: Record<string, z.ZodType> = {};

		for (const [key, propSchema] of Object.entries(properties)) {
			let propZodSchema = jsonSchemaToZod(propSchema);

			// Make optional if not in required array
			if (!required.includes(key)) {
				propZodSchema = propZodSchema.optional();
			}

			shape[key] = propZodSchema;
		}

		// Handle empty object
		if (Object.keys(shape).length === 0) {
			return z.object({});
		}

		let zodSchema = z.object(shape);

		if (unwrapped.description) {
			zodSchema = zodSchema.describe(unwrapped.description);
		}

		return zodSchema;
	}

	// Fallback for unknown types
	return z.unknown();
}

/**
 * Convert a JSON Schema to a Record of Zod schemas
 * Used by Claude Agent SDK's MCP tool registration which expects { paramName: zodSchema } mapping
 *
 * @param schema - JSON Schema definition (or Vercel AI SDK schema wrapper, must be type: object)
 * @returns Record mapping parameter names to Zod schemas
 */
export function jsonSchemaToZodRecord(
	schema: JsonSchema,
): Record<string, z.ZodType> {
	// Unwrap if it's a Vercel AI SDK schema wrapper
	const unwrapped = unwrapSchema(schema);

	// If not an object schema, return empty record
	if (!unwrapped || unwrapped.type !== "object") {
		return {};
	}

	const properties = unwrapped.properties || {};
	const required = unwrapped.required || [];
	const record: Record<string, z.ZodType> = {};

	for (const [key, propSchema] of Object.entries(properties)) {
		let propZodSchema = jsonSchemaToZod(propSchema);

		// Make optional if not in required array
		if (!required.includes(key)) {
			propZodSchema = propZodSchema.optional();
		}

		record[key] = propZodSchema;
	}

	return record;
}
