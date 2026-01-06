/**
 * Task utility functions for the web client
 * 
 * Provides helpers for Eisenhower Matrix quadrant derivation,
 * date formatting, task status checks, sorting, and filtering.
 */

import type { TaskState } from '@remy/core/state/schema'

// ============================================================================
// Sorting and Filtering Types
// ============================================================================

export type SortField = "due_at" | "created_at" | "completed_at" | "priority" | "title" | "sort_order";
export type SortDirection = "asc" | "desc";
export type FilterField = "priority" | "tags" | "has_due_date";

export interface SortOption {
  field: SortField;
  direction: SortDirection;
}

export interface FilterOption {
  field: FilterField;
  value: string | number | boolean;
}

// ============================================================================
// Sorting Functions
// ============================================================================

/**
 * Create a comparator function for sorting tasks
 * Handles null/undefined values gracefully, pushing them to the end
 */
function createFieldComparator(field: SortField, direction: SortDirection) {
  return (a: TaskState, b: TaskState): number => {
    let aVal: string | number | null;
    let bVal: string | number | null;

    switch (field) {
      case "due_at":
        aVal = a.due_at ? new Date(a.due_at).getTime() : null;
        bVal = b.due_at ? new Date(b.due_at).getTime() : null;
        break;
      case "created_at":
        aVal = new Date(a.created_at).getTime();
        bVal = new Date(b.created_at).getTime();
        break;
      case "completed_at":
        aVal = a.completed_at ? new Date(a.completed_at).getTime() : null;
        bVal = b.completed_at ? new Date(b.completed_at).getTime() : null;
        break;
      case "priority":
        aVal = a.priority;
        bVal = b.priority;
        break;
      case "title":
        aVal = a.title.toLowerCase();
        bVal = b.title.toLowerCase();
        break;
      case "sort_order":
        // Fractional indexing uses string comparison (case-sensitive)
        // Normalize undefined to null for consistent null handling below
        aVal = a.sort_order === undefined ? null : a.sort_order;
        bVal = b.sort_order === undefined ? null : b.sort_order;
        break;
      default:
        return 0;
    }

    // Handle nulls - push them to end regardless of direction
    if (aVal === null && bVal === null) return 0;
    if (aVal === null) return 1;
    if (bVal === null) return -1;

    // Compare values
    let result: number;
    if (typeof aVal === "string" && typeof bVal === "string") {
      result = aVal.localeCompare(bVal);
    } else {
      result = (aVal as number) - (bVal as number);
    }

    return direction === "asc" ? result : -result;
  };
}

/**
 * Sort tasks by multiple fields (first field is primary sort)
 * 
 * @param tasks - Array of tasks to sort
 * @param sortOptions - Array of sort options (first = primary)
 * @returns New sorted array
 */
export function sortTasks(tasks: TaskState[], sortOptions: SortOption[]): TaskState[] {
  if (sortOptions.length === 0) return [...tasks];

  return [...tasks].sort((a, b) => {
    for (const option of sortOptions) {
      const comparator = createFieldComparator(option.field, option.direction);
      const result = comparator(a, b);
      if (result !== 0) return result;
    }
    return 0;
  });
}

// ============================================================================
// Filtering Functions
// ============================================================================

/**
 * Parse tags from task's JSON string
 */
