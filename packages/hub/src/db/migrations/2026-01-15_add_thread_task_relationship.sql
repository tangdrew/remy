-- Add task relationship to threads for Focus Mode
-- Links threads to tasks (one task -> many threads)
ALTER TABLE threads ADD COLUMN IF NOT EXISTS task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL;

-- Add waiting state fields for human-in-the-loop patterns
ALTER TABLE threads ADD COLUMN IF NOT EXISTS waiting_reason TEXT;
ALTER TABLE threads ADD COLUMN IF NOT EXISTS waiting_since TIMESTAMP;
ALTER TABLE threads ADD COLUMN IF NOT EXISTS waiting_type TEXT;

-- Add index for task lookups
CREATE INDEX IF NOT EXISTS idx_threads_task_id ON threads(task_id);
