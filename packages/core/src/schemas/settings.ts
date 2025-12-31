/**
 * Settings Zod schemas - runtime validation for settings entities
 */

import { z } from 'zod'
import { ToolConfigSchema } from './tool'

export const SettingSchema = z.object({
  key: z.string(),
  value: z.unknown(),
  updatedAt: z.coerce.date(),
})

export const CreateSettingInputSchema = z.object({
  key: z.string(),
  value: z.unknown(),
})

export const UpdateSettingInputSchema = z.object({
  value: z.unknown(),
})

/**
 * Schema for tool_defaults setting value
 */
export const ToolDefaultsSettingSchema = ToolConfigSchema
