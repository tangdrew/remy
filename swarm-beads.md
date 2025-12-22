# Swarm Beads Architecture

This document describes how the swarm-tools plugin (opencode-swarm-plugin) implements beads-like issue tracking, including storage architecture, data models, and APIs.

## Overview

The swarm-tools plugin implements its own beads-like system called "Hive" - it's **not** using the `bd` CLI from [steveyegge/beads](https://github.com/steveyegge/beads). Instead, it's a reimplementation with:

- Different storage backend (PGLite instead of SQLite)
- Different directory (`.hive/` instead of `.beads/`)
- MCP tools instead of CLI commands
- Event-sourced architecture

## Storage Architecture

### Primary Storage: PGLite

The source of truth is a **PGLite database** (embedded Postgres) stored in the system temp directory:

```
$TMPDIR/opencode-<project-name>-<hash>/streams/
```

Example path:

```
/var/folders/.../opencode-remy-3cf00d93/streams/
```

#### Path Generation Logic

```typescript
import { createHash } from "node:crypto";
import { basename, join } from "node:path";
import { tmpdir } from "node:os";

function getProjectTempDirName(projectPath: string): string {
  const projectName = basename(projectPath);
  const hash = createHash("sha256")
    .update(projectPath)
    .digest("hex")
    .slice(0, 8);
  const safeName = projectName
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .slice(0, 32);
  return `opencode-${safeName}-${hash}`;
}

function getDatabasePath(projectPath: string): string {
  const dirName = getProjectTempDirName(projectPath);
  return join(tmpdir(), dirName, "streams");
}
```

### Secondary Storage: JSONL

The `.hive/issues.jsonl` file is used for:

- Git synchronization (committed to repo)
- Portability between machines
- Backup/restore

**Important**: JSONL is NOT the source of truth during runtime. It's synced from PGLite via `hive_sync`.

### Auto-Migration

On first use, if the PGLite database is empty but `.hive/issues.jsonl` exists, the system auto-imports from JSONL.

## Database Schema

### Tables

```sql
-- Main cells/beads table
CREATE TABLE cells (
  id TEXT PRIMARY KEY,
  project_key TEXT NOT NULL,
  type TEXT NOT NULL,           -- 'bug', 'feature', 'task', 'epic', 'chore'
  status TEXT NOT NULL,         -- 'open', 'in_progress', 'blocked', 'closed'
  title TEXT NOT NULL,
  description TEXT,
  priority INTEGER DEFAULT 2,   -- 0-3 (0=highest, 3=lowest)
  parent_id TEXT,               -- For epic children
  assignee TEXT,
  created_at BIGINT NOT NULL,   -- Unix timestamp in milliseconds
  updated_at BIGINT NOT NULL,
  closed_at BIGINT
);

-- Legacy alias (same data)
CREATE TABLE beads AS SELECT * FROM cells;

-- Dependencies between cells
CREATE TABLE bead_dependencies (
  id TEXT PRIMARY KEY,
  cell_id TEXT NOT NULL,
  depends_on_id TEXT NOT NULL,
  relationship TEXT NOT NULL,   -- 'blocks', 'requires', etc.
  created_at BIGINT NOT NULL
);

-- Labels
CREATE TABLE bead_labels (
  cell_id TEXT NOT NULL,
  label TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  PRIMARY KEY (cell_id, label)
);

-- Comments
CREATE TABLE bead_comments (
  id TEXT PRIMARY KEY,
  cell_id TEXT NOT NULL,
  author TEXT NOT NULL,
  body TEXT NOT NULL,
  parent_id TEXT,
  created_at BIGINT NOT NULL,
  updated_at BIGINT
);

-- Dirty tracking for JSONL sync
CREATE TABLE dirty_beads (
  cell_id TEXT PRIMARY KEY,
  marked_at BIGINT NOT NULL
);

-- Blocked status cache
CREATE TABLE blocked_beads_cache (
  cell_id TEXT PRIMARY KEY,
  is_blocked BOOLEAN NOT NULL,
  blocker_ids TEXT,             -- JSON array of blocking cell IDs
  updated_at BIGINT NOT NULL
);
```

