# Obsidian Integration & Scheduled Functions Migration Plan

This document outlines the implementation plan for porting two features from `packages/hub` to `packages/app`:

1. **Obsidian Vault Integration** - Bidirectional task sync with Obsidian markdown files
2. **Scheduled Functions** - Direct function execution for deterministic scheduled operations

## Current State

### Already in Place (App Package)

- **Database schema** (`src/db/schema.ts`):
  - `schedules` table with `execution`, `function`, `function_config` columns
  - `schedule_runs` table with `execution`, `result` columns
  - `tasks` table exists in Zero schema with Obsidian columns (`obsidian_file`, `obsidian_line`, `obsidian_checksum`, `obsidian_synced_at`)

- **Scheduler executor** (`src/scheduler/executor.ts`):
  - Handles agent-based schedule execution
  - Currently throws error for function execution (line 126-129)

- **Configuration files** (`.remy/`):
  - `.remy/plugins/obsidian.md` - Obsidian plugin configuration
  - `.remy/schedules/task-sync.md` - Task sync schedule using `obsidian.syncTasks` function

### Existing Configuration

**Obsidian Plugin Config** (`.remy/plugins/obsidian.md`):
```yaml
vaultPath: ~/Library/Mobile Documents/iCloud~md~obsidian/Documents/tangdrew
dailyNotePattern: "10 - Daily Notes/YYYY-MM-DD.md"
timezone: America/Los_Angeles
enableGit: true
taskSync:
  enabled: true
  watchPatterns:
    - "10 - Daily Notes/*.md"
    - "Projects/**/*.md"
  ignorePatterns:
    - "Templates/**"
    - ".obsidian/**"
    - ".git/**"
    - ".trash/**"
  debounceMs: 2000
  minIntervalMs: 10000
  writeBackEnabled: true
```

**Task Sync Schedule** (`.remy/schedules/task-sync.md`):
```yaml
name: Obsidian Task Sync
execution: function
function: obsidian.syncTasks
cron: "*/5 * * * *"
timezone: America/Los_Angeles
enabled: true
retry:
  enabled: true
  max_attempts: 3
  delay_ms: 30000
  backoff_multiplier: 2.0
```

---

## Feature 1: Scheduled Functions

### Overview

Add support for executing registered functions on a schedule, as an alternative to agent-based execution. Functions are deterministic, fast, and don't use LLM tokens.

### New Files

```
packages/app/src/scheduler/
├── functions/
│   ├── registry.ts          # FunctionRegistry class
│   ├── index.ts              # Built-in function registration
│   └── task-cleanup.ts       # Task cleanup function
```

### Implementation

#### 1. Function Registry (`src/scheduler/functions/registry.ts`)

```typescript
export interface ScheduledFunction<TConfig = unknown, TResult = unknown> {
  name: string
  description: string
  configSchema?: object  // JSON schema for validation
  handler: (config?: TConfig) => Promise<TResult>
}

export class FunctionRegistry {
  private functions = new Map<string, ScheduledFunction>()

  register<TConfig, TResult>(fn: ScheduledFunction<TConfig, TResult>): void {
    this.functions.set(fn.name, fn as ScheduledFunction)
  }

  get(name: string): ScheduledFunction | undefined {
    return this.functions.get(name)
  }

  list(): ScheduledFunction[] {
    return Array.from(this.functions.values())
  }

  has(name: string): boolean {
    return this.functions.has(name)
  }
}

export const functionRegistry = new FunctionRegistry()
```

#### 2. Built-in Functions (`src/scheduler/functions/index.ts`)

```typescript
import { functionRegistry } from './registry'
import { getDb } from '@/db/instance'

// Context injection for functions that need DB access
let _db: ReturnType<typeof getDb> | null = null

export function setFunctionContext(db: ReturnType<typeof getDb>): void {
  _db = db
}

export function registerBuiltinFunctions(): void {
  // Task cleanup function
  functionRegistry.register({
    name: 'tasks.cleanup',
    description: 'Remove completed and cancelled tasks older than specified days',
    configSchema: {
      type: 'object',
      properties: {
        olderThanDays: { type: 'number', default: 30 },
        statuses: { type: 'array', items: { type: 'string' }, default: ['done', 'cancelled'] },
      },
    },
    handler: async (config?: { olderThanDays?: number; statuses?: string[] }) => {
      // Implementation
    },
  })

  // Obsidian sync function (registered when Obsidian plugin is enabled)
  // See Feature 2 below
}
```

