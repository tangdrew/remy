/**
 * Task entity - represents a personal task
 */

export type TaskStatus = 'inbox' | 'todo' | 'in_progress' | 'done' | 'cancelled'
export type TaskSource = 'obsidian' | 'web' | 'agent' | 'api'

export interface Task {
  id: string
  // Source tracking
  source: TaskSource
  sourceId: string | null
  // Core fields
  title: string
  description: string | null
  status: TaskStatus
  // Prioritization (Eisenhower-compatible)
  priority: number // 0=none, 1=low, 2=medium, 3=high (importance)
  dueAt: Date | null // ISO-8601 (urgency derived from proximity)
  scheduledAt: Date | null // When to work on it
  // Organization
  project: string | null
  tags: string[] // Array of tag strings
  // Obsidian linkage
  obsidianFile: string | null // Vault-relative path
  obsidianLine: number | null // Line number
  obsidianChecksum: string | null // Content hash for conflict detection
  obsidianSyncedAt: Date | null // Last sync timestamp
  // Agent integration
  threadId: string | null // Linked conversation
  agentActionable: boolean // Can agent execute?
  // Manual ordering (fractional indexing)
  sortOrder: string | null // Fractional index for manual sorting
  // Timestamps
  completedAt: Date | null
  createdAt: Date
  updatedAt: Date
}

export interface CreateTaskInput {
  id?: string
  // Source tracking
  source?: TaskSource
  sourceId?: string
  // Core fields
  title: string
  description?: string
  status?: TaskStatus
  // Prioritization
  priority?: number
  dueAt?: Date
  scheduledAt?: Date
  // Organization
  project?: string
  tags?: string[]
  // Obsidian linkage
  obsidianFile?: string
  obsidianLine?: number
  obsidianChecksum?: string
  obsidianSyncedAt?: Date
  // Agent integration
  threadId?: string
  agentActionable?: boolean
  // Manual ordering - position hints
  afterTaskId?: string // Insert after this task
  beforeTaskId?: string // Insert before this task
}

export interface UpdateTaskInput {
  title?: string
  description?: string
  status?: TaskStatus
  priority?: number
  dueAt?: Date | null
  scheduledAt?: Date | null
  project?: string | null
  tags?: string[]
  obsidianFile?: string | null
  obsidianLine?: number | null
  obsidianChecksum?: string | null
  obsidianSyncedAt?: Date | null
  threadId?: string | null
  agentActionable?: boolean
  sortOrder?: string | null
}

/**
 * Input for reordering a task in the manual sort order
 */
export interface ReorderTaskInput {
  /** Task ID to reorder */
  taskId: string
  /** Place after this task (null = beginning) */
  afterTaskId?: string | null
  /** Place before this task (null = end) */
  beforeTaskId?: string | null
}
