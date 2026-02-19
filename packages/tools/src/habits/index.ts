/**
 * Habits Plugin
 *
 * Provides tools for querying and logging habit entries.
 * Follows the same query-injection pattern as TasksPlugin so callers
 * provide the actual DB functions — keeping this package free of DB deps.
 *
 * Tools:
 *   habit_list   — list habits with their entry status for a given date
 *   habit_log    — create/update a habit entry (supports boolean & numeric)
 */

import type { ToolDefinition, ToolPlugin, ToolResult } from '@remy/core/types'

// ─── Public query interface (injected by the host, e.g. CLI db-tools) ──────

export interface HabitRow {
  id: string
  name: string
  description: string | null
  tracking_type: string       // 'boolean' | 'numeric'
  target_value: number | null
  unit: string | null
  enabled: boolean
  frequency_type: string      // 'daily' | 'times_per_period'
  frequency_count: number | null
  frequency_period: string | null
}

export interface HabitEntryRow {
  id: string
  habit_id: string
  date: string        // YYYY-MM-DD
  completed: boolean
  value: number | null
  notes: string | null
  status: string | null  // 'done' | 'skip' | null
}

export interface HabitQueries {
  listHabits: (enabledOnly?: boolean) => Promise<HabitRow[]>
  getEntry: (habitId: string, date: string) => Promise<HabitEntryRow | null>
  listEntries: (date: string) => Promise<HabitEntryRow[]>
  upsertEntry: (entry: {
    habitId: string
    date: string
    completed: boolean
    value?: number | null
    notes?: string | null
    status?: string | null
  }) => Promise<HabitEntryRow>
  createHabit: (input: {
    name: string
    description?: string
    trackingType?: 'boolean' | 'numeric'
    targetValue?: number
    unit?: string
    frequencyType?: string
  }) => Promise<HabitRow>
}

// ─── Arg types ──────────────────────────────────────────────────────────────

interface HabitListArgs {
  date?: string         // YYYY-MM-DD, defaults to today (local)
  enabled_only?: boolean
}

interface HabitLogArgs {
  habit_id: string
  date?: string         // YYYY-MM-DD, defaults to today (local)
  completed?: boolean
  value?: number        // for numeric habits (e.g. sleep hours, step count)
  notes?: string
  status?: 'done' | 'skip'
}

interface HabitCreateArgs {
  name: string
  description?: string
  tracking_type?: 'boolean' | 'numeric'
  target_value?: number
  unit?: string
  frequency?: 'daily' | 'weekly'
}

// ─── Helpers ────────────────────────────────────────────────────────────────

function todayLocalDate(): string {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function ok(data: unknown): ToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] }
}

function err(msg: string): ToolResult {
  return { content: [{ type: 'text', text: `Error: ${msg}` }], isError: true }
}

// ─── Plugin ─────────────────────────────────────────────────────────────────

export class HabitsPlugin implements ToolPlugin {
  namespace = 'habit'
  private queries: HabitQueries | null = null

