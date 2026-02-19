import type { ToolDefinition, ToolPlugin, ToolResult } from '@remy/core/types'
import { TasksPlugin, HabitsPlugin } from '@remy/tools'
import { and, eq } from 'drizzle-orm'
import { getDb } from '../db'
import { tasks, threads, habits, habitEntries } from '@remy/db/schema'

interface TaskRow {
  id: string
  title: string
  description?: string | null
  status?: string | null
  priority?: number | null
  due_at?: string | null
  scheduled_at?: string | null
  project?: string | null
  tags?: unknown
  source?: string | null
  agent_actionable?: number | null
  created_at?: string | null
  updated_at?: string | null
  completed_at?: string | null
}

type TaskFilters = {
  status?: 'inbox' | 'todo' | 'in_progress' | 'done' | 'cancelled' | 'active'
  quadrant?: 'do' | 'schedule' | 'delegate' | 'drop'
  due?: 'today' | 'overdue' | 'week' | 'upcoming' | 'none'
  project?: string
  tag?: string
  source?: string
  limit?: number
}

type TaskInput = {
  id?: string
  title?: string
  description?: string
  status?: string
  priority?: number
  dueAt?: Date | null
  scheduledAt?: Date | null
  project?: string | null
  tags?: string[]
  source?: string
  agentActionable?: boolean
}

function parseTags(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.filter((tag) => typeof tag === 'string') as string[]
  }
  return []
}

function normalizeTask(row: TaskRow) {
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? null,
    status: row.status ?? 'inbox',
    priority: row.priority ?? 0,
    dueAt: row.due_at ? new Date(row.due_at) : null,
    scheduledAt: row.scheduled_at ? new Date(row.scheduled_at) : null,
    project: row.project ?? null,
    tags: parseTags(row.tags),
    source: row.source ?? 'agent',
    agentActionable: row.agent_actionable === 1,
    createdAt: row.created_at ? new Date(row.created_at) : new Date(),
    updatedAt: row.updated_at ? new Date(row.updated_at) : new Date(),
    completedAt: row.completed_at ? new Date(row.completed_at) : null,
  }
}

function isUrgent(dueAt: Date | null, now: Date): boolean {
  if (!dueAt) return false
  const inTwoDays = new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000)
  return dueAt <= inTwoDays
}

function matchesQuadrant(
  quadrant: TaskFilters['quadrant'],
  priority: number,
  dueAt: Date | null,
  now: Date
): boolean {
  if (!quadrant) return true
  const important = priority >= 2
  const urgent = isUrgent(dueAt, now)
  if (quadrant === 'do') return important && urgent
  if (quadrant === 'schedule') return important && !urgent
  if (quadrant === 'delegate') return !important && urgent
  return !important && !urgent
}

function matchesDueFilter(due: TaskFilters['due'], dueAt: Date | null, now: Date): boolean {
  if (!due) return true
  if (due === 'none') return !dueAt
  if (!dueAt) return false

  const startOfToday = new Date(now)
  startOfToday.setHours(0, 0, 0, 0)
  const endOfToday = new Date(now)
  endOfToday.setHours(23, 59, 59, 999)
  const weekAhead = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)

  if (due === 'today') return dueAt >= startOfToday && dueAt <= endOfToday
  if (due === 'overdue') return dueAt < startOfToday
  if (due === 'week') return dueAt >= startOfToday && dueAt <= weekAhead
  return dueAt > weekAhead
}

function matchesStatus(status: TaskFilters['status'], taskStatus: string | null): boolean {
  if (!status) return true
  const normalized = taskStatus ?? 'inbox'
  if (status === 'active') {
    return normalized !== 'done' && normalized !== 'cancelled'
  }
  return normalized === status
}

