# Obsidian Task Extraction Schema

## Overview

This document defines the schema and interfaces for extracting, normalizing, and tracking tasks from Obsidian vault markdown files. The system supports:

1. Standard markdown checkboxes (`- [ ]` and `- [x]`)
2. Dataview inline field metadata (`[key:: value]`)
3. Dataview emoji shorthands (e.g., `🗓️2024-01-15`)
4. Task change detection across git commits
5. Future task database synchronization

## Design Principles

Following "A Philosophy of Software Design" principles:

- **Deep modules**: Simple interfaces hiding complex parsing logic
- **Information hiding**: Parser internals abstracted from consumers
- **Error elimination**: Graceful handling of malformed tasks
- **General purpose**: Extensible to future metadata formats

## Core Data Types

### Task Interface

The normalized task representation. This is the **primary interface** that all consumers interact with.

```typescript
/**
 * A task extracted from an Obsidian markdown file.
 * 
 * This interface represents the normalized form of a task,
 * regardless of its source format (standard checkbox, Dataview, etc.)
 */
interface Task {
  /** Unique identifier: `<file-path>:<line-number>` */
  id: string;

  /** The task title/description (stripped of metadata syntax) */
  title: string;

  /** Task completion status */
  status: TaskStatus;

  /** Source location */
  source: TaskSource;

  /** Temporal metadata */
  dates: TaskDates;

  /** Priority and organizational metadata */
  metadata: TaskMetadata;

  /** Obsidian-specific metadata */
  obsidian: ObsidianMetadata;

  /** Custom Dataview fields not covered by other properties */
  customFields: Record<string, DataviewValue>;

  /** Change tracking (populated during diff analysis) */
  tracking?: TaskTracking;
}

type TaskStatus = 
  | 'pending'      // - [ ] or any non-x status character
  | 'completed'    // - [x]
  | 'cancelled'    // - [-]
  | 'custom';      // Any other status character (e.g., >, ?, !)

interface TaskSource {
  /** Absolute or vault-relative file path */
  filePath: string;

  /** Line number (1-indexed) */
  line: number;

  /** Number of lines this task spans */
  lineCount: number;

  /** Section heading this task appears under (if any) */
  section: string | null;

  /** Block ID if defined with ^blockId syntax */
  blockId: string | null;

  /** Raw markdown text of the task */
  rawText: string;
}

interface TaskDates {
  /** When the task was created (from ➕YYYY-MM-DD or [created:: ...]) */
  created: Date | null;

  /** When the task is due (from 🗓️YYYY-MM-DD or [due:: ...]) */
  due: Date | null;

  /** When work can start (from 🛫YYYY-MM-DD or [start:: ...]) */
  start: Date | null;

  /** When work is scheduled (from ⏳YYYY-MM-DD or [scheduled:: ...]) */
  scheduled: Date | null;

  /** When the task was completed (from ✅YYYY-MM-DD or [completion:: ...]) */
  completion: Date | null;

  /** Last modification time from git */
  modified: Date | null;
}

interface TaskMetadata {
  /** Priority level (from [priority:: high] or custom logic) */
  priority: 'low' | 'medium' | 'high' | 'urgent' | null;

  /** Tags found in task text (#tag format) */
  tags: string[];

  /** Wiki links found in task text ([[link]] format) */
  links: string[];

  /** Parent task line number (for subtasks) */
  parentLine: number | null;

  /** Child task line numbers */
  childLines: number[];

  /** Indentation level (0 = root) */
  indentLevel: number;
}

interface ObsidianMetadata {
  /** Frontmatter from the file (inherited by all tasks in file) */
  frontmatter: Record<string, unknown>;

  /** File-level tags */
  fileTags: string[];

  /** File creation date */
  fileCreated: Date;

  /** File modification date */
  fileModified: Date;

  /** File basename without extension */
  fileName: string;
}

/**
 * Custom Dataview field value types
 */
type DataviewValue =
  | string
  | number
  | Date
  | boolean
  | DataviewValue[]
  | { [key: string]: DataviewValue };

interface TaskTracking {
  /** When this task was first detected */
  firstSeen: Date;

  /** Last time this task was modified */
  lastModified: Date;

  /** Change type in current analysis */
  changeType: TaskChangeType;

  /** Git commit hash where last modified */
  lastCommit: string | null;
}

type TaskChangeType =
  | 'added'         // New task
  | 'removed'       // Task deleted or moved
  | 'completed'     // Status changed to completed
  | 'uncompleted'   // Status changed from completed
  | 'modified'      // Title, metadata, or dates changed
  | 'unchanged';    // No changes detected
```