### Swarm Coordination Tables

```sql
-- Event store for swarm coordination
CREATE TABLE events (
  id SERIAL PRIMARY KEY,
  type TEXT NOT NULL,
  project_key TEXT NOT NULL,
  timestamp BIGINT NOT NULL,
  sequence INTEGER,
  data JSONB,
  created_at TIMESTAMP DEFAULT NOW()
);

-- Registered agents
CREATE TABLE agents (
  id TEXT PRIMARY KEY,
  project_key TEXT NOT NULL,
  name TEXT NOT NULL,
  status TEXT DEFAULT 'active',
  created_at BIGINT NOT NULL,
  last_seen BIGINT
);

-- Agent messages
CREATE TABLE messages (
  id SERIAL PRIMARY KEY,
  from_agent TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  thread_id TEXT,
  importance TEXT DEFAULT 'normal',
  ack_required BOOLEAN DEFAULT FALSE,
  created_at BIGINT NOT NULL
);

-- File reservations
CREATE TABLE reservations (
  id SERIAL PRIMARY KEY,
  agent_id TEXT NOT NULL,
  path TEXT NOT NULL,
  exclusive BOOLEAN DEFAULT TRUE,
  reason TEXT,
  ttl_seconds INTEGER,
  created_at BIGINT NOT NULL,
  released_at BIGINT
);

-- Swarm checkpoints (for recovery)
CREATE TABLE swarm_contexts (
  id TEXT PRIMARY KEY,
  project_key TEXT NOT NULL,
  epic_id TEXT,
  bead_id TEXT,
  strategy TEXT,
  files TEXT,                   -- JSON array
  dependencies TEXT,            -- JSON array
  directives TEXT,              -- JSON object
  recovery TEXT,                -- JSON object with progress info
  checkpointed_at BIGINT
);
```

## Data Models

### Cell (Issue/Bead)

```typescript
interface Cell {
  id: string; // e.g., "bd-qpgahh-mjghgvzszg8"
  project_key: string; // Absolute path to project
  type: "bug" | "feature" | "task" | "epic" | "chore";
  status: "open" | "in_progress" | "blocked" | "closed";
  title: string;
  description: string | null;
  priority: number; // 0 (urgent) to 3 (low)
  parent_id: string | null; // Epic ID if this is a subtask
  assignee: string | null;
  created_at: number; // Unix ms timestamp
  updated_at: number;
  closed_at: number | null;
}
```

### ID Format

Cell IDs follow the pattern: `{prefix}-{project-hash}-{timestamp}{random}`

- **prefix**: Project name slugified (from package.json) or "cell"
- **project-hash**: 6-char hash of project path
- **timestamp**: Base36 encoded timestamp
- **random**: 3 random base36 chars

Example: `bd-qpgahh-mjghgvzszg8`

### JSONL Format

Each line in `.hive/issues.jsonl` is a JSON object:

```json
{
  "id": "bd-qpgahh-mjghgvzszg8",
  "title": "Phase 1: Foundation",
  "description": "Initialize Bun monorepo...",
  "status": "closed",
  "priority": 1,
  "issue_type": "epic",
  "created_at": "2025-12-22T01:34:34.744Z",
  "updated_at": "2025-12-22T01:56:36.145Z",
  "closed_at": "2025-12-22T01:56:36.145Z",
  "parent_id": null,
  "dependencies": [],
  "metadata": {}
}
```

**Note**: JSONL uses `issue_type` while the database uses `type`.

## MCP Tools API

The swarm-tools plugin exposes these MCP tools:

### hive_query

Query cells with filters.