async function listTasks(filters: TaskFilters) {
  const db = getDb()
  const rows = (await db.select().from(tasks)) as TaskRow[]
  const now = new Date()
  const limit = filters.limit ?? 20

  const filtered = rows
    .map(normalizeTask)
    .filter((task) => matchesStatus(filters.status, task.status))
    .filter((task) => (filters.project ? task.project === filters.project : true))
    .filter((task) => (filters.tag ? task.tags.includes(filters.tag) : true))
    .filter((task) => (filters.source ? task.source === filters.source : true))
    .filter((task) => matchesDueFilter(filters.due, task.dueAt, now))
    .filter((task) => matchesQuadrant(filters.quadrant, task.priority, task.dueAt, now))
    .slice(0, limit)

  return filtered
}

async function createTask(input: TaskInput) {
  const db = getDb()
  const now = new Date()
  const id = input.id ?? crypto.randomUUID()
  const row = {
    id,
    source: input.source ?? 'agent',
    title: input.title ?? '',
    description: input.description ?? null,
    status: input.status ?? 'inbox',
    priority: input.priority ?? 0,
    due_at: input.dueAt ? input.dueAt.toISOString() : null,
    scheduled_at: input.scheduledAt ? input.scheduledAt.toISOString() : null,
    project: input.project ?? null,
    tags: input.tags ?? [],
    agent_actionable: input.agentActionable ? 1 : 0,
    created_at: now.toISOString(),
    updated_at: now.toISOString(),
  }

  await db.insert(tasks).values(row)

  return normalizeTask(row)
}

async function updateTask(id: string, input: TaskInput) {
  const db = getDb()
  const now = new Date()
  const [existing] = (await db.select().from(tasks).where(eq(tasks.id, id)).limit(1)) as TaskRow[]
  if (!existing) return null

  const update = {
    title: input.title ?? undefined,
    description: input.description ?? undefined,
    status: input.status ?? undefined,
    priority: input.priority ?? undefined,
    due_at: input.dueAt === null ? null : input.dueAt ? input.dueAt.toISOString() : undefined,
    scheduled_at:
      input.scheduledAt === null
        ? null
        : input.scheduledAt
          ? input.scheduledAt.toISOString()
          : undefined,
    project: input.project === null ? null : (input.project ?? undefined),
    tags: input.tags ?? undefined,
    agent_actionable:
      input.agentActionable === undefined ? undefined : input.agentActionable ? 1 : 0,
    updated_at: now.toISOString(),
  }

  await db.update(tasks).set(update).where(eq(tasks.id, id))
  const [updated] = (await db.select().from(tasks).where(eq(tasks.id, id)).limit(1)) as TaskRow[]
  return updated ? normalizeTask(updated) : null
}

async function getTask(id: string) {
  const db = getDb()
  const [row] = (await db.select().from(tasks).where(eq(tasks.id, id)).limit(1)) as TaskRow[]
  return row ? normalizeTask(row) : null
}

class ThreadDbPlugin implements ToolPlugin {
  namespace = 'thread'
  tools: ToolDefinition[] = [
    {
      name: 'request_user_input',
      description:
        'Request user input and set thread to waiting state. If threadId is omitted, the hub may inject it.',
      inputSchema: {
        type: 'object',
        properties: {
          threadId: { type: 'string', description: 'Thread ID to update' },
          reason: { type: 'string', description: 'Reason for waiting' },
          questions: { type: 'array', items: { type: 'string' } },
        },
        required: ['reason'],
      },
      annotations: {
        destructiveHint: false,
        idempotentHint: true,
      },
    },
  ]

