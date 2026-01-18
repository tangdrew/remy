/**
 * Schema conversion utilities for converting between JSON Schema and SDK-specific formats
 */

import { z } from 'zod'
import type { JsonSchema } from '@remy/core/types/tool'

/**
 * Convert a JSON Schema to a Zod schema
 * Used by Vercel AI SDK for tool parameter validation
 * 
 * @param schema - JSON Schema definition
 * @returns Zod schema instance
 */
export function jsonSchemaToZod(schema: JsonSchema): z.ZodType {
  // Handle undefined or empty schema
  if (!schema || !schema.type) {
    return z.unknown()
  }

  const type = schema.type

  // Handle primitive types
  if (type === 'string') {
    let zodSchema = z.string()
    
    if (schema.description) {
      zodSchema = zodSchema.describe(schema.description)
    }
    
    if (schema.enum && Array.isArray(schema.enum)) {
      // Handle enum values
      const enumValues = schema.enum as [string, ...string[]]
      if (enumValues.length > 0) {
        return z.enum(enumValues as [string, ...string[]])
      }
    }
    
    return zodSchema
  }

  if (type === 'number' || type === 'integer') {
    let zodSchema = z.number()
    
    if (schema.description) {
      zodSchema = zodSchema.describe(schema.description)
    }
    
    return zodSchema
  }

  if (type === 'boolean') {
    let zodSchema = z.boolean()
    
    if (schema.description) {
      zodSchema = zodSchema.describe(schema.description)
    }
    
    return zodSchema
  }

  if (type === 'array') {
    let zodSchema = z.array(
      schema.items ? jsonSchemaToZod(schema.items) : z.unknown()
    )
    
    if (schema.description) {
      zodSchema = zodSchema.describe(schema.description)
    }
    
    return zodSchema
  }

  if (type === 'object') {
    const properties = schema.properties || {}
    const required = schema.required || []
    
    // Build Zod object schema
    const shape: Record<string, z.ZodType> = {}
    
    for (const [key, propSchema] of Object.entries(properties)) {
      let propZodSchema = jsonSchemaToZod(propSchema)
      
      // Make optional if not in required array
      if (!required.includes(key)) {
        propZodSchema = propZodSchema.optional()
      }
      
      shape[key] = propZodSchema
    }
    
    // Handle empty object
    if (Object.keys(shape).length === 0) {
      return z.object({})
    }
    
    let zodSchema = z.object(shape)
    
    if (schema.description) {
      zodSchema = zodSchema.describe(schema.description)
    }
    
    return zodSchema
  }

  // Fallback for unknown types
  return z.unknown()
}

/**
 * Convert a JSON Schema to a Record of Zod schemas
 * Used by Claude Agent SDK's MCP tool registration which expects { paramName: zodSchema } mapping
 * 
 * @param schema - JSON Schema definition (must be type: object)
 * @returns Record mapping parameter names to Zod schemas
 */
export function jsonSchemaToZodRecord(schema: JsonSchema): Record<string, z.ZodType> {
  // If not an object schema, return empty record
  if (!schema || schema.type !== 'object') {
    return {}
  }

  const properties = schema.properties || {}
  const required = schema.required || []
  const record: Record<string, z.ZodType> = {}

  for (const [key, propSchema] of Object.entries(properties)) {
    let propZodSchema = jsonSchemaToZod(propSchema)
    
    // Make optional if not in required array
    if (!required.includes(key)) {
      propZodSchema = propZodSchema.optional()
    }
    
    record[key] = propZodSchema
  }

  return record
}
