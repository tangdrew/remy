/**
 * Database queries for tasks
 *
 * Implements CRUD operations with outbox pattern for reliable event publication.
 */

import type {
  CreateTaskInput,
  ReorderTaskInput,
  Task,
  TaskStatus,
  UpdateTaskInput,
} from '@remy/core/types'
import { generateInitialSortOrder, generateSortOrder } from '@remy/core/utils/sort-order'
import { and, asc, desc, eq, gt, gte, isNotNull, isNull, lt, ne } from 'drizzle-orm'
import type { HubDatabase } from '../drizzle-client'
import { tasks } from '../drizzle-schema'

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
  tags: unknown // jsonb column returns unknown in Postgres
  obsidian_file: string | null
  obsidian_line: number | null
  obsidian_checksum: string | null
  obsidian_synced_at: string | null
  thread_id: string | null
  agent_actionable: number | null // SQLite boolean (0 or 1)
  sort_order: string | null // Fractional index for manual sorting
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
    tags: (row.tags as string[]) || [], // jsonb is already parsed by Postgres driver
    obsidianFile: row.obsidian_file,
    obsidianLine: row.obsidian_line,
    obsidianChecksum: row.obsidian_checksum,
    obsidianSyncedAt: row.obsidian_synced_at ? new Date(row.obsidian_synced_at) : null,
    threadId: row.thread_id,
    agentActionable: row.agent_actionable === 1,
    sortOrder: row.sort_order,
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
 * New tasks are prepended to the beginning of the list by default (like Linear).
 */
export async function createTask(input: CreateTaskInput): Promise<Task> {
  const db = getDb()
  const id = input.id || generateTaskId()
  const now = new Date().toISOString()

  // Generate sort_order based on position hints
  let sortOrder: string

  if (input.afterTaskId || input.beforeTaskId) {
    // Position relative to other tasks
    const [afterTask] = input.afterTaskId
      ? await db.select().from(tasks).where(eq(tasks.id, input.afterTaskId)).limit(1)
      : [null]
    const [beforeTask] = input.beforeTaskId
      ? await db.select().from(tasks).where(eq(tasks.id, input.beforeTaskId)).limit(1)
      : [null]

    sortOrder = generateSortOrder(afterTask?.sort_order ?? null, beforeTask?.sort_order ?? null)
  } else {
    // Default: prepend to beginning (like Linear)
    // Get the current first task's sort_order
    const [firstTask] = await db
      .select({ sort_order: tasks.sort_order })
      .from(tasks)
      .orderBy(asc(tasks.sort_order))
      .limit(1)

    sortOrder = generateInitialSortOrder(firstTask?.sort_order ?? null)
  }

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
    tags: input.tags ?? null, // jsonb columns accept objects directly in Postgres
    obsidian_file: input.obsidianFile ?? null,
    obsidian_line: input.obsidianLine ?? null,
    obsidian_checksum: input.obsidianChecksum ?? null,
    obsidian_synced_at: input.obsidianSyncedAt?.toISOString() ?? null,
    thread_id: input.threadId ?? null,
    agent_actionable: input.agentActionable ? 1 : 0,
    sort_order: sortOrder,
    completed_at: null,
    created_at: now,
    updated_at: now,
  }

  // Transaction: insert task + outbox event
  const result = await db.transaction(async (tx) => {
    // Insert task
    await tx.insert(tasks).values(taskData)

    // TODO: Create State Protocol event using the schema helpers
    // Outbox pattern temporarily disabled - needs stateSchema and outbox imports
    // const event = stateSchema.tasks.insert({ value: taskData as any })
    // await tx.insert(outbox).values({ stream_name: 'state:default', event_json: JSON.stringify(event) })

    return taskData
  })

  return rowToTask(result)
}

/**
 * Get a task by ID
 */
