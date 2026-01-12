/**
 * useTasks hook
 * Queries tasks from Zero with real-time reactivity
 */

import { useQuery } from '@rocicorp/zero/react'
import { queries } from '@remy/hub/db/zero-queries'

interface TaskRow {
  id: string
  source: string | null
  source_id: string | null
  title: string
  description: string | null
  status: string
  priority: number
  due_at: number | null
  scheduled_at: number | null
  project: string | null
  tags: unknown
  obsidian_file: string | null
  obsidian_line: number | null
  obsidian_checksum: string | null
  obsidian_synced_at: number | null
  thread_id: string | null
  agent_actionable: number
  sort_order: string | null
  completed_at: number | null
  created_at: number
  updated_at: number
}

/**
 * Convert Zero task row to camelCase with Date objects
 */
function convertTask(row: TaskRow) {
  return {
    id: row.id,
    source: (row.source ?? 'web') as 'obsidian' | 'web' | 'agent' | 'api',
    sourceId: row.source_id,
    title: row.title,
    description: row.description,
    status: row.status as 'inbox' | 'todo' | 'in_progress' | 'done' | 'cancelled',
    priority: row.priority,
    dueAt: row.due_at ? new Date(row.due_at) : null,
    scheduledAt: row.scheduled_at ? new Date(row.scheduled_at) : null,
    project: row.project,
    tags: (row.tags as string[]) ?? [],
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
 * Get all tasks
 */
export function useTasks() {
  const [tasks] = useQuery(queries.tasks.all())

  return (tasks ?? []).map((task) => convertTask(task as TaskRow))
}

/**
 * Get a single task by ID
 */
export function useTask(taskId: string) {
  const [tasks] = useQuery(queries.tasks.byId({ id: taskId }))
  const task = tasks?.[0]

  if (!task) return null

  return convertTask(task as TaskRow)
}

/**
 * Get tasks by status
 */
export function useTasksByStatus(status: string) {
  const [tasks] = useQuery(queries.tasks.byStatus({ status }))

  return (tasks ?? []).map((task) => convertTask(task as TaskRow))
}
