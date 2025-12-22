# Scheduler

Cron-based task scheduler for Remy Hub.

## Features

- **Cron parsing** - Supports standard cron expressions using `cron-parser`
- **Automatic scheduling** - Checks for due schedules and triggers them automatically
- **Template expansion** - Expands variables in thread titles ({{date}}, {{time}}, etc.)
- **Timezone support** - Runs in UTC for consistent scheduling across timezones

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

Schedules are stored in the database:

```typescript
await db.query(
  `
  INSERT INTO schedules (
    id, name, cron, enabled, prompt,
    thread_title_template, allowed_tools,
    next_run_at, created_at
  ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
`,
  [
    'daily-backup',
    'Daily Backup',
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

### Template Variables

Thread titles support these variables:

- `{{date}}` - Current date in YYYY-MM-DD format
- `{{datetime}}` - ISO 8601 datetime
- `{{time}}` - Current time in HH:MM:SS format
- `{{schedule_name}}` - Name of the schedule

Example:

```
"Backup - {{date}} at {{time}}"
→ "Backup - 2025-12-22 at 09:00:00"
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
   - Triggers the `onScheduleTrigger` callback
   - Calculates the next run time using the cron expression
   - Updates `last_run_at` and `next_run_at` in the database
4. Errors in individual schedules don't stop processing of other schedules

### Database Schema

```sql
CREATE TABLE schedules (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  cron TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT true,
  prompt TEXT NOT NULL,
  thread_title_template TEXT,
  allowed_tools TEXT[],
  next_run_at TIMESTAMPTZ,
  last_run_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
```

### Timezone Handling

All cron calculations use UTC to ensure consistent behavior across different server timezones.