export async function getTask(id: string): Promise<Task | null> {
  const db = getDb()
  const [row] = await db.select().from(tasks).where(eq(tasks.id, id)).limit(1)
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
    return await getTask(id)
  }

  const now = new Date().toISOString()

  // Transaction: update task + outbox event
  const result = await db.transaction(async (tx) => {
    // Get current task
    const [current] = await tx.select().from(tasks).where(eq(tasks.id, id)).limit(1)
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
    if (input.tags !== undefined) updates.tags = input.tags ?? null // jsonb columns accept objects directly in Postgres
    if (input.obsidianFile !== undefined) updates.obsidian_file = input.obsidianFile
    if (input.obsidianLine !== undefined) updates.obsidian_line = input.obsidianLine
    if (input.obsidianChecksum !== undefined) updates.obsidian_checksum = input.obsidianChecksum
    if (input.obsidianSyncedAt !== undefined) {
      updates.obsidian_synced_at = input.obsidianSyncedAt?.toISOString() ?? null
    }
    if (input.threadId !== undefined) updates.thread_id = input.threadId
    if (input.agentActionable !== undefined)
      updates.agent_actionable = input.agentActionable ? 1 : 0
    if (input.sortOrder !== undefined) updates.sort_order = input.sortOrder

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
    await tx.update(tasks).set(updates).where(eq(tasks.id, id))

    // Get updated task
    const [updated] = await tx.select().from(tasks).where(eq(tasks.id, id)).limit(1)
    if (!updated) {
      throw new Error('Failed to retrieve updated task')
    }

    // TODO: Create State Protocol event
    // Outbox pattern temporarily disabled - needs stateSchema and outbox imports
    // const event = stateSchema.tasks.update({ value: updated as any, oldValue: current as any })
    // await tx.insert(outbox).values({ stream_name: 'state:default', event_json: JSON.stringify(event) })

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
  const result = await db.transaction(async (tx) => {
    // Get current task
    const [current] = await tx.select().from(tasks).where(eq(tasks.id, id)).limit(1)
    if (!current) {
      return false
    }

    // Delete task
    await tx.delete(tasks).where(eq(tasks.id, id))

    // TODO: Create State Protocol event
    // Outbox pattern temporarily disabled - needs stateSchema and outbox imports
    // const event = stateSchema.tasks.delete({ oldValue: current as any })
    // await tx.insert(outbox).values({ stream_name: 'state:default', event_json: JSON.stringify(event) })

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
export async function listTasks(filters: TaskFilters = {}): Promise<Task[]> {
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
      ? await db
          .select()
          .from(tasks)
          .where(and(...conditions))
          .limit(filters.limit ?? 100)
      : await db
          .select()
          .from(tasks)
          .limit(filters.limit ?? 100)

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
export async function getTodayView(): Promise<{
  overdue: Task[]
  today: Task[]
  highPriorityNoDate: Task[]
}> {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const tomorrow = new Date(today)
  tomorrow.setDate(tomorrow.getDate() + 1)

  const allActive = await listTasks({ status: 'active' })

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

/**
 * Reorder a task to a new position in the manual sort order
 *
 * Uses fractional indexing to generate a new sort_order between two adjacent tasks.
 * This avoids needing to update other tasks' sort orders.
 */
export async function reorderTask(input: ReorderTaskInput): Promise<Task | null> {
  const db = getDb()
  const { taskId, afterTaskId, beforeTaskId } = input

  // Get the task to move
  const [taskToMove] = await db.select().from(tasks).where(eq(tasks.id, taskId)).limit(1)
  if (!taskToMove) {
    return null
  }

  // Get adjacent tasks' sort orders
  let afterSortOrder: string | null = null
  let beforeSortOrder: string | null = null

  if (afterTaskId) {
    const [afterTask] = await db
      .select({ sort_order: tasks.sort_order })
      .from(tasks)
      .where(eq(tasks.id, afterTaskId))
      .limit(1)
    afterSortOrder = afterTask?.sort_order ?? null
  }

  if (beforeTaskId) {
    const [beforeTask] = await db
      .select({ sort_order: tasks.sort_order })
      .from(tasks)
      .where(eq(tasks.id, beforeTaskId))
      .limit(1)
    beforeSortOrder = beforeTask?.sort_order ?? null
  }

  // Handle edge cases for beginning/end of list
  if (!afterTaskId && !beforeTaskId) {
    // No position specified - prepend to beginning
    const [firstTask] = await db
      .select({ sort_order: tasks.sort_order })
      .from(tasks)
      .where(ne(tasks.id, taskId))
      .orderBy(asc(tasks.sort_order))
      .limit(1)
    beforeSortOrder = firstTask?.sort_order ?? null
  } else if (afterTaskId && !beforeTaskId) {
    // Moving after a task, need to find what comes next
    // Need to handle case where afterSortOrder might be null
    const [nextTask] = await db
      .select({ sort_order: tasks.sort_order })
      .from(tasks)
      .where(
        and(
          ne(tasks.id, taskId),
          ne(tasks.id, afterTaskId),
          afterSortOrder ? gt(tasks.sort_order, afterSortOrder) : isNotNull(tasks.sort_order)
        )
      )
      .orderBy(asc(tasks.sort_order))
      .limit(1)
    beforeSortOrder = nextTask?.sort_order ?? null
  } else if (!afterTaskId && beforeTaskId) {
    // Moving before a task, need to find what comes before
    const [prevTask] = await db
      .select({ sort_order: tasks.sort_order })
      .from(tasks)
      .where(
        and(
          ne(tasks.id, taskId),
          ne(tasks.id, beforeTaskId),
          beforeSortOrder ? lt(tasks.sort_order, beforeSortOrder) : isNotNull(tasks.sort_order)
        )
      )
      .orderBy(desc(tasks.sort_order))
      .limit(1)
    afterSortOrder = prevTask?.sort_order ?? null
  }

  console.log(
    `[reorderTask] taskId=${taskId}, afterTaskId=${afterTaskId}, beforeTaskId=${beforeTaskId}`
  )
  console.log(`[reorderTask] afterSortOrder=${afterSortOrder}, beforeSortOrder=${beforeSortOrder}`)

  // If either adjacent task is missing sort_order, we need to backfill first
  // This handles the case where tasks were created before sort_order was added
  if ((afterTaskId && !afterSortOrder) || (beforeTaskId && !beforeSortOrder)) {
    console.log(`[reorderTask] Adjacent tasks missing sort_order, triggering backfill...`)
    // Import and run backfill (this will assign sort_order to all tasks that need it)
    const { generateNKeysBetween } = await import('fractional-indexing')

    // Get all tasks without sort_order
    const tasksWithoutSortOrder = await db
      .select({ id: tasks.id, created_at: tasks.created_at })
      .from(tasks)
      .where(isNull(tasks.sort_order))
      .orderBy(asc(tasks.created_at))

    if (tasksWithoutSortOrder.length > 0) {
      // Get the current last sort_order
      const [lastTask] = await db
        .select({ sort_order: tasks.sort_order })
        .from(tasks)
        .where(isNotNull(tasks.sort_order))
        .orderBy(desc(tasks.sort_order))
        .limit(1)

      const lastSortOrder = lastTask?.sort_order ?? null
      const sortKeys = generateNKeysBetween(lastSortOrder, null, tasksWithoutSortOrder.length)

      const now = new Date().toISOString()
      for (let i = 0; i < tasksWithoutSortOrder.length; i++) {
        const task = tasksWithoutSortOrder[i]
        if (!task) continue
        await db
          .update(tasks)
          .set({ sort_order: sortKeys[i], updated_at: now })
          .where(eq(tasks.id, task.id))
      }

      console.log(`[reorderTask] Backfilled sort_order for ${tasksWithoutSortOrder.length} tasks`)

      // Re-fetch the adjacent task sort orders
      if (afterTaskId) {
        const [afterTask] = await db
          .select({ sort_order: tasks.sort_order })
          .from(tasks)
          .where(eq(tasks.id, afterTaskId))
          .limit(1)
        afterSortOrder = afterTask?.sort_order ?? null
      }

      if (beforeTaskId) {
        const [beforeTask] = await db
          .select({ sort_order: tasks.sort_order })
          .from(tasks)
          .where(eq(tasks.id, beforeTaskId))
          .limit(1)
        beforeSortOrder = beforeTask?.sort_order ?? null
      }

      console.log(
        `[reorderTask] After backfill: afterSortOrder=${afterSortOrder}, beforeSortOrder=${beforeSortOrder}`
      )
    }
  }

  // Validate sort order bounds
  // afterSortOrder should be LESS than beforeSortOrder (since "after" means lower in the list)
  if (afterSortOrder && beforeSortOrder && afterSortOrder >= beforeSortOrder) {
    console.error(
      `[reorderTask] Invalid sort order bounds: afterSortOrder (${afterSortOrder}) >= beforeSortOrder (${beforeSortOrder})`
    )
    throw new Error(`Invalid sort order: ${afterSortOrder} >= ${beforeSortOrder}`)
  }

  // Generate new sort order between the two bounds
  const newSortOrder = generateSortOrder(afterSortOrder, beforeSortOrder)
  console.log(`[reorderTask] newSortOrder=${newSortOrder}`)
  const now = new Date().toISOString()

  // Transaction: update task + outbox event
  const result = await db.transaction(async (tx) => {
    // Get current task state for event
    const [current] = await tx.select().from(tasks).where(eq(tasks.id, taskId)).limit(1)
    if (!current) {
      throw new Error('Task not found')
    }

    // Update task
    await tx
      .update(tasks)
      .set({
        sort_order: newSortOrder,
        updated_at: now,
      })
      .where(eq(tasks.id, taskId))

    // Get updated task
    const [updated] = await tx.select().from(tasks).where(eq(tasks.id, taskId)).limit(1)
    if (!updated) {
      throw new Error('Failed to retrieve updated task')
    }

    // TODO: Create State Protocol event
    // Outbox pattern temporarily disabled - needs stateSchema and outbox imports
    // const event = stateSchema.tasks.update({ value: updated as any, oldValue: current as any })
    // await tx.insert(outbox).values({ stream_name: 'state:default', event_json: JSON.stringify(event) })

    return updated
  })

  return result ? rowToTask(result) : null
}

/**
 * List tasks sorted by manual sort order
 */
export async function listTasksByManualOrder(filters: TaskFilters = {}): Promise<Task[]> {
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
    conditions.push(isNotNull(tasks.tags))
  }

  const rows =
    conditions.length > 0
      ? await db
          .select()
          .from(tasks)
          .where(and(...conditions))
          .orderBy(asc(tasks.sort_order))
          .limit(filters.limit ?? 100)
      : await db
          .select()
          .from(tasks)
          .orderBy(asc(tasks.sort_order))
          .limit(filters.limit ?? 100)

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
 * Get the first and last sort orders for positioning new tasks
 */
export async function getSortOrderBounds(): Promise<{ first: string | null; last: string | null }> {
  const db = getDb()

  const [firstTask] = await db
    .select({ sort_order: tasks.sort_order })
    .from(tasks)
    .orderBy(asc(tasks.sort_order))
    .limit(1)

  const [lastTask] = await db
    .select({ sort_order: tasks.sort_order })
    .from(tasks)
    .orderBy(desc(tasks.sort_order))
    .limit(1)

  return {
    first: firstTask?.sort_order ?? null,
    last: lastTask?.sort_order ?? null,
  }
}

/**
 * Backfill sort_order for tasks that don't have one.
 *
 * This is needed for tasks created before the sort_order feature was added.
 * Tasks are assigned sort_order based on their created_at timestamp (oldest first).
 *
 * @returns Number of tasks that were updated
 */
export async function backfillSortOrders(): Promise<number> {
  const db = getDb()

  // Find all tasks without sort_order, ordered by created_at
  const tasksWithoutSortOrder = await db
    .select({ id: tasks.id, created_at: tasks.created_at })
    .from(tasks)
    .where(isNull(tasks.sort_order))
    .orderBy(asc(tasks.created_at))

  if (tasksWithoutSortOrder.length === 0) {
    console.log('[backfillSortOrders] No tasks need sort_order backfill')
    return 0
  }

  console.log(`[backfillSortOrders] Found ${tasksWithoutSortOrder.length} tasks without sort_order`)

  // Get the current last sort_order (we'll append after it)
  const [lastTask] = await db
    .select({ sort_order: tasks.sort_order })
    .from(tasks)
    .where(isNotNull(tasks.sort_order))
    .orderBy(desc(tasks.sort_order))
    .limit(1)

  const lastSortOrder = lastTask?.sort_order ?? null
  console.log(`[backfillSortOrders] Last existing sort_order: ${lastSortOrder}`)

  // Generate sort keys for all tasks that need them
  // Import dynamically to avoid circular dependency issues
  const { generateNKeysBetween } = await import('fractional-indexing')
  const sortKeys = generateNKeysBetween(lastSortOrder, null, tasksWithoutSortOrder.length)

  // Update each task with its sort order
  const now = new Date().toISOString()
  for (let i = 0; i < tasksWithoutSortOrder.length; i++) {
    const task = tasksWithoutSortOrder[i]
    if (!task) continue
    await db
      .update(tasks)
      .set({ sort_order: sortKeys[i], updated_at: now })
      .where(eq(tasks.id, task.id))
  }

  console.log(`[backfillSortOrders] Assigned sort_order to ${tasksWithoutSortOrder.length} tasks`)
  return tasksWithoutSortOrder.length
}
