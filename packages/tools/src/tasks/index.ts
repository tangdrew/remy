/**
 * Task Management Tools Plugin
 * Provides task CRUD operations for agents
 *
 * NOTE: This plugin requires database access and should be used in the hub context.
 * It expects the config to include a reference to task query functions.
 */

import type { ToolDefinition, ToolPlugin, ToolResult } from '@remy/core/types'
import type { CreateTaskInput, UpdateTaskInput } from '@remy/core/types'

/**
 * Task query interface - must be provided in config
 */
export interface TaskQueries {
  listTasks: (filters: TaskFilters) => any[] | Promise<any[]>
  createTask: (input: CreateTaskInput) => Promise<any>
  updateTask: (id: string, input: UpdateTaskInput) => Promise<any | null>
  getTask: (id: string) => any | null
}

export interface TaskFilters {
  status?: 'inbox' | 'todo' | 'in_progress' | 'done' | 'cancelled' | 'active'
  quadrant?: 'do' | 'schedule' | 'delegate' | 'drop'
  due?: 'today' | 'overdue' | 'week' | 'upcoming' | 'none'
  project?: string
  tag?: string
  source?: string
  limit?: number
}

/**
 * Tool argument interfaces
 */
interface TaskListArgs {
  status?: 'inbox' | 'todo' | 'in_progress' | 'done' | 'cancelled' | 'active'
  quadrant?: 'do' | 'schedule' | 'delegate' | 'drop'
  due?: 'today' | 'overdue' | 'week' | 'upcoming' | 'none'
  project?: string
  tag?: string
  limit?: number
}

interface TaskCreateArgs {
  title: string
  description?: string
  status?: 'inbox' | 'todo' | 'in_progress'
  priority?: number
  due_at?: string
  scheduled_at?: string
  project?: string
  tags?: string[]
  agent_actionable?: boolean
}

interface TaskUpdateArgs {
  id: string
  title?: string
  description?: string
  status?: 'inbox' | 'todo' | 'in_progress' | 'done' | 'cancelled'
  priority?: number
  due_at?: string | null
  scheduled_at?: string | null
  project?: string | null
  tags?: string[]
}

interface TaskCompleteArgs {
  id: string
  notes?: string
}

/**
 * Task Tools Plugin Implementation
 */
export class TasksPlugin implements ToolPlugin {
  namespace = 'tasks'
  private initialized = false
  private queries: TaskQueries | null = null