## Parsing Strategy

### Parser Interface

```typescript
/**
 * Deep module: Simple interface, complex implementation.
 * 
 * Hides all parsing complexity behind a single method.
 */
interface TaskParser {
  /**
   * Parse all tasks from a markdown file.
   * 
   * @param filePath - Path to the markdown file
   * @param content - File content
   * @param frontmatter - Parsed YAML frontmatter (if any)
   * @returns Array of normalized tasks
   */
  parse(filePath: string, content: string, frontmatter?: Record<string, unknown>): Task[];
}

/**
 * Configuration for parser behavior
 */
interface ParserConfig {
  /** Include completed tasks in results */
  includeCompleted: boolean;

  /** Minimum indentation level to parse (0 = all) */
  minIndentLevel: number;

  /** Maximum indentation level to parse (Infinity = all) */
  maxIndentLevel: number;

  /** Parse subtask relationships */
  parseHierarchy: boolean;

  /** Extract custom Dataview fields */
  extractCustomFields: boolean;

  /** Time zone for date parsing (default: UTC) */
  timezone: string;
}
```

### Parsing Algorithm

```typescript
/**
 * High-level parsing flow (implementation hidden)
 */
class MarkdownTaskParser implements TaskParser {
  parse(filePath: string, content: string, frontmatter = {}): Task[] {
    // 1. Split into lines, track line numbers
    // 2. Identify task lines (regex: /^\s*- \[.\]\s+/)
    // 3. For each task line:
    //    a. Extract checkbox status character
    //    b. Parse inline Dataview fields [key:: value]
    //    c. Parse emoji shorthands (🗓️, ✅, etc.)
    //    d. Extract tags (#tag)
    //    e. Extract wiki links ([[link]])
    //    f. Calculate indentation level
    //    g. Find section heading (look backwards for # heading)
    //    h. Identify block ID (^blockId at end)
    // 4. Build task hierarchy (parent/child relationships)
    // 5. Generate unique IDs (filePath:lineNumber)
    // 6. Return normalized Task objects
  }
}
```

### Regex Patterns

```typescript
/**
 * Parsing patterns (internal to parser implementation)
 */
const PATTERNS = {
  // Task line: "  - [ ] Task text"
  TASK_LINE: /^(\s*)- \[(.)\]\s+(.+)$/,

  // Dataview inline field: "[key:: value]"
  INLINE_FIELD: /\[([^:\]]+)::\s*([^\]]+)\]/g,

  // Emoji shorthands
  DUE_DATE: /🗓️(\d{4}-\d{2}-\d{2})/,
  COMPLETION_DATE: /✅(\d{4}-\d{2}-\d{2})/,
  CREATED_DATE: /➕(\d{4}-\d{2}-\d{2})/,
  START_DATE: /🛫(\d{4}-\d{2}-\d{2})/,
  SCHEDULED_DATE: /⏳(\d{4}-\d{2}-\d{2})/,

  // Tags: #tag or #nested/tag
  TAG: /#([a-zA-Z0-9_/-]+)/g,

  // Wiki links: [[link]] or [[link|alias]]
  WIKI_LINK: /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g,

  // Section heading: "## Section Name"
  HEADING: /^(#{1,6})\s+(.+)$/,

  // Block ID: "^block-id" at end of line
  BLOCK_ID: /\^([a-zA-Z0-9-]+)$/,
};
```

## Change Detection

### Change Detector Interface

