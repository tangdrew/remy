/**
 * Digest Context Integration
 *
 * Provides task context data for the daily digest schedule.
 * Queries task database to gather overdue, due today, high priority, and recently completed tasks.
 */

import type { Task } from '@remy/core/types'
import { listTasks, getTodayView } from '../db/queries/tasks'

/**
 * Task context for daily digest
 */
export interface DigestTaskContext {
  overdue: Task[]
  dueToday: Task[]
  highPriorityUnscheduled: Task[]
  recentlyCompleted: Task[]
  inboxCount: number
}

/**
 * Get task context for daily digest
 *
 * Collects:
 * - Overdue tasks (due before today)
 * - Tasks due today
 * - High priority tasks without due dates (priority >= 2)
 * - Recently completed tasks (completed since yesterday)
 * - Inbox count (status = 'inbox')
 */
export async function getDigestTaskContext(): Promise<DigestTaskContext> {
  // Get today's view (overdue, today, high priority no date)
  const { overdue, today, highPriorityNoDate } = await getTodayView()

  // Get inbox tasks
  const inboxTasks = await listTasks({ status: 'inbox', limit: 1000 })

  // Get recently completed tasks (completed since yesterday)
  const yesterday = new Date()
  yesterday.setDate(yesterday.getDate() - 1)
  yesterday.setHours(0, 0, 0, 0)

  const allTasks = await listTasks({ status: 'done', limit: 1000 })
  const recentlyCompleted = allTasks.filter(
    (task) => task.completedAt && new Date(task.completedAt) >= yesterday
  )

  return {
    overdue,
    dueToday: today,
    highPriorityUnscheduled: highPriorityNoDate,
    recentlyCompleted,
    inboxCount: inboxTasks.length,
  }
}

/**
 * Format task context for digest prompt
 *
 * Formats the task context in a structured way for inclusion in the daily digest prompt.
 * Output format:
 * - **Overdue Tasks (N):** with titles and due dates
 * - **Due Today (N):** with titles
 * - **High Priority (needs scheduling):** priority >= 2, no due date
 * - **Inbox:** N items need processing
 * - **Recently Completed:** N tasks since yesterday
 */
export function formatTaskContextForPrompt(context: DigestTaskContext): string {
  const sections: string[] = []

  // Overdue tasks
  if (context.overdue.length > 0) {
    sections.push(`**Overdue Tasks (${context.overdue.length}):**`)
    for (const task of context.overdue) {
      const dueDate = task.dueAt ? formatDate(task.dueAt) : 'no date'
      sections.push(`- ${task.title} (due: ${dueDate})`)
    }
    sections.push('')
  }

  // Due today
  if (context.dueToday.length > 0) {
    sections.push(`**Due Today (${context.dueToday.length}):**`)
    for (const task of context.dueToday) {
      sections.push(`- ${task.title}`)
    }
    sections.push('')
  }

  // High priority unscheduled
  if (context.highPriorityUnscheduled.length > 0) {
    sections.push(
      `**High Priority (needs scheduling) (${context.highPriorityUnscheduled.length}):**`
    )
    for (const task of context.highPriorityUnscheduled) {
      const priority = getPriorityLabel(task.priority)
      sections.push(`- ${task.title} (${priority})`)
    }
    sections.push('')
  }

  // Inbox
  if (context.inboxCount > 0) {
    sections.push(
      `**Inbox:** ${context.inboxCount} item${context.inboxCount === 1 ? '' : 's'} need processing`
    )
    sections.push('')
  }

  // Recently completed
  if (context.recentlyCompleted.length > 0) {
    sections.push(
      `**Recently Completed:** ${context.recentlyCompleted.length} task${context.recentlyCompleted.length === 1 ? '' : 's'} since yesterday`
    )
    for (const task of context.recentlyCompleted) {
      sections.push(`- ${task.title}`)
    }
    sections.push('')
  }

  // If no task context at all, return a simple message
  if (sections.length === 0) {
    return '**Tasks:** No urgent tasks or updates'
  }

  return sections.join('\n')
}

/**
 * Format date for display
 */
function formatDate(date: Date): string {
  const d = new Date(date)
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

/**
 * Get priority label
 */
function getPriorityLabel(priority: number): string {
  switch (priority) {
    case 3:
      return 'high priority'
    case 2:
      return 'medium priority'
    case 1:
      return 'low priority'
    default:
      return 'no priority'
  }
}
