# Obsidian Tools Plugin Specification

**Status:** Draft - Design Phase  
**Date:** 2025-12-28  
**Epic:** remy-qpgahh-mjqi3hse3g3  
**Cell:** remy-qpgahh-mjqi3ht3oaq

---

## Executive Summary

This document specifies the MCP tool plugin for Obsidian vault automation. The plugin provides deep, purpose-built abstractions for common Obsidian operations needed by overnight cron jobs, such as tracking vault changes, extracting tasks, suggesting backlinks, and managing daily notes.

### Design Principles Applied

Following "A Philosophy of Software Design" (Ousterhout), this specification prioritizes:

1. **Deep Modules** - Simple interfaces hiding complex implementation
2. **Error Elimination** - Tools designed so edge cases become non-issues
3. **Information Hiding** - Obsidian-specific knowledge encapsulated within plugin
4. **Pull Complexity Down** - Tools handle complexity internally, expose simple APIs

### Integration Strategy

The plugin **complements** existing `fs:*` tools rather than replacing them:

- **Obsidian-specific operations** → `obsidian:*` tools (vault diff, task extraction, backlinks)
- **Generic file operations** → `fs:*` tools (reading arbitrary files, path operations)
- **Git operations** → `shell:exec` (checking git diff timestamps)

This avoids shallow tool proliferation while providing deep domain abstractions.

---

## Table of Contents