#### 3. Executor Changes (`src/scheduler/executor.ts`)

Add function execution branch:

```typescript
import { functionRegistry } from './functions/registry'

export async function executeScheduleRun(scheduleId: string, runId: string): Promise<void> {
  const schedule = await getSchedule(scheduleId)

  if (schedule.execution === 'function') {
    await executeFunctionSchedule(schedule, runId)
  } else {
    await executeAgentSchedule(schedule, runId)
  }
}

async function executeFunctionSchedule(schedule: Schedule, runId: string): Promise<void> {
  const startTime = Date.now()

  const fn = functionRegistry.get(schedule.function!)
  if (!fn) {
    throw new Error(`Function not found: ${schedule.function}`)
  }

  const config = schedule.function_config as Record<string, unknown> | undefined
  const result = await fn.handler(config)

  await updateScheduleRun(runId, {
    status: 'completed',
    completedAt: new Date(),
    durationMs: Date.now() - startTime,
    result: JSON.stringify(result),
  })
}
```

#### 4. API Endpoint (`src/routes/api/scheduler/functions.ts`)

```typescript
export const GET = createAPIHandler(async () => {
  const functions = functionRegistry.list().map(fn => ({
    name: fn.name,
    description: fn.description,
    configSchema: fn.configSchema,
  }))
  return Response.json({ functions })
})
```

### Tasks

- [ ] Create `src/scheduler/functions/registry.ts` - FunctionRegistry class
- [ ] Create `src/scheduler/functions/index.ts` - Registration and context setup
- [ ] Create `src/scheduler/functions/task-cleanup.ts` - Task cleanup function
- [ ] Update `src/scheduler/executor.ts` - Add function execution branch
- [ ] Add `updateScheduleRun` to support `result` field
- [ ] Create `src/routes/api/scheduler/functions.ts` - List functions endpoint
- [ ] Register functions on server startup in `src/server.ts`
- [ ] Update schedule form UI to support function selection (optional, can be deferred)

---

## Feature 2: Obsidian Vault Integration

### Overview

Bidirectional synchronization between Obsidian markdown files and the Remy task database:

1. **Read**: Parse tasks from markdown files using checkbox syntax (`- [ ]`, `- [x]`, `- [-]`)
2. **Watch**: Monitor vault for file changes, debounce and rate-limit syncs
3. **Sync**: Upsert tasks to database with checksum-based change detection
4. **Write-back**: Update markdown checkboxes when tasks are completed in Remy

### New Files

```
packages/app/src/plugins/
└── obsidian/
    ├── index.ts              # ObsidianPlugin class - lifecycle & file watching
    ├── config.ts             # Configuration types and validation
    ├── parser.ts             # Markdown task parser
    ├── sync-engine.ts        # Sync logic (vault → DB)
    ├── write-back.ts         # Write-back logic (DB → vault)
    └── types.ts              # Type definitions
```

### Implementation

#### 1. Configuration Types (`src/plugins/obsidian/config.ts`)

```typescript
export interface TaskSyncConfig {
  enabled: boolean
  watchPatterns: string[]      // Default: ['**/*.md']
  ignorePatterns: string[]     // Default: ['.obsidian/**', '.git/**', '.trash/**']
  debounceMs: number           // Default: 2000
  minIntervalMs: number        // Default: 10000
  writeBackEnabled: boolean    // Default: true
}

export interface ObsidianConfig {
  vaultPath: string
  dailyNotePattern?: string
  timezone?: string
  enableGit?: boolean
  cacheDir?: string
  taskSync?: TaskSyncConfig
}

export function loadObsidianConfig(): ObsidianConfig | null {
  // Load from .remy/plugins/obsidian.md
  // Parse YAML frontmatter
  // Expand ~ in vaultPath
  // Validate required fields
}
```

#### 2. Task Parser (`src/plugins/obsidian/parser.ts`)

