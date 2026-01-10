-- Migration: Drop legacy outbox/compaction tables
-- Date: 2026-01-09
-- Phase: Zero Sync Migration Phase 5 Cleanup
--
-- These tables were part of the legacy SQLite/outbox/durable-streams architecture.
-- Zero Sync now handles all data synchronization via Postgres logical replication.

-- Drop indexes first
DROP INDEX IF EXISTS idx_outbox_epoch;
DROP INDEX IF EXISTS idx_outbox_unpublished;
DROP INDEX IF EXISTS idx_manifest_compaction;
DROP INDEX IF EXISTS idx_compaction_history_stream;

-- Drop tables (in reverse dependency order)
DROP TABLE IF EXISTS compaction_history;
DROP TABLE IF EXISTS stream_manifest;
DROP TABLE IF EXISTS outbox;