```typescript
/**
 * Detects task changes between two states.
 * 
 * Deep module: Hides diff algorithm complexity.
 */
interface TaskChangeDetector {
  /**
   * Detect changes between old and new task sets.
   * 
   * @param oldTasks - Tasks from previous state
   * @param newTasks - Tasks from current state
   * @returns Change report with classified changes
   */
  detectChanges(oldTasks: Task[], newTasks: Task[]): TaskChangeReport;
}

interface TaskChangeReport {
  /** Summary statistics */
  summary: {
    added: number;
    removed: number;
    completed: number;
    uncompleted: number;
    modified: number;
    unchanged: number;
    total: number;
  };

  /** Detailed change sets */
  changes: {
    added: Task[];
    removed: Task[];
    completed: Task[];      // Status changed to completed
    uncompleted: Task[];    // Status changed from completed
    modified: TaskModification[];
    unchanged: Task[];
  };

  /** Analysis metadata */
  metadata: {
    analyzedAt: Date;
    oldCommit: string | null;
    newCommit: string | null;
  };
}

interface TaskModification {
  /** The task before modification */
  before: Task;

  /** The task after modification */
  after: Task;

  /** Specific fields that changed */
  changedFields: TaskFieldChange[];
}

interface TaskFieldChange {
  /** Field path (e.g., "title", "dates.due", "metadata.priority") */
  field: string;

  /** Old value */
  oldValue: unknown;

  /** New value */
  newValue: unknown;
}
```

### Change Detection Algorithm

```typescript
/**
 * Change detection strategy (implementation hidden)
 */
class TaskDiffDetector implements TaskChangeDetector {
  detectChanges(oldTasks: Task[], newTasks: Task[]): TaskChangeReport {
    // 1. Build maps by task ID
    // 2. Identify added tasks (in new, not in old)
    // 3. Identify removed tasks (in old, not in new)
    // 4. For tasks in both:
    //    a. Compare status field specifically
    //       - If old=pending, new=completed → completed
    //       - If old=completed, new=pending → uncompleted
    //    b. Deep compare all other fields
    //       - If any field differs → modified
    //       - If all match → unchanged
    // 5. Build TaskModification objects with field-level diffs
    // 6. Aggregate statistics
    // 7. Return comprehensive report
  }

  private deepCompare(task1: Task, task2: Task): TaskFieldChange[] {
    // Recursively compare all fields
    // Return list of changed field paths with old/new values
  }
}
```

## Database Sync Interface (Future)

### Sync API Design

This is a **placeholder interface** for future implementation. The actual database and sync mechanism are not yet implemented.

```typescript
/**
 * Future task database synchronization interface.
 * 
 * This interface defines the contract for syncing tasks
 * to a persistent database. Implementation TBD.
 */
interface TaskDatabase {
  /**
   * Sync tasks to database.
   * 
   * Applies changes detected by TaskChangeDetector.
   * Handles conflicts, deduplication, and history tracking.
   * 
   * @param changes - Change report from detector
   * @param options - Sync options
   * @returns Sync result with success/failure details
   */
  sync(changes: TaskChangeReport, options?: SyncOptions): Promise<SyncResult>;

  /**
   * Query tasks from database.
   * 
   * @param query - Query criteria
   * @returns Matching tasks
   */
  query(query: TaskQuery): Promise<Task[]>;

  /**
   * Get task history.
   * 
   * @param taskId - Task ID
   * @returns Historical versions of the task
   */
  getHistory(taskId: string): Promise<TaskHistory[]>;
}

interface SyncOptions {
  /** Conflict resolution strategy */
  conflictResolution: 'vault-wins' | 'db-wins' | 'manual';

  /** Create historical snapshots */
  createSnapshots: boolean;

  /** Batch size for bulk operations */
  batchSize: number;

  /** Dry run mode (don't actually write) */
  dryRun: boolean;
}

interface SyncResult {
  /** Whether sync succeeded */
  success: boolean;

  /** Number of tasks synced */
  synced: number;

  /** Number of conflicts encountered */
  conflicts: number;

  /** Errors encountered (if any) */
  errors: SyncError[];

  /** Sync duration in milliseconds */
  durationMs: number;
}

interface SyncError {
  /** Task ID that failed */
  taskId: string;

  /** Error type */
  type: 'conflict' | 'validation' | 'network' | 'unknown';

  /** Error message */
  message: string;

  /** Original error (if available) */
  cause?: Error;
}

interface TaskQuery {
  /** Filter by status */
  status?: TaskStatus | TaskStatus[];

  /** Filter by due date range */
  dueDateRange?: { start: Date; end: Date };

  /** Filter by tags (any match) */
  tags?: string[];

  /** Filter by priority */
  priority?: TaskMetadata['priority'];

  /** Filter by file path pattern */
  filePattern?: string;

  /** Full-text search in title */
  search?: string;

  /** Limit results */
  limit?: number;

  /** Offset for pagination */
  offset?: number;

  /** Sort order */
  sortBy?: 'created' | 'modified' | 'due' | 'priority';
  sortOrder?: 'asc' | 'desc';
}

interface TaskHistory {
  /** Task state at this point in history */
  task: Task;

  /** When this version was recorded */
  recordedAt: Date;

  /** Git commit hash (if available) */
  commit: string | null;

  /** Change type that created this version */
  changeType: TaskChangeType;
}
```