1. [Plugin Architecture](#1-plugin-architecture)
2. [Tool Specifications](#2-tool-specifications)
3. [Configuration](#3-configuration)
4. [Error Handling](#4-error-handling)
5. [Integration Patterns](#5-integration-patterns)
6. [Implementation Notes](#6-implementation-notes)

---

## 1. Plugin Architecture

### ToolPlugin Interface

```typescript
export class ObsidianPlugin implements ToolPlugin {
  namespace = 'obsidian'
  tools: ToolDefinition[]
  
  async init(config: unknown): Promise<void>
  async execute(toolName: string, args: unknown): Promise<ToolResult>
  async destroy(): Promise<void>
}
```

### Configuration Schema

```typescript
interface ObsidianConfig {
  /** Root path to Obsidian vault (validated on init) */
  vaultPath: string
  
  /** Pattern for daily note paths (supports date tokens) */
  dailyNotePattern?: string // default: "10 - Daily Notes/YYYY-MM-DD.md"
  
  /** Timezone for daily note date resolution */
  timezone?: string // default: "America/Los_Angeles"
  
  /** Enable git integration for change detection */
  enableGit?: boolean // default: true
  
  /** Cache directory for storing state between runs */
  cacheDir?: string // default: ".obsidian-agent-cache"
}
```

**Validation:**
- `vaultPath` must exist and be a directory
- `dailyNotePattern` validated on init (syntax check only)
- `timezone` validated against IANA timezone database
- `cacheDir` created if missing, relative to vaultPath

---

## 2. Tool Specifications

### 2.1 obsidian:get-vault-diff

**Purpose:** Get files modified/created/deleted since last run or specific timestamp.

**Design Rationale:** This is a **deep module**. The interface is simple ("give me changes since X"), but the implementation handles:
- Git history parsing
- Fallback to filesystem mtime if git unavailable
- State persistence between runs
- Filtering for markdown files only
- Path normalization

```typescript
{
  name: 'get-vault-diff',
  description: 'Get vault changes since last run or specified time. Returns modified, created, and deleted markdown files.',
  inputSchema: {
    type: 'object',
    properties: {
      since: {
        type: 'string',
        description: 'ISO 8601 timestamp or duration (e.g., "2025-12-27T00:00:00Z" or "24h"). Defaults to last run timestamp.',
      },
      includeContent: {
        type: 'boolean',
        description: 'Include file content in results (default: false)',
      },
      excludePatterns: {
        type: 'array',
        items: { type: 'string' },
        description: 'Glob patterns to exclude (e.g., ["templates/**", ".obsidian/**"])',
      },
    },
  },
  annotations: {
    readOnlyHint: true,
    idempotentHint: true,
  },
}
```

**Input Schema:**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `since` | string | No | ISO 8601 timestamp or duration (e.g., "24h", "1d"). Defaults to last run. |
| `includeContent` | boolean | No | If true, includes file content. Default: false. |
| `excludePatterns` | string[] | No | Glob patterns to exclude from results. |

**Output Schema:**

```typescript
interface VaultDiffResult {
  timestamp: string         // Current run timestamp (ISO 8601)
  since: string            // Effective "since" timestamp used
  method: 'git' | 'mtime'  // Detection method used
  changes: {
    modified: FileChange[]
    created: FileChange[]
    deleted: string[]      // Paths only (no content available)
  }
  summary: {
    totalModified: number
    totalCreated: number
    totalDeleted: number
  }
}

interface FileChange {
  path: string             // Relative to vault root
  content?: string         // Only if includeContent=true
  lastModified: string     // ISO 8601 timestamp
}
```

**Error Cases:**

| Error | Cause | Handling |
|-------|-------|----------|
| Invalid timestamp format | Malformed ISO 8601 or duration | Throw `INVALID_TIMESTAMP` |
| Git not available + no cache | First run without git | Return empty changes (define error away) |
| Vault path missing | Directory deleted | Throw `VAULT_NOT_FOUND` |

**Example Usage:**

```typescript
// First run - no prior state
const result = await plugin.execute('get-vault-diff', {})
// Returns all .md files as "created" since no prior run

// Subsequent run - automatic state tracking
const result = await plugin.execute('get-vault-diff', {})
// Returns only files changed since last successful run

// Explicit time range
const result = await plugin.execute('get-vault-diff', {
  since: '2025-12-27T00:00:00Z',
  includeContent: true,
  excludePatterns: ['templates/**', 'archive/**'],
})
```

---

### 2.2 obsidian:extract-tasks

**Purpose:** Parse Markdown files for task items using Obsidian syntax.

**Design Rationale:** This is **error elimination in action**. Instead of requiring callers to handle:
- Checkbox parsing edge cases
- Indentation tracking for nested tasks
- Metadata extraction (due dates, tags, priorities)
- File path references

...we pull all complexity down into the tool. The interface is: "give me tasks from these files" and you get structured data.

```typescript
{
  name: 'extract-tasks',
  description: 'Extract all task items from markdown files with Obsidian-specific parsing (checkboxes, metadata, tags).',
  inputSchema: {
    type: 'object',
    properties: {
      files: {
        type: 'array',
        items: { type: 'string' },
        description: 'File paths to parse (relative to vault). If omitted, scans entire vault.',
      },
      includeCompleted: {
        type: 'boolean',
        description: 'Include completed tasks ([x]) in results (default: false)',
      },
      filter: {
        type: 'object',
        description: 'Optional filters for tasks',
        properties: {
          tags: {
            type: 'array',
            items: { type: 'string' },
            description: 'Only tasks containing these tags (e.g., ["#work", "#urgent"])',
          },
          dueBefore: {
            type: 'string',
            description: 'Only tasks due before this date (ISO 8601 or natural language)',
          },
          priority: {
            type: 'array',
            items: { type: 'string', enum: ['low', 'medium', 'high', 'urgent'] },
            description: 'Only tasks with these priorities',
          },
        },
      },
    },
  },
  annotations: {
    readOnlyHint: true,
    idempotentHint: true,
  },
}
```

**Input Schema:**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `files` | string[] | No | Paths to parse. Defaults to all .md files. |
| `includeCompleted` | boolean | No | Include `[x]` tasks. Default: false. |
| `filter` | object | No | Optional filtering criteria. |
| `filter.tags` | string[] | No | Only tasks with these tags. |
| `filter.dueBefore` | string | No | Only tasks due before this date. |
| `filter.priority` | string[] | No | Only tasks with these priority levels. |

**Output Schema:**

```typescript
interface TaskExtractionResult {
  tasks: Task[]
  summary: {
    total: number
    byPriority: Record<string, number>
    byFile: Record<string, number>
  }
  scannedFiles: number
}

interface Task {
  id: string               // Stable hash of file path + line number
  text: string             // Task description (without checkbox)
  completed: boolean
  file: string             // Relative path
  line: number             // Line number in file
  indentLevel: number      // For nested tasks
  metadata: {
    tags: string[]         // Extracted #tags
    dueDate?: string       // ISO 8601 if parseable
    priority?: 'low' | 'medium' | 'high' | 'urgent'
    scheduled?: string     // ISO 8601 if scheduled date found
  }
  raw: string              // Original line from file
}
```

**Task Parsing Rules:**

1. **Checkbox detection:** `- [ ]` or `- [x]` or `- [X]`
2. **Priority indicators:**
   - `🔴` or `!!` → urgent
   - `🟠` or `!` → high
   - `🟡` → medium
   - `🟢` → low
3. **Due dates:** `📅 YYYY-MM-DD` or `due:: YYYY-MM-DD` or `[due:: YYYY-MM-DD]`
4. **Scheduled dates:** `⏳ YYYY-MM-DD` or `scheduled:: YYYY-MM-DD`
5. **Tags:** Standard `#tag` syntax

**Error Cases:**

| Error | Cause | Handling |
|-------|-------|----------|
| Invalid file path | Non-existent file in `files` array | Skip file, log warning, continue |
| Unreadable file | Permission issue | Skip file, include in warnings array |
| Invalid filter.dueBefore | Unparseable date | Throw `INVALID_DATE_FILTER` |

**Example Usage:**

```typescript
// Extract all incomplete tasks from vault
const result = await plugin.execute('extract-tasks', {})

// Get urgent tasks due soon
const result = await plugin.execute('extract-tasks', {
  filter: {
    dueBefore: '2025-12-31',
    priority: ['urgent', 'high'],
  },
})

// Scan specific files only
const result = await plugin.execute('extract-tasks', {
  files: ['Projects/Active/project-a.md', 'Daily/2025-12-28.md'],
  includeCompleted: true,
})
```

---

### 2.3 obsidian:diff-tasks

**Purpose:** Compare current task state against previous snapshot to detect changes.

**Design Rationale:** Builds on `extract-tasks` to provide **state tracking**. This is another **deep module** - the interface is "what changed?" but internally we:
- Store task snapshots in cache
- Generate stable task IDs for matching
- Detect completions, creations, modifications, deletions
- Track task movement between files

```typescript
{
  name: 'diff-tasks',
  description: 'Compare current task state against last snapshot. Returns new, completed, modified, and deleted tasks.',
  inputSchema: {
    type: 'object',
    properties: {
      baseline: {
        type: 'string',
        description: 'Baseline snapshot ID to compare against (default: last snapshot)',
      },
      createSnapshot: {
        type: 'boolean',
        description: 'Save current state as new snapshot after comparison (default: true)',
      },
      includeUnchanged: {
        type: 'boolean',
        description: 'Include tasks with no changes in result (default: false)',
      },
    },
  },
  annotations: {
    readOnlyHint: false, // Creates snapshot by default
    idempotentHint: true,
  },
}
```

**Input Schema:**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `baseline` | string | No | Snapshot ID to compare against. Defaults to most recent. |
| `createSnapshot` | boolean | No | Save current state as new snapshot. Default: true. |
| `includeUnchanged` | boolean | No | Include unchanged tasks in output. Default: false. |

**Output Schema:**

```typescript
interface TaskDiffResult {
  snapshotId: string       // Current snapshot ID
  baselineId: string       // Snapshot compared against
  timestamp: string        // ISO 8601
  changes: {
    new: Task[]            // Tasks created since baseline
    completed: Task[]      // Tasks marked complete
    modified: TaskChange[] // Tasks with text/metadata changes
    deleted: Task[]        // Tasks removed from vault
    unchanged?: Task[]     // Only if includeUnchanged=true
  }
  summary: {
    totalNew: number
    totalCompleted: number
    totalModified: number
    totalDeleted: number
  }
}

interface TaskChange {
  before: Task
  after: Task
  changes: string[]        // e.g., ["text", "dueDate", "priority"]
}
```

**Snapshot Storage:**

- Stored in `{cacheDir}/task-snapshots/`
- Filenames: `{timestamp}-{hash}.json`
- Retention: Keep last 30 snapshots (configurable)
- Format: Compressed JSON with task array

**Error Cases:**

| Error | Cause | Handling |
|-------|-------|----------|
| Baseline not found | Invalid snapshot ID | Throw `SNAPSHOT_NOT_FOUND` |
| No prior snapshots | First run | Return all tasks as "new" (define error away) |
| Corrupt snapshot | JSON parse failure | Fall back to empty baseline, log error |

**Example Usage:**

```typescript
// First run - establishes baseline
const result = await plugin.execute('diff-tasks', {})
// Returns all tasks as "new" since no prior snapshot

// Daily cron run - automatic tracking
const result = await plugin.execute('diff-tasks', {})
// Returns only tasks changed since yesterday

// Compare against specific baseline
const result = await plugin.execute('diff-tasks', {
  baseline: 'snapshot-2025-12-27-abc123',
  createSnapshot: false, // Don't update baseline
})
```

---

### 2.4 obsidian:suggest-backlinks

**Purpose:** Analyze content and suggest relevant wikilinks to create based on existing notes.

**Design Rationale:** This is **information hiding** at work. The tool encapsulates:
- Note title indexing
- Alias resolution
- TF-IDF or embedding-based relevance scoring
- Wikilink syntax generation
- De-duplication against existing links

Callers just provide content and get actionable suggestions.

```typescript
{
  name: 'suggest-backlinks',
  description: 'Analyze content and suggest relevant wikilinks to add based on existing vault notes.',
  inputSchema: {
    type: 'object',
    properties: {
      content: {
        type: 'string',
        description: 'Markdown content to analyze',
      },
      file: {
        type: 'string',
        description: 'Optional file path (for context and avoiding self-links)',
      },
      maxSuggestions: {
        type: 'number',
        description: 'Maximum suggestions to return (default: 10)',
      },
      minRelevance: {
        type: 'number',
        description: 'Minimum relevance score 0-1 (default: 0.3)',
      },
      excludeExisting: {
        type: 'boolean',
        description: 'Exclude notes already linked in content (default: true)',
      },
    },
    required: ['content'],
  },
  annotations: {
    readOnlyHint: true,
    idempotentHint: true,
  },
}
```

**Input Schema:**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `content` | string | Yes | Markdown content to analyze. |
| `file` | string | No | File path for context (prevents self-links). |
| `maxSuggestions` | number | No | Max suggestions to return. Default: 10. |
| `minRelevance` | number | No | Minimum relevance score (0-1). Default: 0.3. |
| `excludeExisting` | boolean | No | Skip already-linked notes. Default: true. |

**Output Schema:**

```typescript
interface BacklinkSuggestionsResult {
  suggestions: BacklinkSuggestion[]
  existingLinks: string[]    // Wikilinks already in content
  indexStats: {
    totalNotes: number
    totalAliases: number
    lastIndexed: string      // ISO 8601
  }
}

interface BacklinkSuggestion {
  notePath: string           // Path to note
  noteTitle: string          // Display title
  wikilink: string           // Formatted wikilink to insert
  relevance: number          // Score 0-1
  matchedTerms: string[]     // Terms that triggered suggestion
  context: string            // Snippet from target note
}
```

**Matching Algorithm:**

1. **Build index** (cached, refreshed on first call or staleness):
   - Extract all note titles and YAML frontmatter aliases
   - Tokenize and normalize (lowercase, stem)
   - Store in `{cacheDir}/backlink-index.json`

2. **Analyze content:**
   - Tokenize input content
   - Extract noun phrases and significant terms
   - Match against index using TF-IDF scoring

3. **Rank suggestions:**
   - Score = (term overlap × 0.6) + (title similarity × 0.4)
   - Filter by `minRelevance` threshold
   - Sort descending, take top `maxSuggestions`

4. **Format results:**
   - Generate wikilink syntax: `[[note title]]` or `[[path/to/note|display]]`
   - Include context snippet from target note

**Error Cases:**

| Error | Cause | Handling |
|-------|-------|----------|
| Empty content | Blank string passed | Return empty suggestions (define error away) |
| Index build failure | Vault inaccessible | Throw `INDEX_BUILD_FAILED` |

**Example Usage:**

```typescript
// Analyze daily note content
const result = await plugin.execute('suggest-backlinks', {
  content: 'Had a great meeting about project roadmap and Q1 planning...',
  file: '10 - Daily Notes/2025-12-28.md',
  maxSuggestions: 5,
})
// Returns: [{ notePath: 'Projects/Roadmap.md', wikilink: '[[Roadmap]]', ... }]
```

---

### 2.5 obsidian:inject-digest

**Purpose:** Write digest content to daily note with smart section placement.

**Design Rationale:** This tool **defines errors out of existence**. Instead of:
- Throwing if file doesn't exist → Creates it
- Throwing if section missing → Creates section
- Throwing if content exists → Updates in place

The interface is: "put this content in this section" and it just works.

```typescript
{
  name: 'inject-digest',
  description: 'Write digest content to daily note section. Creates file/section if missing, updates if exists.',
  inputSchema: {
    type: 'object',
    properties: {
      date: {
        type: 'string',
        description: 'Date for daily note (ISO 8601 or "today"). Defaults to today in configured timezone.',
      },
      section: {
        type: 'string',
        description: 'Section heading to write under (e.g., "Agent Digest")',
      },
      content: {
        type: 'string',
        description: 'Markdown content to inject',
      },
      mode: {
        type: 'string',
        enum: ['replace', 'append', 'prepend'],
        description: 'How to handle existing section content (default: replace)',
      },
      createTemplate: {
        type: 'string',
        description: 'Template to use for new daily note (optional)',
      },
    },
    required: ['section', 'content'],
  },
  annotations: {
    destructiveHint: true,
    idempotentHint: false, // Append mode is not idempotent
  },
}
```

**Input Schema:**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `date` | string | No | ISO date or "today". Defaults to today. |
| `section` | string | Yes | Heading to write under (e.g., "Agent Digest"). |
| `content` | string | Yes | Markdown content to inject. |
| `mode` | enum | No | "replace" (default), "append", or "prepend". |
| `createTemplate` | string | No | Template path if daily note needs creation. |

**Output Schema:**

```typescript
interface InjectDigestResult {
  path: string               // Daily note path
  created: boolean           // True if note was created
  sectionCreated: boolean    // True if section was created
  mode: string               // Effective mode used
  bytesWritten: number
  preview: string            // First 200 chars of final section
}
```

**Behavior:**

1. **Resolve daily note path:**
   - Parse `date` (default: today in configured timezone)
   - Apply `dailyNotePattern` template (e.g., `10 - Daily Notes/2025-12-28.md`)

2. **Create note if missing:**
   - If `createTemplate` provided, use template content
   - Otherwise, create minimal note with title heading

3. **Find or create section:**
   - Search for `## {section}` heading (case-insensitive)
   - If missing, append section at end of file

4. **Write content:**
   - **replace:** Delete existing section content, write new
   - **append:** Add new content after existing
   - **prepend:** Add new content before existing

5. **Preserve structure:**
   - Maintain heading hierarchy
   - Keep proper spacing (blank line after heading)

**Error Cases:**

| Error | Cause | Handling |
|-------|-------|----------|
| Invalid date format | Malformed ISO date | Throw `INVALID_DATE` |
| Template not found | Missing template file | Ignore template, create minimal note |
| Vault read-only | Permission issue | Throw `WRITE_PERMISSION_DENIED` |

**Example Usage:**

```typescript
// Write today's task summary
const result = await plugin.execute('inject-digest', {
  section: 'Agent Digest',
  content: '## Task Summary\n\n- 5 tasks completed\n- 3 tasks created',
  mode: 'replace',
})

// Append to specific date
const result = await plugin.execute('inject-digest', {
  date: '2025-12-27',
  section: 'Reflections',
  content: 'Automated insight from vault analysis...',
  mode: 'append',
})
```

---

### 2.6 obsidian:get-daily-note

**Purpose:** Read daily note content, creating if missing.

**Design Rationale:** Simpler version of `inject-digest` for read-heavy workflows. Follows the **error elimination** principle - if note doesn't exist, it's created with template.

```typescript
{
  name: 'get-daily-note',
  description: 'Read daily note content for specified date. Creates note from template if missing.',
  inputSchema: {
    type: 'object',
    properties: {
      date: {
        type: 'string',
        description: 'Date for daily note (ISO 8601 or "today"). Defaults to today.',
      },
      createIfMissing: {
        type: 'boolean',
        description: 'Create note if it does not exist (default: true)',
      },
      createTemplate: {
        type: 'string',
        description: 'Template path for new note (optional)',
      },
      section: {
        type: 'string',
        description: 'Only return content from specific section (optional)',
      },
    },
  },
  annotations: {
    readOnlyHint: false, // May create file
    idempotentHint: true,
  },
}
```

**Input Schema:**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `date` | string | No | ISO date or "today". Defaults to today. |
| `createIfMissing` | boolean | No | Create if missing. Default: true. |
| `createTemplate` | string | No | Template for new notes. |
| `section` | string | No | Extract only this section. |

**Output Schema:**

```typescript
interface DailyNoteResult {
  path: string               // Resolved daily note path
  exists: boolean            // False if created on demand
  created: boolean           // True if note was created
  content: string            // Full content or section content
  metadata: {
    created: string          // ISO 8601
    modified: string         // ISO 8601
    size: number             // Bytes
  }
}
```

**Behavior:**

1. **Resolve path** from date + `dailyNotePattern`
2. **Check existence:**
   - If exists: read and return
   - If missing and `createIfMissing=true`: create from template
   - If missing and `createIfMissing=false`: return exists=false, content=""
3. **Extract section** if `section` param provided
4. **Return metadata** (file stats)

**Error Cases:**

| Error | Cause | Handling |
|-------|-------|----------|
| Invalid date | Malformed date string | Throw `INVALID_DATE` |
| Template not found | Missing template file | Ignore, create minimal note |
| Section not found | Section doesn't exist | Return empty string (define error away) |

**Example Usage:**

```typescript
// Get today's daily note
const result = await plugin.execute('get-daily-note', {})

// Get specific date without creating
const result = await plugin.execute('get-daily-note', {
  date: '2025-12-25',
  createIfMissing: false,
})

// Get only "Tasks" section
const result = await plugin.execute('get-daily-note', {
  section: 'Tasks',
})
```

---

## 3. Configuration

### Plugin Initialization

The plugin is initialized with configuration during worker startup:

```typescript
const config: ObsidianConfig = {
  vaultPath: '/Users/tangdrew/obsidian',
  dailyNotePattern: '10 - Daily Notes/YYYY-MM-DD.md',
  timezone: 'America/Los_Angeles',
  enableGit: true,
  cacheDir: '.obsidian-agent-cache',
}

await plugin.init(config)
```

### Config Validation

On `init()`:

1. **Validate vaultPath:**
   - Check existence
   - Verify it's a directory
   - Check read permissions
   - Throw `INVALID_VAULT_PATH` if fails

2. **Validate dailyNotePattern:**
   - Check syntax (must contain YYYY, MM, DD tokens)
   - Test resolution for current date
   - Throw `INVALID_PATTERN` if fails

3. **Validate timezone:**
   - Check against IANA timezone database
   - Throw `INVALID_TIMEZONE` if not recognized

4. **Setup cacheDir:**
   - Create `{vaultPath}/{cacheDir}` if missing
   - Verify write permissions
   - Initialize subdirectories: `task-snapshots/`, `indices/`, `state/`

5. **Git detection:**
   - If `enableGit=true`, check for `.git/` in vault
   - If missing, log warning and disable git features
   - Don't throw error (graceful degradation)

### Runtime Config Access

All tools access config via `this.config` after initialization. Config is immutable after `init()`.

---

## 4. Error Handling

### Error Taxonomy

Following the **define errors out of existence** principle, errors fall into three categories:

#### 1. Unrecoverable Errors (Throw)

These indicate misconfiguration or environmental issues that prevent tool execution:

| Error Code | Cause | User Action |
|------------|-------|-------------|
| `INVALID_VAULT_PATH` | Vault directory missing/inaccessible | Fix vault path in config |
| `WRITE_PERMISSION_DENIED` | No write access to vault | Fix permissions |
| `INVALID_TIMEZONE` | Unrecognized timezone | Use valid IANA timezone |
| `INVALID_DATE` | Malformed date parameter | Fix date format |
| `SNAPSHOT_NOT_FOUND` | Invalid baseline ID | Use valid snapshot ID |

#### 2. Recoverable Errors (Log & Continue)

These are handled gracefully by the tool:

| Situation | Handling |
|-----------|----------|
| File not found | Skip file, include in warnings |
| Template missing | Create minimal content without template |
| Corrupt cache | Rebuild cache from vault |
| Git unavailable | Fall back to filesystem mtime |

#### 3. Non-Errors (Design Eliminated)

These aren't errors at all, by design:

| Situation | Handling |
|-----------|----------|
| No prior snapshots | Return all tasks as "new" |
| Empty content for backlinks | Return empty suggestions |
| Section missing in daily note | Create section |
| Daily note missing | Create from template |
| No vault changes | Return empty changes array |

### Error Response Format

When throwing errors, use structured format:

```typescript
interface ToolError {
  message: string
  code: string
  details?: unknown
}
```

Example:

```typescript
throw {
  message: 'Vault directory not found: /invalid/path',
  code: 'INVALID_VAULT_PATH',
  details: { configuredPath: '/invalid/path' },
}
```

### Warnings

Non-fatal issues are returned in result:

```typescript
interface ToolResult {
  // ... normal result fields
  warnings?: Array<{
    code: string
    message: string
    context?: unknown
  }>
}
```

---

## 5. Integration Patterns

### 5.1 Integration with Existing Tools

The Obsidian plugin complements existing `fs:*` tools:

| Operation | Tool to Use | Rationale |
|-----------|-------------|-----------|
| Read arbitrary file | `fs:read` | Generic file reading |
| Write arbitrary file | `fs:write` | Generic file writing |
| List vault files | `fs:list` | Generic directory listing |
| Search by pattern | `fs:search` or `grep` | Generic search |
| **Read daily note** | `obsidian:get-daily-note` | Obsidian-specific (template, date resolution) |
| **Write digest** | `obsidian:inject-digest` | Obsidian-specific (section handling) |
| **Extract tasks** | `obsidian:extract-tasks` | Obsidian-specific (checkbox syntax, metadata) |
| **Track changes** | `obsidian:get-vault-diff` | Obsidian-specific (git integration, state) |

**Guideline:** Use `obsidian:*` tools when Obsidian-specific knowledge is required (templates, task syntax, wikilinks). Use `fs:*` for generic file operations.

### 5.2 Common Workflow Patterns

#### Pattern 1: Overnight Digest Generation

```typescript
// 1. Get vault changes since yesterday
const diff = await execute('obsidian:get-vault-diff', {
  since: '24h',
  includeContent: false,
})

// 2. Get task changes
const taskDiff = await execute('obsidian:diff-tasks', {})

// 3. Generate summary (using LLM)
const summary = await generateSummary(diff, taskDiff)

// 4. Inject into today's daily note
await execute('obsidian:inject-digest', {
  section: 'Agent Digest',
  content: summary,
  mode: 'replace',
})
```

#### Pattern 2: Task Tracking

```typescript
// Extract incomplete tasks
const tasks = await execute('obsidian:extract-tasks', {
  includeCompleted: false,
  filter: {
    dueBefore: '2025-12-31',
    priority: ['urgent', 'high'],
  },
})

// Process tasks...

// Track changes daily
const changes = await execute('obsidian:diff-tasks', {})

// Alert on new high-priority tasks
const urgent = changes.new.filter(t => t.metadata.priority === 'urgent')
```

#### Pattern 3: Backlink Enhancement

```typescript
// Get recent notes
const diff = await execute('obsidian:get-vault-diff', {
  since: '7d',
  includeContent: true,
})

// For each new note
for (const file of diff.changes.created) {
  // Get backlink suggestions
  const suggestions = await execute('obsidian:suggest-backlinks', {
    content: file.content,
    file: file.path,
    maxSuggestions: 5,
  })
  
  // Present to user or auto-inject
}
```

### 5.3 State Management

The plugin maintains state in `{vaultPath}/{cacheDir}/`:

```
.obsidian-agent-cache/
├── state/
│   └── last-diff-timestamp.json      # For get-vault-diff
├── task-snapshots/
│   ├── 2025-12-27T00-00-00Z-abc.json
│   ├── 2025-12-28T00-00-00Z-def.json
│   └── latest.json                    # Symlink to most recent
├── indices/
│   ├── backlink-index.json           # For suggest-backlinks
│   └── backlink-index-meta.json      # Index metadata
└── .gitignore                         # Ignore cache in git
```

**State Persistence:**

- State is written after successful tool execution
- State is read-only during execution (no locking needed for single-threaded cron)
- State files are JSON for debuggability
- Cache directory is gitignored by plugin

**State Cleanup:**

The plugin does NOT auto-clean state. Cleanup is external:

```bash
# Manual cleanup (delete old snapshots)
find .obsidian-agent-cache/task-snapshots/ -mtime +30 -delete
```

Future enhancement: Add `obsidian:cleanup-cache` tool.

---

## 6. Implementation Notes

### 6.1 Dependencies

The plugin requires:

- **Bun runtime** - File I/O, glob matching
- **chrono-node** (optional) - Natural language date parsing for task due dates
- **luxon** - Timezone-aware date handling
- **gray-matter** (optional) - YAML frontmatter parsing for aliases
- **@git/utils** or shell - Git history parsing (if enableGit=true)

### 6.2 Performance Considerations

#### Caching Strategy

- **Backlink index:** Rebuild if >24h old or vault has >10% new files
- **Task snapshots:** Store full state, diff in memory (don't diff on disk)
- **Git operations:** Cache git log results for duration of tool call

#### Lazy Loading

- Don't build indices on `init()`, only on first tool use
- Use streaming for large file operations
- Parse markdown incrementally for task extraction

#### Optimization Targets

| Operation | Target | Strategy |
|-----------|--------|----------|
| `extract-tasks` on 1000 files | <5s | Parallel file reading, incremental parsing |
| `suggest-backlinks` index build | <3s | Cache index, incremental updates |
| `get-vault-diff` with git | <2s | Use `git diff --name-status`, not full log |
| `inject-digest` | <500ms | Single file write, minimal parsing |

### 6.3 Testing Strategy

Following **characterization testing** principles:

1. **Integration tests** for each tool:
   - Create fixture vault with known structure
   - Execute tool, assert output shape
   - Verify state persistence

2. **Edge case tests:**
   - Empty vault
   - Vault with no markdown files
   - Corrupted cache files
   - Missing git repo
   - Invalid date formats

3. **Regression tests:**
   - Task parsing variations
   - Daily note template edge cases
   - Timezone boundary cases (midnight transitions)

### 6.4 Security Considerations

#### Path Validation

All file operations must validate paths:

```typescript
function validatePath(targetPath: string, vaultPath: string): string {
  const resolved = resolve(vaultPath, targetPath)
  const rel = relative(vaultPath, resolved)
  
  if (rel.startsWith('..') || isAbsolute(rel)) {
    throw { code: 'PATH_ESCAPE', message: 'Path escape attempt' }
  }
  
  return resolved
}
```

#### Content Sanitization

When injecting content:

- Don't execute code in frontmatter
- Escape special characters in wikilinks
- Validate markdown structure

#### Git Safety

- Never execute arbitrary git commands from user input
- Use `--no-pager` flag for git commands
- Don't expose full git history (sensitive info)

### 6.5 Future Enhancements

Beyond v1 scope, consider:

1. **obsidian:link-graph** - Generate graph data for visualization
2. **obsidian:search-semantic** - Vector-based semantic search
3. **obsidian:cleanup-cache** - Cache management tool
4. **obsidian:validate-links** - Find broken wikilinks
5. **obsidian:extract-calendar** - Parse calendar events from notes

---

## Appendix: Complete Type Definitions

```typescript
import type { ToolDefinition, ToolPlugin, ToolResult } from '@remy/core'

export interface ObsidianConfig {
  vaultPath: string
  dailyNotePattern?: string
  timezone?: string
  enableGit?: boolean
  cacheDir?: string
}

export interface VaultDiffResult extends ToolResult {
  timestamp: string
  since: string
  method: 'git' | 'mtime'
  changes: {
    modified: FileChange[]
    created: FileChange[]
    deleted: string[]
  }
  summary: {
    totalModified: number
    totalCreated: number
    totalDeleted: number
  }
}

export interface FileChange {
  path: string
  content?: string
  lastModified: string
}

export interface TaskExtractionResult extends ToolResult {
  tasks: Task[]
  summary: {
    total: number
    byPriority: Record<string, number>
    byFile: Record<string, number>
  }
  scannedFiles: number
}

export interface Task {
  id: string
  text: string
  completed: boolean
  file: string
  line: number
  indentLevel: number
  metadata: {
    tags: string[]
    dueDate?: string
    priority?: 'low' | 'medium' | 'high' | 'urgent'
    scheduled?: string
  }
  raw: string
}

export interface TaskDiffResult extends ToolResult {
  snapshotId: string
  baselineId: string
  timestamp: string
  changes: {
    new: Task[]
    completed: Task[]
    modified: TaskChange[]
    deleted: Task[]
    unchanged?: Task[]
  }
  summary: {
    totalNew: number
    totalCompleted: number
    totalModified: number
    totalDeleted: number
  }
}

export interface TaskChange {
  before: Task
  after: Task
  changes: string[]
}

export interface BacklinkSuggestionsResult extends ToolResult {
  suggestions: BacklinkSuggestion[]
  existingLinks: string[]
  indexStats: {
    totalNotes: number
    totalAliases: number
    lastIndexed: string
  }
}

export interface BacklinkSuggestion {
  notePath: string
  noteTitle: string
  wikilink: string
  relevance: number
  matchedTerms: string[]
  context: string
}

export interface InjectDigestResult extends ToolResult {
  path: string
  created: boolean
  sectionCreated: boolean
  mode: string
  bytesWritten: number
  preview: string
}

export interface DailyNoteResult extends ToolResult {
  path: string
  exists: boolean
  created: boolean
  content: string
  metadata: {
    created: string
    modified: string
    size: number
  }
}

export class ObsidianPlugin implements ToolPlugin {
  namespace = 'obsidian'
  tools: ToolDefinition[]
  
  async init(config: unknown): Promise<void>
  async execute(toolName: string, args: unknown): Promise<ToolResult>
  async destroy(): Promise<void>
}
```

---

## Document History

- **2025-12-28:** Initial draft (design phase)
