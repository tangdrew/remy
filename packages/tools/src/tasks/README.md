# Task Management Tools

Agent tools for task CRUD operations.

## Tools

### `tasks.list`

List tasks with optional filters.

**Parameters:**
- `status` (optional): Filter by status ('inbox', 'todo', 'in_progress', 'done', 'cancelled', or 'active')
- `quadrant` (optional): Filter by Eisenhower quadrant ('do', 'schedule', 'delegate', 'drop')
- `due` (optional): Filter by due date ('today', 'overdue', 'week', 'upcoming', 'none')
- `project` (optional): Filter by project name
- `tag` (optional): Filter by tag
- `limit` (optional): Maximum number of tasks (default: 20)

### `tasks.create`

Create a new task.

**Parameters:**
- `title` (required): Task title
- `description` (optional): Detailed description
- `status` (optional): Initial status (default: 'inbox')
- `priority` (optional): 0=none, 1=low, 2=medium, 3=high (default: 0)
- `due_at` (optional): Due date in ISO-8601 format
- `scheduled_at` (optional): Scheduled date in ISO-8601 format
- `project` (optional): Project name
- `tags` (optional): Array of tag strings
- `agent_actionable` (optional): Whether agent can execute (default: false)

### `tasks.update`

Update an existing task.

**Parameters:**
- `id` (required): Task ID
- All other parameters from `create` are optional

### `tasks.complete`

Mark a task as done.

**Parameters:**
- `id` (required): Task ID
- `notes` (optional): Completion notes

## Configuration

This plugin requires task query functions to be injected:

```typescript
import { TasksPlugin } from '@remy/tools/tasks'
import * as taskQueries from '@remy/hub/db/queries/tasks'

const plugin = new TasksPlugin()
await plugin.init({
  queries: {
    listTasks: taskQueries.listTasks,
    createTask: taskQueries.createTask,
    updateTask: taskQueries.updateTask,
    getTask: taskQueries.getTask,
  }
})
```

## Usage Context

These tools are designed for use in the hub agent context where database access is available.
They are not suitable for worker contexts that don't have direct database access.