## Usage Examples

### Example 1: Parse Tasks from Daily Note

```typescript
import { MarkdownTaskParser } from './task-parser';

const parser = new MarkdownTaskParser({
  includeCompleted: true,
  parseHierarchy: true,
  extractCustomFields: true,
  timezone: 'America/New_York',
});

const content = `---
author: "John Doe"
date: 2024-01-15
---

# Daily Note for 2024-01-15

## Tasks
- [ ] Review pull requests [priority:: high] #work
- [x] Morning workout ✅2024-01-15 🗓️2024-01-15
- [ ] Call mom 🗓️2024-01-16
  - [ ] Ask about recipes
  - [ ] Discuss vacation plans
- [ ] Write blog post [due:: 2024-01-20] [project:: blog]

## Notes
Some regular text that won't be parsed as a task.
`;

const frontmatter = {
  author: "John Doe",
  date: "2024-01-15",
};

const tasks = parser.parse('Daily Notes/2024-01-15.md', content, frontmatter);

// Result:
// [
//   {
//     id: 'Daily Notes/2024-01-15.md:7',
//     title: 'Review pull requests',
//     status: 'pending',
//     source: {
//       filePath: 'Daily Notes/2024-01-15.md',
//       line: 7,
//       lineCount: 1,
//       section: 'Tasks',
//       blockId: null,
//       rawText: '- [ ] Review pull requests [priority:: high] #work'
//     },
//     dates: {
//       created: null,
//       due: null,
//       start: null,
//       scheduled: null,
//       completion: null,
//       modified: null
//     },
//     metadata: {
//       priority: 'high',
//       tags: ['work'],
//       links: [],
//       parentLine: null,
//       childLines: [],
//       indentLevel: 0
//     },
//     obsidian: {
//       frontmatter: { author: "John Doe", date: "2024-01-15" },
//       fileTags: [],
//       fileCreated: new Date('2024-01-15'),
//       fileModified: new Date('2024-01-15'),
//       fileName: '2024-01-15'
//     },
//     customFields: {
//       priority: 'high'
//     }
//   },
//   // ... more tasks
// ]
```

### Example 2: Detect Changes Between Commits