export function parseTags(task: TaskState): string[] {
  if (!task.tags) return [];
  try {
    const parsed = JSON.parse(task.tags);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Check if a task matches a single filter
 */
function matchesFilter(task: TaskState, filter: FilterOption): boolean {
  switch (filter.field) {
    case "priority":
      return task.priority === filter.value;
    case "has_due_date":
      return filter.value ? !!task.due_at : !task.due_at;
    case "tags": {
      const tags = parseTags(task);
      return tags.includes(filter.value as string);
    }
    default:
      return true;
  }
}

/**
 * Filter tasks by multiple criteria (OR within same field, AND across fields)
 * 
 * @param tasks - Array of tasks to filter
 * @param filters - Array of filter options
 * @returns Filtered array
 */
export function filterTasks(tasks: TaskState[], filters: FilterOption[]): TaskState[] {
  if (filters.length === 0) return tasks;

  // Group filters by field
  const filtersByField = filters.reduce((acc, filter) => {
    if (!acc[filter.field]) acc[filter.field] = [];
    acc[filter.field].push(filter);
    return acc;
  }, {} as Record<FilterField, FilterOption[]>);

  return tasks.filter((task) => {
    // Must match at least one filter in each field group (AND across fields, OR within)
    return Object.values(filtersByField).every((fieldFilters) =>
      fieldFilters.some((filter) => matchesFilter(task, filter))
    );
  });
}

/**
 * Extract all unique tags from a list of tasks
 */
export function extractAllTags(tasks: TaskState[]): string[] {
  const tagSet = new Set<string>();
  for (const task of tasks) {
    const tags = parseTags(task);
    for (const tag of tags) {
      tagSet.add(tag);
    }
  }
  return Array.from(tagSet).sort();
}

/**
 * Apply both sorting and filtering to tasks
 */
export function sortAndFilterTasks(
  tasks: TaskState[],
  sortOptions: SortOption[],
  filters: FilterOption[]
): TaskState[] {
  const filtered = filterTasks(tasks, filters);
  return sortTasks(filtered, sortOptions);
}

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

/**
 * Format a date as a subtle relative or short date string
 * 
 * Examples:
 * - "just now" (< 1 min)
 * - "5m ago" (< 1 hour)
 * - "3h ago" (< 24 hours)
 * - "yesterday"
 * - "Mon" (within last week)
 * - "Jan 15" (this year)
 * - "Jan 15, 2024" (other years)
 * 
 * @param dateStr - ISO-8601 date string or null
 * @returns Formatted date string or empty string
 */
export function formatRelativeDate(dateStr: string | null): string {
  if (!dateStr) return ''

  const date = new Date(dateStr)
  const now = new Date()
  const diffMs = now.getTime() - date.getTime()
  const diffMins = Math.floor(diffMs / (1000 * 60))
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60))
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24))

  // Future dates
  if (diffMs < 0) {
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  }

  // Just now (< 1 min)
  if (diffMins < 1) return 'just now'

  // Minutes ago (< 1 hour)
  if (diffMins < 60) return `${diffMins}m ago`

  // Hours ago (< 24 hours)
  if (diffHours < 24) return `${diffHours}h ago`

  // Yesterday
  const yesterday = new Date(now)
  yesterday.setDate(yesterday.getDate() - 1)
  if (
    date.getDate() === yesterday.getDate() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getFullYear() === yesterday.getFullYear()
  ) {
    return 'yesterday'
  }

  // Within last week - show day name
  if (diffDays < 7) {
    return date.toLocaleDateString('en-US', { weekday: 'short' })
  }

  // This year - show month and day
  if (date.getFullYear() === now.getFullYear()) {
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  }

  // Other years - show full date
  return date.toLocaleDateString('en-US', { 
    month: 'short', 
    day: 'numeric',
    year: 'numeric'
  })
}

/**
 * Format completed date in a subtle way for logbook/completed tasks
 * 
 * @param completedAt - ISO-8601 date string or null
 * @returns Formatted string like "Completed yesterday" or empty string
 */
export function formatCompletedDate(completedAt: string | null): string {
  if (!completedAt) return ''
  return formatRelativeDate(completedAt)
}

// ============================================================================
// Focus Score System
// ============================================================================

/**
 * Calculate the number of days until a due date (negative if overdue)
 * 
 * @param dueAt - ISO-8601 date string
 * @returns Number of days (negative = overdue, 0 = today, positive = future)
 */
export function getDaysUntilDue(dueAt: string): number {
  const due = new Date(dueAt)
  const now = new Date()
  
  // Reset time components for day comparison
  const dueDay = new Date(due.getFullYear(), due.getMonth(), due.getDate())
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  
  const diffMs = dueDay.getTime() - today.getTime()
  return Math.round(diffMs / (1000 * 60 * 60 * 24))
}

/**
 * Check if a task is scheduled for the future (should be hidden until that date)
 * 
 * @param scheduledAt - ISO-8601 date string or null
 * @returns True if task is scheduled for a future date
 */
export function isScheduledForFuture(scheduledAt: string | null): boolean {
  if (!scheduledAt) return false
  
  const scheduled = new Date(scheduledAt)
  const now = new Date()
  
  // Reset time components for day comparison
  const scheduledDay = new Date(scheduled.getFullYear(), scheduled.getMonth(), scheduled.getDate())
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  
  return scheduledDay > today
}

