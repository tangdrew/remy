-- Migration: Add message_parts table and update messages/approvals tables
-- Date: 2026-01-08
-- Epic: remy-qpgahh-mk68kmspr1u
-- Cell: remy-qpgahh-mk68kmsw87c

-- This migration adds the schema changes for the hybrid Zero + SSE streaming implementation

-- ============================================================================
-- 1. Update messages table - add status and error columns
-- ============================================================================

ALTER TABLE messages ADD COLUMN status TEXT NOT NULL DEFAULT 'completed';
ALTER TABLE messages ADD COLUMN error TEXT;

-- Add index for status queries
CREATE INDEX idx_messages_status ON messages(status);

-- ============================================================================
-- 2. Create message_parts table
-- ============================================================================

CREATE TABLE message_parts (
  id TEXT PRIMARY KEY NOT NULL,
  message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  part_index INTEGER NOT NULL,
  
  -- Part type and status
  type TEXT NOT NULL,  -- 'text' | 'tool_call' | 'tool_result' | 'reasoning'
  status TEXT NOT NULL DEFAULT 'completed',  -- 'pending' | 'streaming' | 'completed' | 'error'
  
  -- Content (for text, reasoning, tool_result)
  content TEXT,
  
  -- Tool call fields (when type = 'tool_call')
  tool_call_id TEXT,  -- Unique ID for linking tool_call to tool_result
  tool_name TEXT,
  tool_arguments JSONB,
  
  -- Tool result fields (when type = 'tool_result')  
  tool_result JSONB,
  tool_error JSONB,
  
  -- Worker assignment (for tool execution)
  worker_id TEXT,
  started_at TIMESTAMP,
  completed_at TIMESTAMP,
  
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  
  -- Constraints
  CONSTRAINT message_parts_message_id_part_index_unique UNIQUE(message_id, part_index)
);

-- Create indexes
CREATE INDEX idx_parts_message ON message_parts(message_id, part_index);
CREATE INDEX idx_parts_type_status ON message_parts(type, status);  -- For worker polling
CREATE INDEX idx_parts_tool_call_id ON message_parts(tool_call_id);  -- For linking call to result

-- ============================================================================
-- 3. Update approvals table - rename call_id to part_id
-- ============================================================================

ALTER TABLE approvals RENAME COLUMN call_id TO part_id;

-- Note: part_id now conceptually references message_parts.id instead of tool_calls.id
-- However, we're not adding a foreign key constraint because:
-- 1. The tool_calls table will continue to exist during the transition
-- 2. We want flexibility in the migration process
