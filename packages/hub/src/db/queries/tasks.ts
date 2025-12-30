/**
 * Database queries for tasks
 *
 * Implements CRUD operations with outbox pattern for reliable event publication.
 */

import type { CreateTaskInput, Task, TaskStatus, UpdateTaskInput } from '@remy/core/types'
import { stateSchema } from '@remy/core/state/schema'
import { and, eq, gte, isNotNull, isNull, lt, ne } from 'drizzle-orm'
import type { HubDatabase } from '../drizzle-client'
import { outbox, tasks } from '../drizzle-schema'

/**
 * Database row type for tasks (snake_case)
 * Drizzle stores dates as ISO strings in SQLite text columns
 */
interface TaskRow {
  id: string
  source: string
  source_id: string | null
  title: string
  description: string | null
  status: string
  priority: number | null
  due_at: string | null
  scheduled_at: string | null
  project: string | null
  tags: string | null // JSON array
  obsidian_file: string | null
  obsidian_line: number | null
  obsidian_checksum: string | null
  obsidian_synced_at: string | null
  thread_id: string | null
  agent_actionable: number | null // SQLite boolean (0 or 1)
  completed_at: string | null
  created_at: string
  updated_at: string
}

/**
 * Convert database row to Task type
 */
function rowToTask(row: TaskRow): Task {
  return {
    id: row.id,
    source: row.source as Task['source'],
    sourceId: row.source_id,
    title: row.title,
    description: row.description,
    status: row.status as TaskStatus,
    priority: row.priority ?? 0,
    dueAt: row.due_at ? new Date(row.due_at) : null,
    scheduledAt: row.scheduled_at ? new Date(row.scheduled_at) : null,
    project: row.project,
    tags: row.tags ? JSON.parse(row.tags) : [],
    obsidianFile: row.obsidian_file,
    obsidianLine: row.obsidian_line,
    obsidianChecksum: row.obsidian_checksum,
    obsidianSyncedAt: row.obsidian_synced_at ? new Date(row.obsidian_synced_at) : null,
    threadId: row.thread_id,
    agentActionable: row.agent_actionable === 1,
    completedAt: row.completed_at ? new Date(row.completed_at) : null,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  }
}

/**
 * Generate a unique task ID
 * Uses crypto.randomUUID() for simplicity (alternatives: nanoid, ulid)
 */
function generateTaskId(): string {
  // Simple UUID-based ID generation
  return `task_${crypto.randomUUID().replace(/-/g, '').slice(0, 21)}`
}

/**
 * NOTE: These functions use a global db instance (set by setTasksDatabase).
 * TODO: Update all callers to pass db instance explicitly.
 */

let _globalDb: HubDatabase | null = null

/**
 * Set the database instance.
 */
export function setTasksDatabase(db: HubDatabase): void {
  _globalDb = db
}

function getDb(): HubDatabase {
  if (!_globalDb) {
    throw new Error('Database not initialized. Call setTasksDatabase() first.')
  }
  return _globalDb
}

/**
 * Create a new task
 *
 * Uses transactional outbox pattern to ensure reliable event publication.
 */
export async function createTask(input: CreateTaskInput): Promise<Task> {
  const db = getDb()
  const id = input.id || generateTaskId()
  const now = new Date().toISOString()

  const taskData = {
    id,
    source: input.source ?? 'web',
    source_id: input.sourceId ?? null,
    title: input.title,
    description: input.description ?? null,
    status: input.status ?? 'inbox',
    priority: input.priority ?? 0,
    due_at: input.dueAt?.toISOString() ?? null,
    scheduled_at: input.scheduledAt?.toISOString() ?? null,
    project: input.project ?? null,
    tags: input.tags ? JSON.stringify(input.tags) : null,
    obsidian_file: input.obsidianFile ?? null,
    obsidian_line: input.obsidianLine ?? null,
    obsidian_checksum: input.obsidianChecksum ?? null,
    obsidian_synced_at: input.obsidianSyncedAt?.toISOString() ?? null,
    thread_id: input.threadId ?? null,
    agent_actionable: input.agentActionable ? 1 : 0,
    completed_at: null,
    created_at: now,
    updated_at: now,
  }

  // Transaction: insert task + outbox event
  const result = db.transaction((tx) => {
    // Insert task
    tx.insert(tasks).values(taskData).run()

    // Create State Protocol event using the schema helpers
    const event = stateSchema.tasks.insert({
      value: taskData as any,
    })

    // Insert outbox event
    tx.insert(outbox)
      .values({
        stream_name: 'state:default',
        event_json: JSON.stringify(event),
      })
      .run()

    return taskData
  })

  return rowToTask(result)
}