  async execute(toolName: string, args: unknown): Promise<ToolResult> {
    if (toolName !== 'request_user_input') {
      throw new Error(`Unknown tool: ${toolName}`)
    }

    if (!args || typeof args !== 'object') {
      throw new Error('Invalid arguments')
    }

    const payload = args as { threadId?: string; reason?: string; questions?: string[] }
    const threadId = payload.threadId
    const reason = payload.reason

    if (!threadId) {
      throw new Error('threadId is required for thread_request_user_input')
    }
    if (!reason) {
      throw new Error('reason is required for thread_request_user_input')
    }

    let fullReason = reason
    if (payload.questions && payload.questions.length > 0) {
      fullReason = `${reason}\n\nQuestions:\n${payload.questions
        .map((q, i) => `${i + 1}. ${q}`)
        .join('\n')}`
    }

    const db = getDb()
    const [thread] = await db.select().from(threads).where(eq(threads.id, threadId)).limit(1)
    if (!thread) {
      throw new Error(`Thread ${threadId} not found`)
    }

    await db
      .update(threads)
      .set({
        status: 'waiting',
        waiting_reason: fullReason,
        waiting_type: 'question',
        waiting_since: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .where(eq(threads.id, threadId))

    return {
      success: true,
      threadId,
      waitingType: 'question',
      reason: fullReason,
    }
  }
}

// ─── Habit DB functions ───────────────────────────────────────────────────────

async function listHabits(enabledOnly = true) {
  const db = getDb()
  const rows = await db.select().from(habits)
  return enabledOnly ? rows.filter((h) => h.enabled) : rows
}

async function getEntry(habitId: string, date: string) {
  const db = getDb()
  const [row] = await db
    .select()
    .from(habitEntries)
    .where(and(eq(habitEntries.habit_id, habitId), eq(habitEntries.date, date)))
    .limit(1)
  return row ?? null
}

async function listEntries(date: string) {
  const db = getDb()
  return db.select().from(habitEntries).where(eq(habitEntries.date, date))
}

async function upsertEntry(input: {
  habitId: string
  date: string
  completed: boolean
  value?: number | null
  notes?: string | null
  status?: string | null
}) {
  const db = getDb()
  const existing = await getEntry(input.habitId, input.date)
  const id = existing?.id ?? crypto.randomUUID()
  const now = new Date().toISOString()

  if (existing) {
    await db
      .update(habitEntries)
      .set({
        completed: input.completed,
        value: input.value ?? null,
        notes: input.notes ?? null,
        status: input.status ?? null,
      })
      .where(eq(habitEntries.id, existing.id))
  } else {
    await db.insert(habitEntries).values({
      id,
      habit_id: input.habitId,
      date: input.date,
      completed: input.completed,
      value: input.value ?? null,
      notes: input.notes ?? null,
      status: input.status ?? null,
      created_at: now,
    })
  }
  return getEntry(input.habitId, input.date)
}

async function createHabitRecord(input: {
  name: string
  description?: string
  trackingType?: string
  targetValue?: number
  unit?: string
  frequencyType?: string
}) {
  const db = getDb()
  const id = `habit_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`
  const now = new Date().toISOString()
  const row = {
    id,
    name: input.name,
    description: input.description ?? null,
    tracking_type: input.trackingType ?? 'boolean',
    target_value: input.targetValue ?? null,
    unit: input.unit ?? null,
    frequency_type: input.frequencyType ?? 'daily',
    frequency_count: null as number | null,
    frequency_period: null as string | null,
    enabled: true,
    sort_order: null as string | null,
    goal_id: null as string | null,
    color: null as string | null,
    icon: null as string | null,
    created_at: now,
    updated_at: now,
  }
  await db.insert(habits).values(row)
  return row
}

// ─── createDbTools ────────────────────────────────────────────────────────────

export async function createDbTools() {
  const tasksPlugin = new TasksPlugin()
  await tasksPlugin.init({
    queries: {
      listTasks,
      createTask,
      updateTask,
      getTask,
    },
  })

  const habitsPlugin = new HabitsPlugin()
  await habitsPlugin.init({
    queries: {
      listHabits,
      getEntry,
      listEntries,
      upsertEntry,
      createHabit: createHabitRecord,
    },
  })

  const threadPlugin = new ThreadDbPlugin()

  return {
    plugins: [tasksPlugin, habitsPlugin, threadPlugin],
    summary: [
      `   ├─ tasks (${tasksPlugin.tools.length} tools) [db]`,
      `   ├─ habits (${habitsPlugin.tools.length} tools) [db]`,
      `   ├─ thread (${threadPlugin.tools.length} tools) [db]`,
    ],
  }
}