  tools: ToolDefinition[] = [
    {
      name: 'list',
      description:
        'List tasks with optional filters. Returns tasks sorted by priority and due date.',
      inputSchema: {
        type: 'object',
        properties: {
          status: {
            type: 'string',
            enum: ['inbox', 'todo', 'in_progress', 'done', 'cancelled', 'active'],
            description: 'Filter by status. "active" means not done or cancelled.',
          },
          quadrant: {
            type: 'string',
            enum: ['do', 'schedule', 'delegate', 'drop'],
            description: 'Filter by Eisenhower quadrant (derived from priority + due date).',
          },
          due: {
            type: 'string',
            enum: ['today', 'overdue', 'week', 'upcoming', 'none'],
            description: 'Filter by due date proximity.',
          },
          project: {
            type: 'string',
            description: 'Filter by project name.',
          },
          tag: {
            type: 'string',
            description: 'Filter by tag.',
          },
          limit: {
            type: 'number',
            description: 'Maximum number of tasks to return (default: 20).',
          },
        },
      },
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
      },
    },
    {
      name: 'create',
      description: 'Create a new task. By default, tasks go to inbox status.',
      inputSchema: {
        type: 'object',
        properties: {
          title: {
            type: 'string',
            description: 'Task title (required).',
          },
          description: {
            type: 'string',
            description: 'Detailed description.',
          },
          status: {
            type: 'string',
            enum: ['inbox', 'todo', 'in_progress'],
            description: 'Initial status (default: inbox).',
          },
          priority: {
            type: 'number',
            description: '0=none, 1=low, 2=medium, 3=high (default: 0).',
            minimum: 0,
            maximum: 3,
          },
          due_at: {
            type: 'string',
            description: 'Due date in ISO-8601 format.',
          },
          scheduled_at: {
            type: 'string',
            description: 'When to work on this task (ISO-8601).',
          },
          project: {
            type: 'string',
            description: 'Project name for grouping.',
          },
          tags: {
            type: 'array',
            items: { type: 'string' },
            description: 'Tags for categorization.',
          },
          agent_actionable: {
            type: 'boolean',
            description: 'Whether this task can be executed by an agent (default: false).',
          },
        },
        required: ['title'],
      },
      annotations: {
        destructiveHint: false,
        idempotentHint: false,
      },
    },
    {
      name: 'update',
      description: 'Update an existing task. Only provided fields will be changed.',
      inputSchema: {
        type: 'object',
        properties: {
          id: {
            type: 'string',
            description: 'Task ID (required).',
          },
          title: {
            type: 'string',
            description: 'Task title.',
          },
          description: {
            type: 'string',
            description: 'Detailed description.',
          },
          status: {
            type: 'string',
            enum: ['inbox', 'todo', 'in_progress', 'done', 'cancelled'],
            description: 'Task status.',
          },
          priority: {
            type: 'number',
            description: '0=none, 1=low, 2=medium, 3=high.',
            minimum: 0,
            maximum: 3,
          },
          due_at: {
            type: 'string',
            description: 'Due date (ISO-8601) or null to remove.',
          },
          scheduled_at: {
            type: 'string',
            description: 'Scheduled date (ISO-8601) or null to remove.',
          },
          project: {
            type: 'string',
            description: 'Project name or null to remove.',
          },
          tags: {
            type: 'array',
            items: { type: 'string' },
            description: 'Tags for categorization.',
          },
        },
        required: ['id'],
      },
      annotations: {
        destructiveHint: false,
        idempotentHint: false,
      },
    },
    {
      name: 'complete',
      description:
        'Mark a task as done. This will also update the checkbox in Obsidian if the task originated there.',
      inputSchema: {
        type: 'object',
        properties: {
          id: {
            type: 'string',
            description: 'Task ID (required).',
          },
          notes: {
            type: 'string',
            description: 'Optional completion notes.',
          },
        },
        required: ['id'],
      },
      annotations: {
        destructiveHint: false,
        idempotentHint: false,
      },
    },
  ]

  async init(config: unknown): Promise<void> {
    // Validate config
    if (!config || typeof config !== 'object') {
      throw new Error('TasksPlugin requires config object')
    }

    const cfg = config as Record<string, unknown>
    if (!cfg.queries || typeof cfg.queries !== 'object') {
      throw new Error('TasksPlugin config.queries is required (must be TaskQueries interface)')
    }

    this.queries = cfg.queries as TaskQueries
    this.initialized = true
  }

  async execute(toolName: string, args: unknown): Promise<ToolResult> {
    if (!this.initialized) {
      throw new Error('TasksPlugin not initialized')
    }

    switch (toolName) {
      case 'list':
        return await this.list(args as TaskListArgs)
      case 'create':
        return await this.create(args as TaskCreateArgs)
      case 'update':
        return await this.update(args as TaskUpdateArgs)
      case 'complete':
        return await this.complete(args as TaskCompleteArgs)
      default:
        throw new Error(`Unknown tool: ${toolName}`)
    }
  }

  private async list(args: TaskListArgs): Promise<ToolResult> {
    if (!this.queries) throw new Error('Not initialized')

    const filters: TaskFilters = {
      status: args.status,
      quadrant: args.quadrant,
      due: args.due,
      project: args.project,
      tag: args.tag,
      limit: args.limit ?? 20,
    }

    const tasks = await this.queries.listTasks(filters)

    return {
      count: tasks.length,
      tasks: tasks.map((task) => ({
        id: task.id,
        title: task.title,
        description: task.description,
        status: task.status,
        priority: task.priority,
        dueAt: task.dueAt?.toISOString(),
        scheduledAt: task.scheduledAt?.toISOString(),
        project: task.project,
        tags: task.tags,
        source: task.source,
        agentActionable: task.agentActionable,
        createdAt: task.createdAt.toISOString(),
        updatedAt: task.updatedAt.toISOString(),
      })),
    }
  }

  private async create(args: TaskCreateArgs): Promise<ToolResult> {
    if (!this.queries) throw new Error('Not initialized')

    const input: CreateTaskInput = {
      title: args.title,
      description: args.description,
      status: args.status ?? 'inbox',
      priority: args.priority ?? 0,
      dueAt: args.due_at ? new Date(args.due_at) : undefined,
      scheduledAt: args.scheduled_at ? new Date(args.scheduled_at) : undefined,
      project: args.project,
      tags: args.tags,
      agentActionable: args.agent_actionable ?? false,
      source: 'agent',
    }

    const task = await this.queries.createTask(input)

    return {
      success: true,
      task: {
        id: task.id,
        title: task.title,
        status: task.status,
        priority: task.priority,
      },
      message: `Created task: ${task.title} (${task.id})`,
    }
  }

  private async update(args: TaskUpdateArgs): Promise<ToolResult> {
    if (!this.queries) throw new Error('Not initialized')

    const input: UpdateTaskInput = {
      title: args.title,
      description: args.description,
      status: args.status,
      priority: args.priority,
      dueAt: args.due_at === null ? null : args.due_at ? new Date(args.due_at) : undefined,
      scheduledAt:
        args.scheduled_at === null
          ? null
          : args.scheduled_at
            ? new Date(args.scheduled_at)
            : undefined,
      project: args.project === null ? null : args.project,
      tags: args.tags,
    }

    const task = await this.queries.updateTask(args.id, input)

    if (!task) {
      return {
        success: false,
        error: `Task not found: ${args.id}`,
      }
    }

    return {
      success: true,
      task: {
        id: task.id,
        title: task.title,
        status: task.status,
        priority: task.priority,
      },
      message: `Updated task: ${task.title}`,
    }
  }

  private async complete(args: TaskCompleteArgs): Promise<ToolResult> {
    if (!this.queries) throw new Error('Not initialized')

    // Get current task to append notes
    const currentTask = this.queries.getTask(args.id)
    if (!currentTask) {
      return {
        success: false,
        error: `Task not found: ${args.id}`,
      }
    }

    const input: UpdateTaskInput = {
      status: 'done',
    }

    // Append completion notes if provided
    if (args.notes) {
      const currentDesc = currentTask.description ?? ''
      input.description = currentDesc
        ? `${currentDesc}\n\n---\nCompletion notes: ${args.notes}`
        : `Completion notes: ${args.notes}`
    }

    const task = await this.queries.updateTask(args.id, input)

    if (!task) {
      return {
        success: false,
        error: `Failed to complete task: ${args.id}`,
      }
    }

    return {
      success: true,
      task: {
        id: task.id,
        title: task.title,
        status: task.status,
        completedAt: task.completedAt?.toISOString(),
      },
      message: `Completed task: ${task.title}`,
    }
  }

  async destroy(): Promise<void> {
    this.initialized = false
  }
}

// Export default instance factory
export default function createTasksPlugin(): ToolPlugin {
  return new TasksPlugin()
}
