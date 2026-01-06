-- Migration: Add epoch tracking to outbox and create manifest tables
-- Date: 2026-01-06
-- Epic: remy-qpgahh-mk2wkeq3vg0

-- ============================================================================
-- 1. Add epoch tracking columns to outbox table
-- ============================================================================

-- Add epoch column (default 1 for backward compatibility)
ALTER TABLE outbox ADD COLUMN epoch INTEGER NOT NULL DEFAULT 1;

-- Add schema version column (default 1)
ALTER TABLE outbox ADD COLUMN schema_version INTEGER NOT NULL DEFAULT 1;

-- Add compacted_at column for tracking compaction operations
ALTER TABLE outbox ADD COLUMN compacted_at TEXT;

-- Create index for epoch-based queries
CREATE INDEX idx_outbox_epoch ON outbox(stream_name, epoch, id);

-- ============================================================================
-- 2. Create stream_manifest table
-- ============================================================================

CREATE TABLE stream_manifest (
  stream_name TEXT PRIMARY KEY,
  
  -- Epoch tracking
  current_epoch INTEGER NOT NULL DEFAULT 1,
  
  -- Offset boundaries
  earliest_offset TEXT NOT NULL DEFAULT '-1',
  latest_offset TEXT,
  
  -- Snapshot tracking
  latest_snapshot_offset TEXT,
  latest_snapshot_epoch INTEGER,
  latest_snapshot_event_count INTEGER,
  
  -- Retention policy (JSON)
  retention_policy TEXT,
  
  -- Compaction history
  last_compacted_at TEXT,
  compaction_count INTEGER NOT NULL DEFAULT 0,
  
  -- Stats
  total_events_published INTEGER NOT NULL DEFAULT 0,
  total_events_compacted INTEGER NOT NULL DEFAULT 0,
  
  -- Timestamps
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Create index for finding streams needing compaction
CREATE INDEX idx_manifest_compaction ON stream_manifest(last_compacted_at, current_epoch);

-- ============================================================================
-- 3. Create compaction_history table
-- ============================================================================

CREATE TABLE compaction_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  stream_name TEXT NOT NULL,
  
  -- Epoch transition
  from_epoch INTEGER NOT NULL,
  to_epoch INTEGER NOT NULL,
  
  -- Offset range compacted
  from_offset TEXT NOT NULL,
  to_offset TEXT NOT NULL,
  
  -- Snapshot info
  snapshot_offset TEXT,
  snapshot_event_count INTEGER,
  
  -- Metrics
  events_removed INTEGER NOT NULL,
  events_retained INTEGER NOT NULL,
  duration_ms INTEGER,
  
  -- Status ('success' | 'failed' | 'rolled_back')
  status TEXT NOT NULL,
  error_message TEXT,
  
  -- Timestamps
  started_at TEXT NOT NULL,
  completed_at TEXT
);

-- Create index for querying compaction history by stream
CREATE INDEX idx_compaction_history_stream ON compaction_history(stream_name, started_at);

-- ============================================================================
-- 4. Populate stream_manifest for existing streams
-- ============================================================================

INSERT INTO stream_manifest (stream_name, current_epoch, earliest_offset, created_at, updated_at)
SELECT DISTINCT 
  stream_name,
  1 as current_epoch,
  '-1' as earliest_offset,
  MIN(created_at) as created_at,
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now') as updated_at
FROM outbox
GROUP BY stream_name;
