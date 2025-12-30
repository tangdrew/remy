# Scheduler

Cron-based task scheduler for Remy Hub.

## Features

- **Cron parsing** - Supports standard cron expressions using `cron-parser`
- **Automatic scheduling** - Checks for due schedules and triggers them automatically
- **Template expansion** - Expands variables in thread titles and prompts ({{date}}, {{time}}, etc.)
- **Timezone support** - Supports configurable timezones with local time template variables
- **Dual execution modes** - Run either agent-based workflows or registered functions
- **Retry logic** - Configurable retry with exponential backoff for failed executions

## Usage

### Basic Setup

```typescript
import { createDatabase } from '../db/client.js'
import { Scheduler } from './index.js'

const db = await createDatabase()

const scheduler = new Scheduler(db, {
  tickInterval: 60000, // Check every minute
  onScheduleTrigger: async (schedule) => {
    // Create and run a thread for this schedule
    console.log(`Triggered: ${schedule.name}`)
  },
})

scheduler.start()
```

### Creating Schedules

Schedules can be created in two ways:

1. **File-based** (recommended) - Create `.md` files in `.remy/schedules/`
2. **Database** - Insert directly into the `schedules` table

#### File-based Schedules

Create schedule files in `.remy/schedules/` directory. The scheduler automatically loads and syncs these files to the database.

**Agent Schedule Example** (`.remy/schedules/daily-backup.md`):

```markdown
---
name: Daily Backup
execution: agent
cron: "0 9 * * *"
timezone: America/Los_Angeles
enabled: true
thread_title_template: "Backup - {{local_date}} {{local_time}}"
allowed_tools:
  - "fs_*"
  - "shell_exec"
retry:
  enabled: true
  max_attempts: 3
  delay_ms: 60000
  backoff_multiplier: 2.0
---

# Daily Backup Task

Run the daily backup routine for all critical data.

Steps:
1. Use `fs_read` to check backup directory
2. Use `shell_exec` to run backup script
3. Report completion status
```

**Function Schedule Example** (`.remy/schedules/task-cleanup.md`):

```markdown
---
name: Task Cleanup
execution: function
function: tasks.cleanup
cron: "0 0 * * *"
timezone: America/Los_Angeles
enabled: true
config:
  olderThanDays: 30
  statuses: ["done", "cancelled"]
---

# Task Cleanup

Removes old completed/cancelled tasks from the database.
This content is for documentation only - function schedules don't use prompts.
```

#### Database Schedules

For programmatic schedule creation:

