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
 * - REMY_DIR: path to .remy directory containing plugins/ folder
 */

import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { generateWorkerId } from '@remy/core/utils/id'
import { parse as parseYAML, stringify as stringifyYAML } from 'yaml'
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

  // Worker ID (auto-generated if not provided)
  workerId: z.string().min(1).optional(),

  // Worker secret for authentication (auto-generated if not provided)
  workerSecret: z.string().min(1).optional(),

  // Plugin configurations
  plugins: z.array(PluginConfigSchema).default([]),
})

/**
 * Plugin configuration type
 */
export type PluginConfig = z.infer<typeof PluginConfigSchema>

/**
 * Worker configuration type (after loadConfig, workerId and workerSecret are guaranteed)
 */
export type WorkerConfig = Omit<z.infer<typeof WorkerConfigSchema>, 'workerId' | 'workerSecret'> & {
  workerId: string
  workerSecret: string
  /** Path to .remy directory for loading user plugins */
  remyDir?: string
}

/**
 * Default configuration file path
 */
const DEFAULT_CONFIG_PATH = join(homedir(), '.config', 'remy', 'worker.yaml')

/**
 * Generate a cryptographically secure worker secret
 * @returns A 64-character hex string (32 bytes)
 */
function generateWorkerSecret(): string {
  return randomBytes(32).toString('hex')
}

/**
 * Persist configuration to file
 * @param configPath - Path to the configuration file
 * @param config - Configuration object to persist
 */
function persistConfig(configPath: string, config: Partial<WorkerConfig>): void {
  try {
    // Ensure directory exists
    const dir = dirname(configPath)
    mkdirSync(dir, { recursive: true })

    // Write YAML file
    const yamlContent = stringifyYAML(config)
    writeFileSync(configPath, yamlContent, 'utf-8')
  } catch (error) {
    throw new Error(`Failed to persist config to ${configPath}: ${error}`)
  }
}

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

  if (process.env.REMY_DIR) {
    config.remyDir = process.env.REMY_DIR
  }

  return config
}

/**
 * Load and validate worker configuration
 *
 * Priority (highest to lowest):
 * 1. Environment variables
 * 2. Config file (REMY_CONFIG or default)
 * 3. Auto-generated defaults (workerId and workerSecret)
 *
 * If workerId or workerSecret are missing from both env and file,
 * they will be auto-generated and persisted to the config file.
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

  // Auto-generate missing credentials
  let needsPersist = false
  if (!merged.workerId) {
    merged.workerId = generateWorkerId()
    needsPersist = true
    console.log(`Auto-generated worker ID: ${merged.workerId}`)
  }

  if (!merged.workerSecret) {
    merged.workerSecret = generateWorkerSecret()
    needsPersist = true
    console.log('Auto-generated worker secret (64 hex characters)')
  }

  // Persist auto-generated credentials back to config file
  // (only if they weren't from env vars)
  if (needsPersist && !envConfig.workerId && !envConfig.workerSecret) {
    const updatedFileConfig = {
      ...fileConfig,
      workerId: merged.workerId,
      workerSecret: merged.workerSecret,
    }
    persistConfig(configPath, updatedFileConfig)
    console.log(`Persisted credentials to: ${configPath}`)
  }

  // Validate and return
  try {
    return WorkerConfigSchema.parse(merged) as WorkerConfig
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
