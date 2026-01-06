/**
 * Schedule Loader
 *
 * Loads schedule definitions from .remy/schedules/ directory.
 * Files are markdown with YAML frontmatter for metadata and prompt content.
 *
 * Format:
 * ```markdown
 * ---
 * name: My Schedule
 * cron: "0 5 * * *"
 * timezone: America/New_York
 * enabled: true
 * allowed_tools:
 *   - shell_exec
 *   - obsidian_*
 * retry:
 *   enabled: true
 *   max_attempts: 3
 *   delay_ms: 60000
 *   backoff_multiplier: 2.0
 * thread_title_template: "Schedule: {{local_date}}"
 * ---
 *
 * # Prompt content here
 *
 * This is the prompt that will be sent to the agent...
 * ```
 *
 * On hub startup, schedules are upserted by filename (without .md extension).
 * The filename becomes the schedule's unique key for idempotent updates.
 */

import { existsSync, readdirSync, statSync } from 'node:fs'
import { readFile, mkdir } from 'node:fs/promises'
import { join, basename, dirname } from 'node:path'
import { parse as parseYaml } from 'yaml'

/**
 * Parsed schedule file
 */
export interface ScheduleFile {
  /** Filename without extension (used as unique key) */
  key: string

  /** Schedule name (from frontmatter or derived from key) */
  name: string

  /** Schedule type */
  type: 'recurring' | 'once'

  /** Execution type */
  execution: 'agent' | 'function'

  /** Function name (for function schedules) */
  function?: string

  /** Function config (for function schedules) */
  config?: Record<string, unknown>

  /** Cron expression for recurring schedules */
  cron?: string

  /** Run at time for one-time schedules */
  runAt?: Date

  /** Timezone for schedule */
  timezone: string

  /** Whether schedule is enabled */
  enabled: boolean

  /** Prompt content (markdown body) - required for agent schedules */
  prompt: string

  /** Thread title template */
  threadTitleTemplate?: string

  /** Allowed tools (glob patterns supported) */
  allowedTools: string[]

  /** Retry configuration */
  retry: {
    enabled: boolean
    maxAttempts: number
    delayMs: number
    backoffMultiplier: number
  }

  /** Source file path */
  sourcePath: string
}

/**
 * Frontmatter schema
 */
interface ScheduleFrontmatter {
  name?: string
  type?: 'recurring' | 'once'
  execution?: 'agent' | 'function'
  function?: string
  config?: Record<string, unknown>
  cron?: string
  run_at?: string
  timezone?: string
  enabled?: boolean
  allowed_tools?: string[]
  thread_title_template?: string
  retry?: {
    enabled?: boolean
    max_attempts?: number
    delay_ms?: number
    backoff_multiplier?: number
  }
}

/**
 * Parse frontmatter and content from markdown file
 */
function parseFrontmatter(content: string): { frontmatter: ScheduleFrontmatter; body: string } {
  const frontmatterRegex = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/
  const match = content.match(frontmatterRegex)

  if (!match) {
    // No frontmatter, entire content is body
    return { frontmatter: {}, body: content }
  }

  const yamlContent = match[1]
  const body = match[2] ?? ''

  try {
    const frontmatter = parseYaml(yamlContent ?? '') as ScheduleFrontmatter
    // Ensure frontmatter is an object (yaml can parse to null for empty/invalid content)
    if (!frontmatter || typeof frontmatter !== 'object') {
      return { frontmatter: {}, body: (body ?? '').trim() }
    }
    return { frontmatter, body: (body ?? '').trim() }
  } catch (error) {
    throw new Error(`Failed to parse frontmatter: ${error}`)
  }
}

/**
 * Parse a single schedule file
 */
export async function parseScheduleFile(filePath: string): Promise<ScheduleFile> {
  const content = await readFile(filePath, 'utf-8')
  const { frontmatter, body } = parseFrontmatter(content)

  const key = basename(filePath, '.md')
  const name = frontmatter.name || key.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())

  // Determine execution type (defaults to 'agent' for backward compatibility)
  const execution = frontmatter.execution || 'agent'

  // Validate execution-specific requirements
  if (execution === 'function') {
    if (!frontmatter.function) {
      throw new Error(`Schedule ${key}: function schedules require 'function' in frontmatter`)
    }
  } else if (execution === 'agent') {
    if (!body.trim()) {
      throw new Error(`Schedule ${key}: agent schedules require prompt content (markdown body)`)
    }
  }

  // Validate timing requirements
  const hasCron = !!frontmatter.cron
  const hasRunAt = !!frontmatter.run_at

  if (!hasCron && !hasRunAt) {
    throw new Error(`Schedule ${key}: requires either 'cron' or 'run_at' in frontmatter`)
  }
  if (hasCron && hasRunAt) {
    throw new Error(`Schedule ${key}: cannot have both 'cron' and 'run_at' in frontmatter`)
  }

  // Determine type based on timing
  const type = frontmatter.type || (hasCron ? 'recurring' : 'once')

  return {
    key,
    name,
    type,
    execution,
    function: frontmatter.function,
    config: frontmatter.config,
    cron: frontmatter.cron,
    runAt: frontmatter.run_at ? new Date(frontmatter.run_at) : undefined,
    timezone: frontmatter.timezone || 'America/New_York',
    enabled: frontmatter.enabled ?? true,
    prompt: body,
    threadTitleTemplate: frontmatter.thread_title_template,
    allowedTools: frontmatter.allowed_tools || [],
    retry: {
      enabled: frontmatter.retry?.enabled ?? false,
      maxAttempts: frontmatter.retry?.max_attempts ?? 3,
      delayMs: frontmatter.retry?.delay_ms ?? 60000,
      backoffMultiplier: frontmatter.retry?.backoff_multiplier ?? 2.0,
    },
    sourcePath: filePath,
  }
}

/**
 * Load all schedule files from a directory
 */
export async function loadScheduleFiles(schedulesDir: string): Promise<ScheduleFile[]> {
  if (!existsSync(schedulesDir)) {
    return []
  }

  const files = readdirSync(schedulesDir).filter((f) => f.endsWith('.md'))
  const schedules: ScheduleFile[] = []

  for (const file of files) {
    const filePath = join(schedulesDir, file)

    // Skip directories
    if (statSync(filePath).isDirectory()) {
      continue
    }

    try {
      const schedule = await parseScheduleFile(filePath)
      schedules.push(schedule)
    } catch (error) {
      console.error(`[loader] Failed to parse schedule file ${file}:`, error)
      // Continue with other files
    }
  }

  return schedules
}

/**
 * Default schedules directory path
 *
 * Looks for .remy/schedules/ relative to the current working directory
 */
export function getDefaultSchedulesDir(): string {
  return join(process.cwd(), '.remy', 'schedules')
}

/**
 * Ensure schedules directory exists
 */
export async function ensureSchedulesDir(schedulesDir?: string): Promise<string> {
  const dir = schedulesDir || getDefaultSchedulesDir()
  const parentDir = dirname(dir)

  // Create .remy directory if needed
  if (!existsSync(parentDir)) {
    await mkdir(parentDir, { recursive: true })
  }

  // Create schedules directory if needed
  if (!existsSync(dir)) {
    await mkdir(dir, { recursive: true })
  }

  return dir
}
