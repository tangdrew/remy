/**
 * Task Mention Parsing Utility
 *
 * Parses @task[id](title) markers from message content and formats
 * task context for injection into agent system prompts.
 */

import { getTask } from '../db/queries/tasks'
import type { Task } from '@remy/core/types'

export interface ParsedMentions {
  cleanContent: string // Content with markers replaced with readable text
  tasks: Task[] // Full task objects
}

// Pattern: @task[id](title) - title is optional for parsing
const TASK_MENTION_PATTERN = /@task\[([^\]]+)\](?:\([^)]*\))?/g

/**
 * Extract task mentions from content and fetch full task data
 */
export async function parseTaskMentions(content: string): Promise<ParsedMentions> {
  const taskIds = new Set<string>()

  // Extract all task IDs
  const pattern = new RegExp(TASK_MENTION_PATTERN.source, 'g')
  let match: RegExpExecArray | null = pattern.exec(content)
  while (match !== null) {
    const taskId = match[1]
    if (taskId) {
      taskIds.add(taskId)
    }
    match = pattern.exec(content)
  }

  // Fetch full task data
  const tasks: Task[] = []
  for (const id of taskIds) {
    const task = await getTask(id)
    if (task) tasks.push(task)
  }

  // Clean content (replace mentions with readable text)
  const cleanContent = content.replace(TASK_MENTION_PATTERN, (_, id) => {
    const task = tasks.find((t) => t.id === id)
    return task ? `[Task: ${task.title}]` : '[Task: Unknown]'
  })

  return { cleanContent, tasks }
}

/**
 * Format tasks into XML block for system prompt injection
 */
export function formatTaskContext(tasks: Task[]): string {
  if (tasks.length === 0) return ''

  const taskDescriptions = tasks
    .map(
      (t) => `
## Task: ${t.title}
- **ID**: ${t.id}
- **Status**: ${t.status}
- **Priority**: ${t.priority} (0=none, 1=low, 2=medium, 3=high)
- **Due**: ${t.dueAt?.toISOString() ?? 'Not set'}
- **Project**: ${t.project ?? 'None'}
- **Tags**: ${t.tags.length > 0 ? t.tags.join(', ') : 'None'}
- **Description**: ${t.description ?? 'No description'}
- **Agent Actionable**: ${t.agentActionable ? 'Yes' : 'No'}
`
    )
    .join('\n')

  return `
<referenced-tasks>
The user has referenced the following tasks. You can use the tasks.update or tasks.complete tools to modify these tasks if appropriate.

${taskDescriptions}
</referenced-tasks>
`
}