```typescript
// Parameters
{
  status?: "open" | "in_progress" | "blocked" | "closed";
  type?: "bug" | "feature" | "task" | "epic" | "chore";
  ready?: boolean;    // Only unblocked cells
  limit?: number;     // Default: 20
}

// Returns: JSON array of cells
```

### hive_create

Create a new cell.

```typescript
// Parameters
{
  title: string;
  type?: "bug" | "feature" | "task" | "epic" | "chore";  // Default: "task"
  priority?: number;  // 0-3, default: 2
  description?: string;
  parent_id?: string; // For epic children
}

// Returns: Created cell as JSON
```

### hive_create_epic

Create an epic with subtasks atomically.

```typescript
// Parameters
{
  epic_title: string;
  epic_description?: string;
  subtasks: Array<{
    title: string;
    priority?: number;
    files?: string[];
  }>;
  strategy?: "file-based" | "feature-based" | "risk-based";
}

// Returns: { success: true, epic: Cell, subtasks: Cell[] }
```

### hive_update

Update a cell's status, description, or priority.

```typescript
// Parameters
{
  id: string;         // Full ID or partial hash
  status?: "open" | "in_progress" | "blocked" | "closed";
  description?: string;
  priority?: number;
}

// Returns: Updated cell as JSON
```

### hive_close

Close a cell with a reason.

```typescript
// Parameters
{
  id: string;
  reason: string;
}

// Returns: Confirmation message
```

### hive_start

Mark a cell as in-progress (shortcut for update).

```typescript
// Parameters
{
  id: string;
}

// Returns: Confirmation message
```

### hive_ready

Get the next ready (unblocked, highest priority) cell.

```typescript
// Parameters: none

// Returns: Cell as JSON or "No ready cells"
```

### hive_sync

Sync cells to JSONL and push to git.

```typescript
// Parameters
{
  auto_pull?: boolean;  // Default: true
}

// Returns: Sync status message
```

## Querying PGLite Directly

### Connection Example

```typescript
import { PGlite } from "@electric-sql/pglite";
import { createHash } from "node:crypto";
import { basename, join } from "node:path";
import { tmpdir } from "node:os";

function getDbPath(projectPath: string): string {
  const projectName = basename(projectPath);
  const hash = createHash("sha256")
    .update(projectPath)
    .digest("hex")
    .slice(0, 8);
  const safeName = projectName
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .slice(0, 32);
  const dirName = `opencode-${safeName}-${hash}`;
  return join(tmpdir(), dirName, "streams");
}

async function queryCells(projectPath: string) {
  const dbPath = getDbPath(projectPath);
  const db = new PGlite(`file://${dbPath}`);

  const result = await db.query(
    `
    SELECT id, title, status, priority, type, parent_id,
           to_timestamp(created_at/1000) as created,
           to_timestamp(updated_at/1000) as updated
    FROM cells 
    WHERE project_key = $1
    ORDER BY priority ASC, created_at DESC
  `,
    [projectPath],
  );

  await db.close();
  return result.rows;
}
```

### Useful Queries

```sql
-- All open cells ordered by priority
SELECT * FROM cells
WHERE status != 'closed'
ORDER BY priority ASC, created_at DESC;

-- Cells by epic (parent)
SELECT * FROM cells
WHERE parent_id = 'epic-id-here'
ORDER BY priority ASC;

-- Epic progress
SELECT
  parent_id as epic_id,
  COUNT(*) as total,
  COUNT(*) FILTER (WHERE status = 'closed') as completed
FROM cells
WHERE parent_id IS NOT NULL
GROUP BY parent_id;

-- Blocked cells with blockers
SELECT c.*, bbc.blocker_ids
FROM cells c
JOIN blocked_beads_cache bbc ON c.id = bbc.cell_id
WHERE bbc.is_blocked = true;

-- Recent activity
SELECT * FROM cells
ORDER BY updated_at DESC
LIMIT 10;

