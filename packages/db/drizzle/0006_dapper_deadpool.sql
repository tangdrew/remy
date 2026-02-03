ALTER TABLE "client_subscriptions" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "clients" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "session_mappings" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tool_calls" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "client_subscriptions" CASCADE;--> statement-breakpoint
DROP TABLE "clients" CASCADE;--> statement-breakpoint
DROP TABLE "session_mappings" CASCADE;--> statement-breakpoint
DROP TABLE "tool_calls" CASCADE;--> statement-breakpoint
ALTER TABLE "tasks" DROP CONSTRAINT "tasks_thread_id_threads_id_fk";
--> statement-breakpoint
ALTER TABLE "threads" DROP CONSTRAINT "threads_task_id_tasks_id_fk";
--> statement-breakpoint
DROP INDEX "idx_tasks_due";--> statement-breakpoint
DROP INDEX "idx_tasks_scheduled_at";--> statement-breakpoint
DROP INDEX "idx_tasks_source";--> statement-breakpoint
DROP INDEX "idx_tasks_sort_order";--> statement-breakpoint
ALTER TABLE "tasks" ALTER COLUMN "status" SET DEFAULT 'pending';--> statement-breakpoint
ALTER TABLE "tasks" ALTER COLUMN "status" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "tasks" ALTER COLUMN "priority" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "tasks" ALTER COLUMN "agent_actionable" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "approvals" ADD COLUMN "requested_paths" jsonb;--> statement-breakpoint
ALTER TABLE "approvals" ADD COLUMN "remember_scope" text;--> statement-breakpoint
CREATE INDEX "idx_tasks_obsidian_file" ON "tasks" USING btree ("obsidian_file","obsidian_line");