```typescript
import { TaskDiffDetector } from './task-detector';
import { MarkdownTaskParser } from './task-parser';

const parser = new MarkdownTaskParser();
const detector = new TaskDiffDetector();

// Parse tasks from old commit
const oldContent = `
- [ ] Task 1
- [ ] Task 2
- [x] Task 3
`;
const oldTasks = parser.parse('file.md', oldContent);

// Parse tasks from new commit
const newContent = `
- [ ] Task 1 [priority:: high]
- [x] Task 2 ✅2024-01-15
- [ ] Task 4
`;
const newTasks = parser.parse('file.md', newContent);

// Detect changes
const report = detector.detectChanges(oldTasks, newTasks);

// Result:
// {
//   summary: {
//     added: 1,        // Task 4
//     removed: 1,      // Task 3
//     completed: 1,    // Task 2
//     uncompleted: 0,
//     modified: 1,     // Task 1 (priority added)
//     unchanged: 0,
//     total: 4
//   },
//   changes: {
//     added: [/* Task 4 */],
//     removed: [/* Task 3 */],
//     completed: [/* Task 2 */],
//     uncompleted: [],
//     modified: [
//       {
//         before: /* Task 1 without priority */,
//         after: /* Task 1 with priority */,
//         changedFields: [
//           {
//             field: 'metadata.priority',
//             oldValue: null,
//             newValue: 'high'
//           }
//         ]
//       }
//     ],
//     unchanged: []
//   },
//   metadata: {
//     analyzedAt: new Date(),
//     oldCommit: 'abc123',
//     newCommit: 'def456'
//   }
// }
```

### Example 3: Future Database Sync (Placeholder)

```typescript
import { TaskDatabase } from './task-database';
import { TaskDiffDetector } from './task-detector';

// NOTE: This is a placeholder example.
// TaskDatabase implementation does not exist yet.

const detector = new TaskDiffDetector();
const db = new TaskDatabase(/* config TBD */);

// Detect changes
const report = detector.detectChanges(oldTasks, newTasks);

// Sync to database
const result = await db.sync(report, {
  conflictResolution: 'vault-wins',
  createSnapshots: true,
  batchSize: 100,
  dryRun: false,
});

if (result.success) {
  console.log(`Synced ${result.synced} tasks in ${result.durationMs}ms`);
} else {
  console.error(`Sync failed with ${result.errors.length} errors`);
  result.errors.forEach(err => {
    console.error(`  ${err.taskId}: ${err.message}`);
  });
}

// Query tasks
const upcomingTasks = await db.query({
  status: 'pending',
  dueDateRange: {
    start: new Date(),
    end: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
  },
  sortBy: 'due',
  sortOrder: 'asc',
  limit: 10,
});
```

## Edge Cases and Error Handling

### Malformed Tasks

The parser is designed to be **tolerant of malformed input**:

```typescript
// Missing closing bracket in inline field
"- [ ] Task [priority:: high"
// → Parsed as-is, no priority extracted

// Invalid date format
"- [ ] Task 🗓️2024-13-45"
// → Date parsing fails gracefully, due: null

// Mixed emoji and inline field for same property
"- [ ] Task 🗓️2024-01-15 [due:: 2024-01-20]"
// → Emoji takes precedence (first occurrence wins)

// Nested tasks without parent
"  - [ ] Indented task with no parent"
// → Still parsed, parentLine: null

// Task with no title
"- [ ] "
// → title: "" (empty string, not null)

// Invalid status character
"- [🎯] Task with emoji in checkbox"
// → status: 'custom' (any non-space, non-x character)
```

### File-Level Issues

```typescript
// File doesn't exist
parser.parse('nonexistent.md', '')
// → Returns [] (empty array)

// Invalid frontmatter YAML
const badFrontmatter = "---\ninvalid: yaml: syntax\n---"
// → Gracefully skip frontmatter parsing, proceed with tasks

// File with no tasks
parser.parse('file.md', '# Just a heading\nNo tasks here.')
// → Returns [] (empty array)

// Very large file (10,000+ tasks)
// → Parser streams line-by-line, memory-efficient
```

### Change Detection Edge Cases

```typescript
// Task ID collision (same file, same line, different content)
// → Rare but possible if file structure changes significantly
// → Detector uses content hash as tiebreaker

// Task moved to different file
// → Detected as removed from old file, added to new file
// → Future: Could use content similarity to detect moves

// Circular parent-child relationships (should be impossible)
// → Parser detects and breaks cycles during hierarchy building
```

## Implementation Notes

### Performance Considerations

- **Streaming parsing**: Process files line-by-line to handle large vaults
- **Lazy field extraction**: Only parse custom Dataview fields if `extractCustomFields: true`
- **Incremental diff**: Only compare tasks in changed files (using git diff)
- **Indexed lookups**: Use Map for O(1) task ID lookups during change detection