```typescript
await db.query(
  `
  INSERT INTO schedules (
    id, name, execution, cron, enabled, prompt,
    thread_title_template, allowed_tools,
    next_run_at, created_at
  ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
`,
  [
    'daily-backup',
    'Daily Backup',
    'agent',
    '0 9 * * *', // Every day at 9 AM UTC
    true,
    'Run the daily backup routine',
    'Backup - {{date}} at {{time}}',
    ['fs', 'shell'],
    null, // Will be calculated on first tick
    new Date(),
  ]
)
```

### Execution Modes

Schedules support two execution modes:

#### 1. Agent Execution (`execution: agent`)

Runs a conversational agent with access to tools. The prompt becomes the initial user message.

**Required fields:**
- `prompt` - The agent's instructions (markdown body)
- `allowed_tools` - Tool patterns the agent can use

**Optional fields:**
- `thread_title_template` - Custom thread title (supports template variables)
- `retry` - Retry configuration for failed executions

**Use cases:**
- Complex workflows requiring decision-making
- Tasks that need tool orchestration
- Operations requiring natural language output

#### 2. Function Execution (`execution: function`)

Executes a registered TypeScript function directly. No agent, no conversation - just function execution.

**Required fields:**
- `function` - Registry key (e.g., `obsidian.syncTasks`)

**Optional fields:**
- `config` - Configuration object passed to the function
- `retry` - Retry configuration for failed executions

**Use cases:**
- Simple, deterministic operations
- Performance-critical tasks
- Operations with well-defined inputs/outputs

**Note:** The markdown body is ignored for function schedules (documentation only).

### Template Variables

Thread titles and prompts support these variables:

**UTC Time:**
- `{{date}}` - Current date in YYYY-MM-DD format (UTC)
- `{{datetime}}` - ISO 8601 datetime (UTC)
- `{{time}}` - Current time in HH:MM:SS format (UTC)

**Local Time (requires `timezone` field):**
- `{{local_date}}` - Current date in YYYY-MM-DD format (schedule's timezone)
- `{{local_datetime}}` - ISO 8601 datetime (schedule's timezone)
- `{{local_time}}` - Current time in HH:MM:SS format (schedule's timezone)

**Schedule Info:**
- `{{schedule_name}}` - Name of the schedule
- `{{timezone}}` - Configured timezone (e.g., "America/Los_Angeles")

Example:

```
"Backup - {{local_date}} at {{local_time}}"
→ "Backup - 2025-12-22 at 09:00:00" (PST if timezone is America/Los_Angeles)
```

### Available Functions

Function schedules require a registered function in the `FunctionRegistry`. 

**Built-in Functions (planned):**

- `obsidian.syncTasks` - Syncs tasks from Obsidian vault with checksum-based deduplication
  - No config required
  - Returns: `{ created: number, updated: number, completed: number }`

- `tasks.cleanup` - Removes old completed/cancelled tasks
  - Config: `{ olderThanDays?: number, statuses?: string[] }`
  - Returns: `{ deleted: number }`

**Note:** These functions are not yet implemented. Until they are, use agent-based schedules for task sync and cleanup operations.

### Creating Custom Functions

To register a custom function for use in schedules:

```typescript
import { functionRegistry } from './scheduler/function-registry.js'

functionRegistry.register({
  name: 'myapp.customTask',
  description: 'Does something useful on a schedule',
  configSchema: {
    type: 'object',
    properties: {
      targetPath: { type: 'string' },
      enabled: { type: 'boolean' }
    }
  },
  handler: async (config) => {
    // Your implementation here
    console.log('Running with config:', config)
    return { status: 'success', itemsProcessed: 42 }
  }
})
```

Then create a schedule file:

```markdown
---
name: Custom Task
execution: function
function: myapp.customTask
cron: "0 * * * *"
config:
  targetPath: "/data/files"
  enabled: true
---

# Custom Task Documentation
Your notes about what this task does.
```

### Cron Expressions

Standard 5-field cron format:

```
*    *    *    *    *
┬    ┬    ┬    ┬    ┬
│    │    │    │    └─ day of week (0-7)
│    │    │    └────── month (1-12)
│    │    └─────────── day of month (1-31)
│    └──────────────── hour (0-23)
└───────────────────── minute (0-59)
```

Examples:

- `0 9 * * *` - Every day at 9 AM
- `0 9 * * 1-5` - Weekdays at 9 AM
- `*/15 * * * *` - Every 15 minutes
- `0 0 1 * *` - First day of month at midnight

### Retry Configuration

Both agent and function schedules support automatic retry on failure:

```yaml
---
name: Task With Retry
cron: "0 * * * *"
retry:
  enabled: true
  max_attempts: 3        # Total attempts (including initial)
  delay_ms: 30000        # Initial delay (30 seconds)
  backoff_multiplier: 2.0 # Each retry doubles the delay
---
```

**Retry behavior:**
- Initial execution fails → retry after 30s (attempt 2)
- Retry 1 fails → retry after 60s (attempt 3)
- Retry 2 fails → no more retries (max_attempts reached)

**Default values:**
- `enabled`: `false`
- `max_attempts`: `3`
- `delay_ms`: `60000` (1 minute)
- `backoff_multiplier`: `1.5`

## API

### `Scheduler`

```typescript
class Scheduler {
  constructor(db: Database, options?: SchedulerOptions)
  start(): void
  stop(): void
  tick(): Promise<void>
  isRunning(): boolean
}
```

### `ScheduleExecutor`

```typescript
class ScheduleExecutor {
  constructor(
    options: ScheduleExecutorOptions,
    runAgentConversationFn: typeof runAgentConversation
  )
  
  execute(schedule: Schedule, options?: ExecuteOptions): Promise<ScheduleRun>
}
```

### `getNextRunTime(cronExpr, after?)`

Calculate the next run time for a cron expression.

```typescript
import { getNextRunTime } from './cron.js'

const nextRun = getNextRunTime('0 9 * * *') // Next 9 AM
const nextRunAfter = getNextRunTime('0 9 * * *', new Date('2025-01-01'))
```

### `expandTemplate(template, schedule)`

Expand template variables in a string.

```typescript
import { expandTemplate } from './cron.js'

const expanded = expandTemplate('Backup - {{date}} at {{time}}', schedule)
```

## Implementation Details

### Scheduler Loop

1. Every `tickInterval` (default: 60 seconds), the scheduler runs a tick
2. Each tick queries for enabled schedules where `next_run_at <= now`
3. For each due schedule:
   - Calculates and updates `next_run_at` FIRST (prevents race conditions)
   - Triggers the executor with the schedule
   - Executor creates a `schedule_run` record and executes
4. Errors in individual schedules don't stop processing of other schedules

### Execution Flow

**Agent schedules:**
1. Create `schedule_run` with `status='running'`, `execution='agent'`
2. Create thread with `sourceType='schedule'`, `sourceId=schedule.id`
3. Update run with `threadId`
4. Create user message from expanded prompt template
5. Filter and auto-approve tools based on `allowedTools`
6. Run agent conversation with `clientId='schedule:{id}'`
7. Mark run as `completed` or `failed`
8. On failure: schedule retry if enabled

**Function schedules:**
1. Create `schedule_run` with `status='running'`, `execution='function'`
2. Look up function in `FunctionRegistry`
3. Execute function with config
4. Store result as JSON in `run.result`
5. Mark run as `completed` or `failed`
6. On failure: schedule retry if enabled

### Database Schema

```sql
CREATE TABLE schedules (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  execution TEXT NOT NULL DEFAULT 'agent',
  cron TEXT NOT NULL,
  timezone TEXT,
  enabled BOOLEAN NOT NULL DEFAULT true,
  
  -- Agent execution fields
  prompt TEXT,
  thread_title_template TEXT,
  allowed_tools TEXT[],
  
  -- Function execution fields
  function TEXT,
  config JSONB,
  
  -- Retry configuration
  retry_enabled BOOLEAN DEFAULT false,
  max_retries INTEGER DEFAULT 3,
  retry_delay_ms INTEGER DEFAULT 60000,
  retry_backoff_multiplier REAL DEFAULT 1.5,
  
  -- Scheduling state
  next_run_at TIMESTAMPTZ,
  last_run_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  
  -- File sync tracking
  file_path TEXT,
  file_checksum TEXT,
  synced_at TIMESTAMPTZ
);

CREATE TABLE schedule_runs (
  id TEXT PRIMARY KEY,
  schedule_id TEXT NOT NULL REFERENCES schedules(id),
  thread_id TEXT REFERENCES threads(id),
  
  status TEXT NOT NULL, -- 'running', 'completed', 'failed'
  execution TEXT NOT NULL, -- 'agent', 'function'
  
  scheduled_time TIMESTAMPTZ NOT NULL,
  triggered_by TEXT NOT NULL, -- 'cron', 'manual', 'retry'
  attempt_number INTEGER DEFAULT 1,
  retry_of_run_id TEXT REFERENCES schedule_runs(id),
  
  completed_at TIMESTAMPTZ,
  duration_ms INTEGER,
  
  -- Function execution result
  result JSONB,
  
  -- Error details
  error_message TEXT,
  error_type TEXT,
  error_stack TEXT,
  
  created_at TIMESTAMPTZ DEFAULT NOW()
);
```

### Timezone Handling

- Cron calculations use the schedule's configured `timezone` (defaults to UTC)
- Template variables support both UTC (`{{date}}`) and local time (`{{local_date}}`)
- `next_run_at` is stored in UTC in the database for consistency

### File Sync

Schedules in `.remy/schedules/*.md` are automatically synced to the database:

1. On startup and every tick, loader scans for `.md` files
2. Files are parsed for frontmatter + markdown body
3. SHA-256 checksum is calculated
4. If file is new or checksum changed, schedule is upserted
5. Deleted files don't auto-delete schedules (manual cleanup required)