  tools: ToolDefinition[] = [
    {
      name: 'habit_list',
      description:
        'List all habits with their completion status for a given date (defaults to today). ' +
        'Returns each habit with id, name, tracking type, target, and whether it was completed.',
      inputSchema: {
        type: 'object',
        properties: {
          date: {
            type: 'string',
            description: 'Date in YYYY-MM-DD format (defaults to today in local timezone)',
          },
          enabled_only: {
            type: 'boolean',
            description: 'Only return enabled habits (default: true)',
          },
        },
      },
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    {
      name: 'habit_log',
      description:
        'Record or update a habit entry for a specific date. ' +
        'Use completed=true/false for boolean habits, or status="done"/"skip". ' +
        'For numeric habits also pass value (e.g. sleep hours, step count). ' +
        'Idempotent — calling again updates the existing entry.',
      inputSchema: {
        type: 'object',
        properties: {
          habit_id: { type: 'string', description: 'ID of the habit to log' },
          date: {
            type: 'string',
            description: 'Date in YYYY-MM-DD format (defaults to today)',
          },
          completed: {
            type: 'boolean',
            description: 'Whether the habit was completed (can be derived from status)',
          },
          value: {
            type: 'number',
            description: 'Numeric value for numeric habits (e.g. 7.5 for hours slept)',
          },
          notes: { type: 'string', description: 'Optional notes about this entry' },
          status: {
            type: 'string',
            enum: ['done', 'skip'],
            description: 'Entry status: "done" = completed, "skip" = intentionally skipped. When provided, completed is derived automatically.',
          },
        },
        required: ['habit_id'],
      },
      annotations: { readOnlyHint: false, idempotentHint: true },
    },
    {
      name: 'habit_create',
      description:
        'Create a new habit. Use tracking_type="numeric" with a unit and target_value ' +
        'for measurable habits like sleep or steps.',
      inputSchema: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Habit name (e.g. "Sleep 7+ hours")' },
          description: { type: 'string', description: 'Optional description' },
          tracking_type: {
            type: 'string',
            enum: ['boolean', 'numeric'],
            description: 'boolean = did/didn\'t; numeric = measured value (default: boolean)',
          },
          target_value: {
            type: 'number',
            description: 'Target value for numeric habits (e.g. 7 for 7 hours sleep)',
          },
          unit: {
            type: 'string',
            description: 'Unit for numeric habits (e.g. "hours", "steps", "minutes")',
          },
          frequency: {
            type: 'string',
            enum: ['daily', 'weekly'],
            description: 'How often the habit should occur (default: daily)',
          },
        },
        required: ['name'],
      },
      annotations: { readOnlyHint: false, idempotentHint: false },
    },
  ]

  async init(config: unknown): Promise<void> {
    const c = config as { queries: HabitQueries }
    if (!c?.queries) throw new Error('HabitsPlugin requires config.queries')
    this.queries = c.queries
  }

  async execute(toolName: string, args: unknown): Promise<ToolResult> {
    if (!this.queries) return err('Plugin not initialized')

    switch (toolName) {
      case 'habit_list':   return this.listHabits(args as HabitListArgs)
      case 'habit_log':    return this.logHabit(args as HabitLogArgs)
      case 'habit_create': return this.createHabit(args as HabitCreateArgs)
      default:             return err(`Unknown tool: ${toolName}`)
    }
  }

  async destroy(): Promise<void> {
    this.queries = null
  }

  // ─── Handlers ─────────────────────────────────────────────────────────────

  private async listHabits(args: HabitListArgs): Promise<ToolResult> {
    const date = args.date ?? todayLocalDate()
    const enabledOnly = args.enabled_only ?? true

    const [habits, entries] = await Promise.all([
      this.queries!.listHabits(enabledOnly),
      this.queries!.listEntries(date),
    ])

    const entryByHabitId = new Map(entries.map((e) => [e.habit_id, e]))

    const rows = habits.map((h) => {
      const entry = entryByHabitId.get(h.id)
      return {
        id: h.id,
        name: h.name,
        description: h.description,
        tracking_type: h.tracking_type,
        target_value: h.target_value,
        unit: h.unit,
        frequency: h.frequency_type,
        completed: entry?.completed ?? false,
        value: entry?.value ?? null,
        notes: entry?.notes ?? null,
        logged: !!entry,
      }
    })

    const completed = rows.filter((r) => r.completed).length
    return ok({ date, total: rows.length, completed, pending: rows.length - completed, habits: rows })
  }

  private async logHabit(args: HabitLogArgs): Promise<ToolResult> {
    if (!args.habit_id) return err('habit_id is required')
    const date = args.date ?? todayLocalDate()

    // Derive completed from status if not explicitly provided
    let completed = args.completed
    if (completed === undefined) {
      if (args.status === 'done') completed = true
      else if (args.status === 'skip') completed = false
      else completed = false
    }

    const entry = await this.queries!.upsertEntry({
      habitId: args.habit_id,
      date,
      completed,
      value: args.value ?? null,
      notes: args.notes ?? null,
      status: args.status ?? null,
    })

    return ok({ success: true, entry })
  }

  private async createHabit(args: HabitCreateArgs): Promise<ToolResult> {
    const habit = await this.queries!.createHabit({
      name: args.name,
      description: args.description,
      trackingType: args.tracking_type ?? 'boolean',
      targetValue: args.target_value,
      unit: args.unit,
      frequencyType: args.frequency ?? 'daily',
    })
    return ok({ success: true, habit })
  }
}

export default HabitsPlugin
