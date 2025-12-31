/**
 * Worker configuration loader
 *
 * Loads configuration from:
 * 1. YAML file (~/.config/remy/worker.yaml or REMY_CONFIG env var)
 * 2. Environment variables (override YAML values)
 *
 * Environment variables:
 * - REMY_CONFIG: path to config file
 * - REMY_HUB_URL: hub URL
 * - REMY_WORKER_ID: worker ID
 * - REMY_WORKER_SECRET: worker secret
 */

import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { parse as parseYAML } from 'yaml'
import { z } from 'zod'

/**
 * Plugin configuration schema
 */
const PluginConfigSchema = z
  .object({
    // npm package reference
    package: z.string().optional(),

    // Local file path reference
    path: z.string().optional(),

    // Whether plugin is enabled
    enabled: z.boolean().default(true),

    // Plugin-specific configuration
    config: z.record(z.string(), z.unknown()).optional(),

    // Tools to disable from this plugin
    disabledTools: z.array(z.string()).optional(),
  })
  .superRefine((data, ctx) => {
    if (!data.package && !data.path) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Either 'package' or 'path' must be specified",
      })
    }
  })

/**
 * Worker configuration schema
 */
const WorkerConfigSchema = z.object({
  // Hub URL (default matches dev command default port)
  hubUrl: z.string().url().default('http://localhost:7430'),

  // Worker ID
  workerId: z.string().min(1),

  // Worker secret for authentication
  workerSecret: z.string().min(1),

  // Plugin configurations
  plugins: z.array(PluginConfigSchema).default([]),
})

/**
 * Plugin configuration type
 */
export type PluginConfig = z.infer<typeof PluginConfigSchema>

/**
 * Worker configuration type
 */
export type WorkerConfig = z.infer<typeof WorkerConfigSchema>

/**
 * Default configuration file path
 */
const DEFAULT_CONFIG_PATH = join(homedir(), '.config', 'remy', 'worker.yaml')

/**
 * Load configuration from file
 */
function loadConfigFile(configPath: string): Partial<WorkerConfig> {
  if (!existsSync(configPath)) {
    return {}
  }

  try {
    const content = readFileSync(configPath, 'utf-8')
    const parsed = parseYAML(content)
    return parsed || {}
  } catch (error) {
    throw new Error(`Failed to load config from ${configPath}: ${error}`)
  }
}

/**
 * Load configuration from environment variables
 */
function loadConfigFromEnv(): Partial<WorkerConfig> {
  const config: Partial<WorkerConfig> = {}

  if (process.env.REMY_HUB_URL) {
    config.hubUrl = process.env.REMY_HUB_URL
  }

  if (process.env.REMY_WORKER_ID) {
    config.workerId = process.env.REMY_WORKER_ID
  }

  if (process.env.REMY_WORKER_SECRET) {
    config.workerSecret = process.env.REMY_WORKER_SECRET
  }

  return config
}

/**
 * Load and validate worker configuration
 *
 * Priority (highest to lowest):
 * 1. Environment variables
 * 2. Config file (REMY_CONFIG or default)
 * 3. Defaults
 *
 * @throws {Error} If configuration is invalid
 * @returns Validated worker configuration
 */
export function loadConfig(): WorkerConfig {
  // Determine config file path
  const configPath = process.env.REMY_CONFIG || DEFAULT_CONFIG_PATH

  // Load from file
  const fileConfig = loadConfigFile(configPath)

  // Load from environment
  const envConfig = loadConfigFromEnv()

  // Merge configs (env overrides file)
  const merged = {
    ...fileConfig,
    ...envConfig,
  }

  // Validate and return
  try {
    return WorkerConfigSchema.parse(merged)
  } catch (error) {
    if (error instanceof z.ZodError) {
      const issues = error.issues
        .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
        .join('\n')
      throw new Error(`Invalid worker configuration:\n${issues}`)
    }
    throw error
  }
}

/**
 * Get default configuration path
 */
export function getDefaultConfigPath(): string {
  return DEFAULT_CONFIG_PATH
}
