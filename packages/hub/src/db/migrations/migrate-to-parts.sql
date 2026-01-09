-- Migration: Migrate existing messages content and tool_calls to message_parts
-- Date: 2026-01-08
-- Epic: remy-qpgahh-mk68kmspr1u
-- Cell: remy-qpgahh-mk68kmsw87c

-- This migration transforms the existing messages.content and tool_calls data
-- into the new message_parts table structure.

-- ============================================================================
-- 1. Migrate existing message content to message_parts
-- ============================================================================

-- Insert text content from messages table as message_parts with type='text'
INSERT INTO message_parts (
  id,
  message_id,
  part_index,
  type,
  status,
  content,
  created_at
)
SELECT 
  m.id || '-text-0' as id,  -- Generate unique ID
  m.id as message_id,
  0 as part_index,  -- First part
  'text' as type,
  'completed' as status,
  m.content,
  m.created_at
FROM messages m
WHERE m.content IS NOT NULL AND m.content != '';

-- ============================================================================
-- 2. Migrate existing tool_calls to message_parts
-- ============================================================================

-- For each tool_call, we need to create TWO message_parts:
-- 1. A tool_call part (type='tool_call')
-- 2. A tool_result part (type='tool_result') if the tool has completed

-- Insert tool_call parts
INSERT INTO message_parts (
  id,
  message_id,
  part_index,
  type,
  status,
  tool_call_id,
  tool_name,
  tool_arguments,
  worker_id,
  started_at,
  completed_at,
  created_at
)
SELECT 
  tc.id as id,  -- Use tool_call id as part id
  -- Find the assistant message in the same thread created just before this tool_call
  (
    SELECT m.id 
    FROM messages m 
    WHERE m.thread_id = tc.thread_id 
      AND m.role = 'assistant'
      AND m.created_at <= tc.created_at
    ORDER BY m.created_at DESC
    LIMIT 1
  ) as message_id,
  -- Calculate part_index based on how many parts already exist for this message
  (
    SELECT COALESCE(MAX(mp.part_index), 0) + 1
    FROM message_parts mp
    WHERE mp.message_id = (
      SELECT m.id 
      FROM messages m 
      WHERE m.thread_id = tc.thread_id 
        AND m.role = 'assistant'
        AND m.created_at <= tc.created_at
      ORDER BY m.created_at DESC
      LIMIT 1
    )
  ) as part_index,
  'tool_call' as type,
  CASE 
    WHEN tc.status = 'pending' THEN 'pending'
    WHEN tc.status = 'running' THEN 'streaming'
    WHEN tc.status = 'completed' THEN 'completed'
    WHEN tc.status = 'failed' THEN 'error'
    ELSE 'completed'
  END as status,
  tc.id as tool_call_id,
  tc.tool as tool_name,
  tc.arguments as tool_arguments,
  tc.worker_id,
  tc.started_at,
  tc.completed_at,
  tc.created_at
FROM tool_calls tc;

-- Insert tool_result parts (only for completed/failed tool calls)
INSERT INTO message_parts (
  id,
  message_id,
  part_index,
  type,
  status,
  tool_call_id,
  tool_result,
  tool_error,
  worker_id,
  started_at,
  completed_at,
  created_at
)
SELECT 
  tc.id || '-result' as id,  -- Generate unique ID for result
  -- Find the assistant message in the same thread created just before this tool_call
  (
    SELECT m.id 
    FROM messages m 
    WHERE m.thread_id = tc.thread_id 
      AND m.role = 'assistant'
      AND m.created_at <= tc.created_at
    ORDER BY m.created_at DESC
    LIMIT 1
  ) as message_id,
  -- Calculate part_index (will be after the tool_call part)
  (
    SELECT COALESCE(MAX(mp.part_index), 0) + 1
    FROM message_parts mp
    WHERE mp.message_id = (
      SELECT m.id 
      FROM messages m 
      WHERE m.thread_id = tc.thread_id 
        AND m.role = 'assistant'
        AND m.created_at <= tc.created_at
      ORDER BY m.created_at DESC
      LIMIT 1
    )
  ) as part_index,
  'tool_result' as type,
  CASE 
    WHEN tc.status = 'completed' THEN 'completed'
    WHEN tc.status = 'failed' THEN 'error'
    ELSE 'completed'
  END as status,
  tc.id as tool_call_id,
  tc.result as tool_result,
  tc.error as tool_error,
  tc.worker_id,
  tc.started_at,
  tc.completed_at,
  tc.created_at
FROM tool_calls tc
WHERE tc.status IN ('completed', 'failed');

-- ============================================================================
-- 3. Update approvals table references
-- ============================================================================

-- The approvals.part_id should now reference message_parts.id
-- For existing approvals that referenced tool_calls.id, they will automatically
-- reference the corresponding message_part.id since we used tc.id as the part id

-- ============================================================================
-- 4. Verification queries (commented out - run manually if needed)
-- ============================================================================

-- Check message_parts created from messages
-- SELECT COUNT(*) as message_text_parts FROM message_parts WHERE type = 'text';

-- Check message_parts created from tool_calls
-- SELECT COUNT(*) as tool_call_parts FROM message_parts WHERE type = 'tool_call';
-- SELECT COUNT(*) as tool_result_parts FROM message_parts WHERE type = 'tool_result';

-- Check that all tool_calls have corresponding parts
-- SELECT tc.id FROM tool_calls tc 
-- LEFT JOIN message_parts mp ON mp.id = tc.id 
-- WHERE mp.id IS NULL;