/**
 * Get a task by ID
 */
export function getTask(id: string): Task | null {
  const db = getDb()
  const row = db.select().from(tasks).where(eq(tasks.id, id)).get()
  return row ? rowToTask(row) : null
}

/**
 * Update a task
 *
 * Uses transactional outbox pattern to ensure reliable event publication.
 * Automatically sets completed_at when status changes to 'done'.
 */
export async function updateTask(id: string, input: UpdateTaskInput): Promise<Task | null> {
  const db = getDb()

  if (Object.keys(input).length === 0) {
    // No updates, just return the existing task
    return getTask(id)
  }

  const now = new Date().toISOString()

  // Transaction: update task + outbox event
  const result = db.transaction((tx) => {
    // Get current task
    const current = tx.select().from(tasks).where(eq(tasks.id, id)).get()
    if (!current) {
      return null
    }

    // Build update object
    const updates: Partial<TaskRow> = {
      updated_at: now,
    }

    if (input.title !== undefined) updates.title = input.title
    if (input.description !== undefined) updates.description = input.description
    if (input.status !== undefined) updates.status = input.status
    if (input.priority !== undefined) updates.priority = input.priority
    if (input.dueAt !== undefined) updates.due_at = input.dueAt?.toISOString() ?? null
    if (input.scheduledAt !== undefined)
      updates.scheduled_at = input.scheduledAt?.toISOString() ?? null
    if (input.project !== undefined) updates.project = input.project
    if (input.tags !== undefined) updates.tags = input.tags ? JSON.stringify(input.tags) : null
    if (input.obsidianFile !== undefined) updates.obsidian_file = input.obsidianFile
    if (input.obsidianLine !== undefined) updates.obsidian_line = input.obsidianLine
    if (input.obsidianChecksum !== undefined) updates.obsidian_checksum = input.obsidianChecksum
    if (input.obsidianSyncedAt !== undefined) {
      updates.obsidian_synced_at = input.obsidianSyncedAt?.toISOString() ?? null
    }
    if (input.threadId !== undefined) updates.thread_id = input.threadId
    if (input.agentActionable !== undefined)
      updates.agent_actionable = input.agentActionable ? 1 : 0

    // Handle completed_at based on status changes
    // When status is set to 'done', mark as completed
    // When status changes away from 'done', clear completed_at
    if (input.status !== undefined) {
      if (input.status === 'done') {
        updates.completed_at = now
      } else if (current.status === 'done') {
        // Changing away from done - clear completed_at
        updates.completed_at = null
      }
    }

    // Update task
    tx.update(tasks).set(updates).where(eq(tasks.id, id)).run()

    // Get updated task
    const updated = tx.select().from(tasks).where(eq(tasks.id, id)).get()
    if (!updated) {
      throw new Error('Failed to retrieve updated task')
    }

    // Create State Protocol event
    const event = stateSchema.tasks.update({
      value: updated as any,
      oldValue: current as any,
    })

    // Insert outbox event
    tx.insert(outbox)
      .values({
        stream_name: 'state:default',
        event_json: JSON.stringify(event),
      })
      .run()

    return updated
  })

  return result ? rowToTask(result) : null
}

/**
 * Delete a task
 *
 * Uses transactional outbox pattern to ensure reliable event publication.
 */
export async function deleteTask(id: string): Promise<boolean> {
  const db = getDb()

  // Transaction: delete task + outbox event
  const result = db.transaction((tx) => {
    // Get current task
    const current = tx.select().from(tasks).where(eq(tasks.id, id)).get()
    if (!current) {
      return false
    }

    // Delete task
    tx.delete(tasks).where(eq(tasks.id, id)).run()

    // Create State Protocol event
    const event = stateSchema.tasks.delete({
      oldValue: current as any,
    })

    // Insert outbox event
    tx.insert(outbox)
      .values({
        stream_name: 'state:default',
        event_json: JSON.stringify(event),
      })
      .run()

    return true
  })

  return result
}

/**
 * Task filter options for listTasks
 */
export interface TaskFilters {
  status?: TaskStatus | 'active' // 'active' = not done/cancelled
  quadrant?: 'do' | 'schedule' | 'delegate' | 'drop'
  due?: 'today' | 'overdue' | 'week' | 'upcoming' | 'none'
  project?: string
  tag?: string
  source?: Task['source']
  limit?: number
}

