DROP INDEX "idx_schedule_runs_schedule_id";--> statement-breakpoint
DROP INDEX "idx_schedule_runs_status";--> statement-breakpoint
DROP INDEX "idx_schedules_lock";--> statement-breakpoint
DROP INDEX "idx_tasks_due";--> statement-breakpoint
DROP INDEX "idx_tasks_sort_order";--> statement-breakpoint
DROP INDEX "idx_tasks_source";--> statement-breakpoint
DROP INDEX "idx_tasks_status";--> statement-breakpoint
DROP INDEX "idx_tool_calls_status";--> statement-breakpoint
DROP INDEX "idx_tool_calls_thread";--> statement-breakpoint
DROP INDEX "idx_parts_message";--> statement-breakpoint
DROP INDEX "idx_parts_tool_call_id";--> statement-breakpoint
DROP INDEX "idx_parts_type_status";--> statement-breakpoint
DROP INDEX "idx_messages_status";--> statement-breakpoint
DROP INDEX "idx_messages_thread";--> statement-breakpoint
DROP INDEX "idx_threads_status";--> statement-breakpoint
DROP INDEX "idx_approvals_status";--> statement-breakpoint
DROP INDEX "idx_habits_enabled";--> statement-breakpoint
DROP INDEX "idx_habit_entries_date";--> statement-breakpoint
DROP INDEX "idx_habit_entries_habit_date";--> statement-breakpoint
CREATE INDEX "idx_tasks_scheduled_at" ON "tasks" USING btree ("scheduled_at");--> statement-breakpoint
CREATE INDEX "idx_schedule_runs_schedule_id" ON "schedule_runs" USING btree ("schedule_id","started_at");--> statement-breakpoint
CREATE INDEX "idx_schedule_runs_status" ON "schedule_runs" USING btree ("status","started_at");--> statement-breakpoint
CREATE INDEX "idx_schedules_lock" ON "schedules" USING btree ("enabled","next_run_at","locked_by");--> statement-breakpoint
CREATE INDEX "idx_tasks_due" ON "tasks" USING btree ("due_at");--> statement-breakpoint
CREATE INDEX "idx_tasks_sort_order" ON "tasks" USING btree ("sort_order");--> statement-breakpoint
CREATE INDEX "idx_tasks_source" ON "tasks" USING btree ("source","source_id");--> statement-breakpoint
CREATE INDEX "idx_tasks_status" ON "tasks" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_tool_calls_status" ON "tool_calls" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_tool_calls_thread" ON "tool_calls" USING btree ("thread_id");--> statement-breakpoint
CREATE INDEX "idx_parts_message" ON "message_parts" USING btree ("message_id","part_index");--> statement-breakpoint
CREATE INDEX "idx_parts_tool_call_id" ON "message_parts" USING btree ("tool_call_id");--> statement-breakpoint
CREATE INDEX "idx_parts_type_status" ON "message_parts" USING btree ("type","status");--> statement-breakpoint
CREATE INDEX "idx_messages_status" ON "messages" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_messages_thread" ON "messages" USING btree ("thread_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_threads_status" ON "threads" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_approvals_status" ON "approvals" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_habits_enabled" ON "habits" USING btree ("enabled");--> statement-breakpoint
CREATE INDEX "idx_habit_entries_date" ON "habit_entries" USING btree ("date");--> statement-breakpoint
CREATE INDEX "idx_habit_entries_habit_date" ON "habit_entries" USING btree ("habit_id","date");