/**
 * Task utility functions for the web client
 * 
 * Provides helpers for Eisenhower Matrix quadrant derivation,
 * date formatting, and task status checks.
 */

import type { TaskState } from '@remy/core/state/schema'

/**
 * Eisenhower Matrix quadrant
 */
export type EisenhowerQuadrant = 'do' | 'schedule' | 'delegate' | 'drop'

/**
 * Derive Eisenhower Matrix quadrant from task properties
 * 
 * Logic:
 * - Important: priority >= 2 (medium=2, high=3)
 * - Urgent: due_at exists and is within urgencyThresholdDays of today
 * - do: important && urgent
 * - schedule: important && !urgent
 * - delegate: !important && urgent
 * - drop: !important && !urgent
 * 
 * @param task - Task state object
 * @param urgencyThresholdDays - Number of days before due date to consider urgent (default: 3)
 * @returns Quadrant classification
 */
export function deriveQuadrant(
  task: Pick<TaskState, 'priority' | 'due_at'>,
  urgencyThresholdDays = 3
): EisenhowerQuadrant {
  const isImportant = task.priority >= 2
  const isUrgent = isTaskUrgent(task.due_at, urgencyThresholdDays)

  if (isImportant && isUrgent) return 'do'
  if (isImportant && !isUrgent) return 'schedule'
  if (!isImportant && isUrgent) return 'delegate'
  return 'drop'
}

/**
 * Check if a task is urgent based on due date
 * 
 * @param dueAt - ISO-8601 date string or null
 * @param urgencyThresholdDays - Number of days before due date to consider urgent
 * @returns True if task is urgent
 */
function isTaskUrgent(dueAt: string | null, urgencyThresholdDays: number): boolean {
  if (!dueAt) return false

  const due = new Date(dueAt)
  const now = new Date()
  const diffMs = due.getTime() - now.getTime()
  const diffDays = diffMs / (1000 * 60 * 60 * 24)

  return diffDays <= urgencyThresholdDays && diffDays >= 0
}

/**
 * Format due date as human-readable string
 * 
 * Examples:
 * - "Today"
 * - "Tomorrow"
 * - "In 3 days"
 * - "Jan 15, 2025"
 * - "Overdue by 2 days"
 * 
 * @param dueAt - ISO-8601 date string or null
 * @returns Formatted date string or "No due date"
 */
export function formatDueDate(dueAt: string | null): string {
  if (!dueAt) return 'No due date'

  const due = new Date(dueAt)
  const now = new Date()
  
  // Reset time components for day comparison
  const dueDay = new Date(due.getFullYear(), due.getMonth(), due.getDate())
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  
  const diffMs = dueDay.getTime() - today.getTime()
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24))

  if (diffDays === 0) return 'Today'
  if (diffDays === 1) return 'Tomorrow'
  if (diffDays === -1) return 'Yesterday (overdue)'
  if (diffDays > 1 && diffDays <= 7) return `In ${diffDays} days`
  if (diffDays < -1) return `Overdue by ${Math.abs(diffDays)} days`

  // For dates further out, use formatted date
  return due.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

/**
 * Check if task is overdue
 * 
 * @param dueAt - ISO-8601 date string or null
 * @returns True if task is overdue
 */
export function isOverdue(dueAt: string | null): boolean {
  if (!dueAt) return false

  const due = new Date(dueAt)
  const now = new Date()

  // Reset time components for day comparison
  const dueDay = new Date(due.getFullYear(), due.getMonth(), due.getDate())
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())

  return dueDay < today
}

/**
 * Check if task is due today
 * 
 * @param dueAt - ISO-8601 date string or null
 * @returns True if task is due today
 */
export function isDueToday(dueAt: string | null): boolean {
  if (!dueAt) return false

  const due = new Date(dueAt)
  const now = new Date()

  return (
    due.getFullYear() === now.getFullYear() &&
    due.getMonth() === now.getMonth() &&
    due.getDate() === now.getDate()
  )
}