/**
 * List tasks with filters
 */
export function listTasks(filters: TaskFilters = {}): Task[] {
  const db = getDb()

  const conditions = []

  // Status filter
  if (filters.status === 'active') {
    conditions.push(and(ne(tasks.status, 'done'), ne(tasks.status, 'cancelled')))
  } else if (filters.status) {
    conditions.push(eq(tasks.status, filters.status))
  }

  // Due date filter
  if (filters.due) {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const todayStr = today.toISOString()

    switch (filters.due) {
      case 'overdue':
        conditions.push(and(isNotNull(tasks.due_at), lt(tasks.due_at, todayStr)))
        break
      case 'today': {
        const tomorrow = new Date(today)
        tomorrow.setDate(tomorrow.getDate() + 1)
        conditions.push(and(gte(tasks.due_at, todayStr), lt(tasks.due_at, tomorrow.toISOString())))
        break
      }
      case 'week': {
        const nextWeek = new Date(today)
        nextWeek.setDate(nextWeek.getDate() + 7)
        conditions.push(and(gte(tasks.due_at, todayStr), lt(tasks.due_at, nextWeek.toISOString())))
        break
      }
      case 'upcoming':
        conditions.push(and(isNotNull(tasks.due_at), gte(tasks.due_at, todayStr)))
        break
      case 'none':
        conditions.push(isNull(tasks.due_at))
        break
    }
  }

  // Project filter
  if (filters.project) {
    conditions.push(eq(tasks.project, filters.project))
  }

  // Source filter
  if (filters.source) {
    conditions.push(eq(tasks.source, filters.source))
  }

  // Tag filter (requires JSON query)
  if (filters.tag) {
    // For SQLite, we need to use LIKE to search in JSON array
    // This is a simple approach - for more robust JSON querying consider json_each
    conditions.push(isNotNull(tasks.tags))
  }

  // Quadrant filter (needs runtime filtering - see getTodayView for pattern)
  // Quadrants require calculating urgency at query time

  const rows =
    conditions.length > 0
      ? db
          .select()
          .from(tasks)
          .where(and(...conditions))
          .limit(filters.limit ?? 100)
          .all()
      : db
          .select()
          .from(tasks)
          .limit(filters.limit ?? 100)
          .all()

  let results = rows.map(rowToTask)

  // Post-process filters that can't be done in SQL
  if (filters.tag) {
    results = results.filter((task) => task.tags.includes(filters.tag!))
  }

  if (filters.quadrant) {
    const urgencyThresholdDays = 3
    results = results.filter((task) => {
      const quadrant = deriveQuadrant(task, urgencyThresholdDays)
      return quadrant === filters.quadrant
    })
  }

  return results
}

/**
 * Get today's tasks + overdue (for digest/UI)
 */
export function getTodayView(): {
  overdue: Task[]
  today: Task[]
  highPriorityNoDate: Task[]
} {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const tomorrow = new Date(today)
  tomorrow.setDate(tomorrow.getDate() + 1)

  const allActive = listTasks({ status: 'active' })

  return {
    overdue: allActive.filter((t) => t.dueAt && new Date(t.dueAt) < today),
    today: allActive.filter(
      (t) => t.dueAt && new Date(t.dueAt) >= today && new Date(t.dueAt) < tomorrow
    ),
    highPriorityNoDate: allActive.filter((t) => t.priority >= 2 && !t.dueAt),
  }
}

/**
 * Derive Eisenhower quadrant for a task
 *
 * @param task - The task to evaluate
 * @param urgencyThresholdDays - Days until due date to consider urgent (default: 3)
 * @returns Quadrant: 'do' | 'schedule' | 'delegate' | 'drop'
 */
export function deriveQuadrant(
  task: Task,
  urgencyThresholdDays = 3
): 'do' | 'schedule' | 'delegate' | 'drop' {
  // Important: priority >= 2 (medium or high)
  const important = task.priority >= 2

  // Urgent: due within urgencyThresholdDays
  let urgent = false
  if (task.dueAt) {
    const now = new Date()
    const dueDate = new Date(task.dueAt)
    const daysUntilDue = (dueDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)
    urgent = daysUntilDue <= urgencyThresholdDays
  }

  // Quadrant logic
  if (important && urgent) return 'do' // Q1: Important & Urgent
  if (important && !urgent) return 'schedule' // Q2: Important & Not Urgent
  if (!important && urgent) return 'delegate' // Q3: Not Important & Urgent
  return 'drop' // Q4: Not Important & Not Urgent
}