Port the parser from `packages/tools/src/obsidian/parser/task-parser.ts`:

```typescript
export interface ParsedTask {
  id: string                    // filepath:linenum
  title: string
  description: string | null
  status: 'pending' | 'completed' | 'cancelled'
  source: {
    filePath: string
    line: number
    lineCount: number
    section: string | null
    blockId: string | null
    rawText: string
  }
  dates: {
    due: Date | null
    scheduled: Date | null
    created: Date | null
    completed: Date | null
  }
  metadata: {
    priority: 'low' | 'medium' | 'high' | 'urgent' | null
    tags: string[]
    project: string | null
  }
}

export class MarkdownTaskParser {
  // Regex patterns
  private static TASK_LINE = /^(\s*)- \[(.)\]\s*(.*)$/
  private static DUE_DATE = /🗓️(\d{4}-\d{2}-\d{2})/
  private static SCHEDULED_DATE = /⏳(\d{4}-\d{2}-\d{2})/
  private static CREATED_DATE = /➕(\d{4}-\d{2}-\d{2})/
  private static COMPLETION_DATE = /✅(\d{4}-\d{2}-\d{2})/
  private static PRIORITY = /\[priority::\s*(low|medium|high|urgent)\]/i
  private static TAGS = /#([\w-]+)/g
  private static BLOCK_ID = /\^([\w-]+)$/

  parseFile(filePath: string, content: string): ParsedTask[]
  parseLine(line: string, lineNum: number, filePath: string): ParsedTask | null
}
```

#### 3. Sync Engine (`src/plugins/obsidian/sync-engine.ts`)

```typescript
import { createHash } from 'crypto'

export interface SyncResult {
  created: number
  updated: number
  deleted: number
  unchanged: number
  filesProcessed: number
  errors: Array<{ file: string; error: string }>
}

export class ObsidianSyncEngine {
  constructor(
    private config: ObsidianConfig,
    private db: AppDatabase
  ) {}

  /**
   * Full sync - scan all watched files
   */
  async fullSync(): Promise<SyncResult> {
    const files = await this.getWatchedFiles()
    return this.syncFiles(files)
  }

  /**
   * Incremental sync - process only changed files
   */
  async incrementalSync(changedFiles: string[]): Promise<SyncResult> {
    return this.syncFiles(changedFiles)
  }

  private async syncFiles(files: string[]): Promise<SyncResult> {
    const result: SyncResult = { created: 0, updated: 0, deleted: 0, unchanged: 0, filesProcessed: 0, errors: [] }

    for (const file of files) {
      try {
        const tasks = await this.parseTasksFromFile(file)
        for (const task of tasks) {
          await this.syncTask(task, result)
        }
        result.filesProcessed++
      } catch (error) {
        result.errors.push({ file, error: String(error) })
      }
    }

    return result
  }

  private async syncTask(task: ParsedTask, result: SyncResult): Promise<void> {
    const checksum = this.calculateChecksum(task.source.rawText)
    const sourceId = `${task.source.filePath}:${task.source.line}`

    const existing = await this.findTaskBySourceId(sourceId)

    if (!existing) {
      await this.createTask(task, checksum)
      result.created++
    } else if (existing.obsidian_checksum !== checksum) {
      // Check for conflicts (DB updated after last sync)
      if (this.shouldObsidianWin(existing, task)) {
        await this.updateTask(existing.id, task, checksum)
        result.updated++
      } else {
        // DB wins - will be written back
        result.unchanged++
      }
    } else {
      result.unchanged++
    }
  }

  private calculateChecksum(text: string): string {
    return createHash('sha256').update(text).digest('hex').slice(0, 16)
  }
}
```

#### 4. Write-Back Module (`src/plugins/obsidian/write-back.ts`)