-- Dirty cells (pending sync)
SELECT c.* FROM cells c
JOIN dirty_beads db ON c.id = db.cell_id;
```

## Event Types

The swarm system uses event sourcing. Key event types:

```typescript
// Cell lifecycle
type CellEvent =
  | { type: "cell_created"; cell_id: string; title: string; ... }
  | { type: "cell_updated"; cell_id: string; changes: Record<string, {old: any, new: any}>; }
  | { type: "cell_status_changed"; cell_id: string; from_status: string; to_status: string; }
  | { type: "cell_closed"; cell_id: string; reason: string; }
  | { type: "cell_reopened"; cell_id: string; }
  | { type: "cell_deleted"; cell_id: string; }
  | { type: "cell_dependency_added"; cell_id: string; dependency: { target: string; type: string }; }
  | { type: "cell_label_added"; cell_id: string; label: string; }
  | { type: "cell_comment_added"; cell_id: string; author: string; body: string; };

// Swarm coordination
type SwarmEvent =
  | { type: "agent_registered"; agent_id: string; name: string; }
  | { type: "message_sent"; from_agent: string; subject: string; body: string; }
  | { type: "file_reserved"; agent_id: string; path: string; exclusive: boolean; }
  | { type: "file_released"; agent_id: string; path: string; }
  | { type: "swarm_checkpointed"; bead_id: string; epic_id: string; recovery: object; }
  | { type: "decomposition_generated"; epic_id: string; task: string; strategy: string; subtasks: object[]; };
```

## Compatibility with bd CLI

The `bd` CLI from steveyegge/beads can partially work with swarm-tools data:

```bash
# Use BEADS_DIR to point to .hive
BEADS_DIR=.hive bd list --no-db

# This reads from .hive/issues.jsonl
# Requires running hive_sync first to flush PGLite → JSONL
```

### Limitations

- `bd` expects `.beads/` directory by default
- `bd` uses SQLite, swarm-tools uses PGLite
- `beads-ui` (the web UI) doesn't support `BEADS_DIR` override
- JSONL is not real-time (must sync first)

## File Locations Summary

| Data                     | Location                                  | Format            |
| ------------------------ | ----------------------------------------- | ----------------- |
| Primary DB               | `$TMPDIR/opencode-<name>-<hash>/streams/` | PGLite (Postgres) |
| Git sync                 | `.hive/issues.jsonl`                      | JSONL             |
| Memories                 | `.hive/memories.jsonl`                    | JSONL             |
| Config                   | `.hive/config.yaml` (if exists)           | YAML              |
| Project DB (alternative) | `.opencode/streams/`                      | PGLite            |

## Building a UI

### Recommended Approach

1. **Query PGLite directly** for real-time data
2. **Watch for changes** via polling or PGLite's notify mechanism
3. **Use the MCP tools** for mutations (to ensure proper event emission)

### API Endpoints to Implement

```
GET  /api/cells                    - List all cells
GET  /api/cells?status=open        - Filter by status
GET  /api/cells?type=epic          - Filter by type
GET  /api/cells/:id                - Get single cell
GET  /api/cells/:id/children       - Get epic's children
GET  /api/epics                    - List epics with progress
GET  /api/stats                    - Dashboard statistics
POST /api/cells                    - Create cell (via MCP)
PUT  /api/cells/:id                - Update cell (via MCP)
POST /api/sync                     - Trigger hive_sync
```

### Real-time Updates

Options for live updates:

1. **Polling**: Query PGLite every N seconds
2. **File watching**: Watch `.hive/issues.jsonl` for changes
3. **PGLite LISTEN/NOTIFY**: Use Postgres notify for changes

### Dependencies

```json
{
  "@electric-sql/pglite": "^0.3.14"
}
```

## References

- [swarm-tools repo](https://github.com/joelhooks/swarm-tools)
- [beads repo](https://github.com/steveyegge/beads)
- [beads-ui repo](https://github.com/mantoni/beads-ui)
- [PGLite docs](https://pglite.dev/)