### Dependencies

```typescript
// Minimal external dependencies
dependencies: {
  // Date parsing and formatting
  "date-fns": "^3.0.0",
  
  // YAML frontmatter parsing
  "yaml": "^2.3.0",
  
  // Optional: Dataview value type parsing
  "obsidian-dataview": "^0.5.0" // (types only)
}
```

### Testing Strategy

```typescript
// Unit tests for each component
- TaskParser.test.ts
  - Parse standard checkboxes
  - Parse Dataview inline fields
  - Parse emoji shorthands
  - Handle malformed input
  - Build task hierarchy

- TaskChangeDetector.test.ts
  - Detect additions
  - Detect removals
  - Detect completions
  - Detect modifications
  - Handle edge cases

// Integration tests
- VaultAnalyzer.test.ts
  - Parse entire vault
  - Detect changes across commits
  - Performance benchmarks (1000+ files)

// Fixture files
- fixtures/daily-notes/2024-01-15.md
- fixtures/projects/blog-post.md
- fixtures/malformed/edge-cases.md
```

## Future Enhancements

### Planned Features

1. **Task Recurrence**: Parse recurring task syntax (e.g., `every week`, `🔁 daily`)
2. **Task Dependencies**: Parse task dependency relationships (e.g., `[depends:: [[Other Task]]]`)
3. **Smart Priority Detection**: Infer priority from language cues (e.g., "urgent", "ASAP")
4. **File Watcher Integration**: Real-time task updates via file system events
5. **Multi-vault Support**: Analyze multiple vaults simultaneously
6. **Task Templates**: Expand template syntax in task titles
7. **Natural Language Dates**: Parse "tomorrow", "next Monday", etc.

### Potential Integrations

- **Obsidian Plugins**: Tasks plugin, Dataview plugin, Calendar plugin
- **External Tools**: Todoist, Things, Notion APIs
- **LLM Analysis**: AI-powered task prioritization and categorization
- **Visualization**: Task burndown charts, timeline views

## Appendix: Dataview Field Reference

### Standard Dataview Fields

| Field Name | Syntax | Type | Example |
|------------|--------|------|---------|
| `due` | `[due:: YYYY-MM-DD]` or `🗓️YYYY-MM-DD` | Date | `[due:: 2024-01-15]` |
| `completion` | `[completion:: YYYY-MM-DD]` or `✅YYYY-MM-DD` | Date | `✅2024-01-15` |
| `created` | `[created:: YYYY-MM-DD]` or `➕YYYY-MM-DD` | Date | `➕2024-01-10` |
| `start` | `[start:: YYYY-MM-DD]` or `🛫YYYY-MM-DD` | Date | `🛫2024-01-14` |
| `scheduled` | `[scheduled:: YYYY-MM-DD]` or `⏳YYYY-MM-DD` | Date | `⏳2024-01-15` |
| `priority` | `[priority:: value]` | String | `[priority:: high]` |

### Custom Field Examples

```markdown
- [ ] Task with project [project:: blog-redesign]
- [ ] Task with estimate [estimate:: 2h]
- [ ] Task with assignee [assignee:: @john]
- [ ] Task with link [related:: [[Other Note]]]
- [ ] Task with number [score:: 85]
- [ ] Task with list [tags:: #work, #urgent]
- [ ] Task with nested object [metadata:: {owner: "John", status: "review"}]
```

### Field Value Types

Dataview supports rich value types:

- **Text**: `[key:: value]`
- **Number**: `[count:: 42]`
- **Date**: `[date:: 2024-01-15]`
- **Boolean**: `[done:: true]`
- **Duration**: `[time:: 2h30m]`
- **Link**: `[related:: [[Page]]]`
- **List**: `[tags:: tag1, tag2, tag3]`
- **Object**: `[data:: {key1: value1, key2: value2}]`

---

**Document Version**: 1.0  
**Last Updated**: 2024-01-15  
**Status**: Design Complete - Implementation Pending