/**
 * Calculate a focus score for a task
 * 
 * Higher scores = more urgent/important = should be worked on first.
 * Score range is roughly 0-100, but overdue tasks can exceed 100.
 * 
 * Scoring breakdown:
 * - Priority: 0-30 points (priority * 10)
 * - Urgency/Due date: 0-40 points base, with overdue bonus
 * - Active work: 15 points for in_progress status
 * - Non-delegatable: 5 points for tasks the user must do themselves
 * 
 * @param task - Task to score
 * @returns Numeric focus score (higher = more important)
 */
export function calculateFocusScore(
  task: Pick<TaskState, 'priority' | 'due_at' | 'status' | 'agent_actionable' | 'scheduled_at'>
): number {
  // Skip tasks scheduled for the future
  if (isScheduledForFuture(task.scheduled_at)) {
    return -1 // Negative score means "don't show"
  }
  
  // Skip completed/cancelled tasks
  if (task.status === 'done' || task.status === 'cancelled') {
    return -1
  }
  
  let score = 0
  
  // Priority weight (0-30 points)
  // priority: 0=none, 1=low, 2=medium, 3=high
  score += task.priority * 10
  
  // Urgency weight based on due date (0-60+ points)
  if (task.due_at) {
    const daysUntilDue = getDaysUntilDue(task.due_at)
    
    if (daysUntilDue < 0) {
      // Overdue: 40 base + 5 per day overdue (capped at +20 more)
      score += 40 + Math.min(Math.abs(daysUntilDue) * 5, 20)
    } else if (daysUntilDue === 0) {
      // Due today: maximum urgency
      score += 40
    } else if (daysUntilDue <= 3) {
      // Due soon: sliding scale 30 -> 15
      score += 30 - (daysUntilDue - 1) * 7.5
    } else if (daysUntilDue <= 7) {
      // Due this week: small urgency boost
      score += 10
    }
    // Beyond 7 days: no urgency boost
  }
  
  // Status weight - active work gets priority
  if (task.status === 'in_progress') {
    score += 15
  }
  
  // Non-delegatable tasks get a small boost
  // (tasks the user must do themselves, not agent-actionable)
  if (task.agent_actionable === 0) {
    score += 5
  }
  
  return score
}

/**
 * Get focus-sorted tasks (highest priority first)
 * 
 * Filters out:
 * - Completed/cancelled tasks
 * - Tasks scheduled for the future
 * - Inbox items (not yet processed)
 * 
 * @param tasks - Array of tasks
 * @param options - Options for filtering
 * @returns Sorted array of actionable tasks
 */
export function getFocusTasks(
  tasks: TaskState[],
  options: {
    /** Include inbox items (default: false) */
    includeInbox?: boolean
    /** Maximum number of tasks to return */
    limit?: number
  } = {}
): TaskState[] {
  const { includeInbox = false, limit } = options
  
  // Filter to actionable tasks
  const actionable = tasks.filter(task => {
    // Skip completed/cancelled
    if (task.status === 'done' || task.status === 'cancelled') return false
    
    // Skip inbox unless explicitly included
    if (!includeInbox && task.status === 'inbox') return false
    
    // Skip future-scheduled tasks
    if (isScheduledForFuture(task.scheduled_at)) return false
    
    return true
  })
  
  // Sort by focus score (descending)
  const sorted = actionable.sort((a, b) => {
    const scoreA = calculateFocusScore(a)
    const scoreB = calculateFocusScore(b)
    return scoreB - scoreA
  })
  
  return limit ? sorted.slice(0, limit) : sorted
}

/**
 * Get counts for dashboard display
 */
export function getTaskCounts(tasks: TaskState[]): {
  inbox: number
  overdue: number
  dueToday: number
  inProgress: number
  total: number
} {
  let inbox = 0
  let overdue = 0
  let dueToday = 0
  let inProgress = 0
  let total = 0
  
  for (const task of tasks) {
    if (task.status === 'done' || task.status === 'cancelled') continue
    if (isScheduledForFuture(task.scheduled_at)) continue
    
    total++
    
    if (task.status === 'inbox') {
      inbox++
      continue // Don't count inbox items in other categories
    }
    
    if (task.status === 'in_progress') {
      inProgress++
    }
    
    if (task.due_at) {
      if (isOverdue(task.due_at)) {
        overdue++
      } else if (isDueToday(task.due_at)) {
        dueToday++
      }
    }
  }
  
  return { inbox, overdue, dueToday, inProgress, total }
}