```typescript
export class ObsidianWriteBack {
  private pendingWrites = new Set<string>()

  constructor(private config: ObsidianConfig) {}

  /**
   * Check if a file has a pending write (to prevent sync loops)
   */
  hasPendingWrite(filePath: string): boolean {
    return this.pendingWrites.has(filePath)
  }

  /**
   * Clear pending write flag after sync processes it
   */
  clearPendingWrite(filePath: string): void {
    this.pendingWrites.delete(filePath)
  }

  /**
   * Write task status back to markdown file
   */
  async writeBackStatus(
    filePath: string,
    lineNumber: number,
    newStatus: 'done' | 'cancelled'
  ): Promise<void> {
    const fullPath = this.resolvePath(filePath)
    const content = await Bun.file(fullPath).text()
    const lines = content.split('\n')

    const line = lines[lineNumber - 1]
    if (!line) return

    // Replace checkbox character
    const newChar = newStatus === 'done' ? 'x' : '-'
    const newLine = line.replace(/- \[.\]/, `- [${newChar}]`)

    if (newLine !== line) {
      lines[lineNumber - 1] = newLine
      this.pendingWrites.add(filePath)
      await Bun.write(fullPath, lines.join('\n'))
    }
  }
}
```

#### 5. Obsidian Plugin (`src/plugins/obsidian/index.ts`)

```typescript
import { watch, type FSWatcher } from 'fs'
import picomatch from 'picomatch'

export class ObsidianPlugin {
  private watcher: FSWatcher | null = null
  private syncEngine: ObsidianSyncEngine
  private writeBack: ObsidianWriteBack
  private state = {
    watching: false,
    lastSyncAt: null as Date | null,
    debounceTimer: null as NodeJS.Timeout | null,
    changedFiles: new Set<string>(),
  }

  constructor(
    private config: ObsidianConfig,
    private db: AppDatabase
  ) {
    this.syncEngine = new ObsidianSyncEngine(config, db)
    this.writeBack = new ObsidianWriteBack(config)
  }

  /**
   * Start file watching and initial sync
   */
  async start(): Promise<void> {
    if (!this.config.taskSync?.enabled) return

    // Initial sync
    await this.syncEngine.fullSync()

    // Start file watcher
    this.watcher = watch(
      this.config.vaultPath,
      { recursive: true },
      (eventType, filename) => this.handleFileChange(eventType, filename)
    )

    this.state.watching = true
    console.log(`[obsidian] Watching vault: ${this.config.vaultPath}`)
  }

  /**
   * Stop file watching
   */
  stop(): void {
    if (this.watcher) {
      this.watcher.close()
      this.watcher = null
    }
    this.state.watching = false
  }

  private handleFileChange(eventType: string, filename: string | null): void {
    if (!filename) return
    if (!this.shouldWatch(filename)) return
    if (this.writeBack.hasPendingWrite(filename)) {
      this.writeBack.clearPendingWrite(filename)
      return
    }

    this.state.changedFiles.add(filename)
    this.scheduleSync()
  }

  private scheduleSync(): void {
    // Debounce
    if (this.state.debounceTimer) {
      clearTimeout(this.state.debounceTimer)
    }

    this.state.debounceTimer = setTimeout(async () => {
      // Rate limit
      const now = Date.now()
      const minInterval = this.config.taskSync?.minIntervalMs ?? 10000
      if (this.state.lastSyncAt && now - this.state.lastSyncAt.getTime() < minInterval) {
        // Reschedule
        this.scheduleSync()
        return
      }

      const files = Array.from(this.state.changedFiles)
      this.state.changedFiles.clear()

      const result = await this.syncEngine.incrementalSync(files)
      this.state.lastSyncAt = new Date()

      console.log(`[obsidian] Synced ${result.filesProcessed} files: ${result.created} created, ${result.updated} updated`)
    }, this.config.taskSync?.debounceMs ?? 2000)
  }

  private shouldWatch(filename: string): boolean {
    const watchPatterns = this.config.taskSync?.watchPatterns ?? ['**/*.md']
    const ignorePatterns = this.config.taskSync?.ignorePatterns ?? []

    const isWatched = watchPatterns.some(p => picomatch(p)(filename))
    const isIgnored = ignorePatterns.some(p => picomatch(p)(filename))

    return isWatched && !isIgnored
  }
}
```

#### 6. Register Obsidian Sync Function

In `src/scheduler/functions/index.ts`:

```typescript
import { obsidianPlugin } from '@/plugins/obsidian'

export function registerObsidianFunctions(): void {
  if (!obsidianPlugin) return

  functionRegistry.register({
    name: 'obsidian.syncTasks',
    description: 'Sync tasks from Obsidian vault to database with checksum-based deduplication',
    configSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: async () => {
      return obsidianPlugin.syncEngine.fullSync()
    },
  })
}
```

#### 7. Task Service Integration

Hook into task updates to trigger write-back:

```typescript
// In task mutation handler or service
async function updateTask(taskId: string, updates: TaskUpdates): Promise<Task> {
  const task = await db.update(tasks).set(updates).where(eq(tasks.id, taskId)).returning()

  // Write back to Obsidian if status changed to done/cancelled
  if (updates.status && ['done', 'cancelled'].includes(updates.status)) {
    if (task.obsidian_file && task.obsidian_line) {
      await obsidianPlugin?.writeBack.writeBackStatus(
        task.obsidian_file,
        task.obsidian_line,
        updates.status as 'done' | 'cancelled'
      )
    }
  }

  return task
}
```

### Tasks

- [ ] Create `src/plugins/obsidian/types.ts` - Type definitions
- [ ] Create `src/plugins/obsidian/config.ts` - Config loading from `.remy/plugins/obsidian.md`
- [ ] Create `src/plugins/obsidian/parser.ts` - Markdown task parser
- [ ] Create `src/plugins/obsidian/sync-engine.ts` - Sync logic with checksum detection
- [ ] Create `src/plugins/obsidian/write-back.ts` - Write-back with loop prevention
- [ ] Create `src/plugins/obsidian/index.ts` - ObsidianPlugin with file watching
- [ ] Register `obsidian.syncTasks` function in scheduler functions
- [ ] Hook task status changes to trigger write-back
- [ ] Add Obsidian sync status to Settings UI (optional)
- [ ] Initialize Obsidian plugin on server startup

---

## Database Schema

The schema already supports both features. The `tasks` table has:

```typescript
// Zero schema - already present
obsidian_file: string | null      // Absolute path to .md file
obsidian_line: number | null      // Line number (1-indexed)
obsidian_checksum: string | null  // SHA256 hash for change detection
obsidian_synced_at: number | null // Timestamp of last sync
```

The `schedules` table has:

```typescript
// Zero schema - already present
execution: string          // 'agent' | 'function'
function: string | null    // Function registry key
function_config: json      // Function configuration
```

The `schedule_runs` table has:

```typescript
// Zero schema - already present
execution: string          // 'agent' | 'function'
result: json | null        // JSON result for function runs
```

**No database migrations required.**

---

## Dependencies

New npm packages needed:

```bash
bun add picomatch
bun add -d @types/picomatch
```

---

## Implementation Order

### Phase 1: Scheduled Functions (Simpler, enables Phase 2)

1. Create function registry
2. Add task cleanup function
3. Update executor for function execution
4. Add API endpoint for listing functions
5. Test with existing `task-sync.md` schedule (will fail until Phase 2)

### Phase 2: Obsidian Integration

1. Create config loader
2. Port task parser
3. Implement sync engine
4. Implement write-back
5. Create Obsidian plugin with file watching
6. Register `obsidian.syncTasks` function
7. Hook task updates for write-back
8. Test full bidirectional sync

---

## Testing

### Scheduled Functions

- Function registry: register, get, list, has
- Task cleanup: deletes old tasks, respects config
- Executor: routes to correct execution path

### Obsidian Integration

- Parser: extracts tasks correctly, handles edge cases
- Sync engine: creates new, updates changed, skips unchanged
- Checksum: detects content changes
- Write-back: updates checkboxes, prevents sync loops
- File watcher: debounces, rate limits, filters patterns

---

## Estimated Effort

| Component | Files | Lines (est.) |
|-----------|-------|--------------|
| Function Registry | 3 | ~150 |
| Executor Updates | 1 | ~50 |
| API Endpoint | 1 | ~30 |
| Obsidian Config | 1 | ~80 |
| Obsidian Parser | 1 | ~200 |
| Obsidian Sync Engine | 1 | ~250 |
| Obsidian Write-Back | 1 | ~80 |
| Obsidian Plugin | 1 | ~150 |
| Task Service Hook | 1 | ~30 |
| **Total** | **11** | **~1020** |
