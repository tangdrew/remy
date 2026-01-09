-- Current sql file was generated after introspecting the database
-- If you want to run this migration please uncomment this code before executing migrations
/*
CREATE TABLE "clients" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text,
	"secret_hash" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "messages" (
	"id" text PRIMARY KEY NOT NULL,
	"thread_id" text NOT NULL,
	"role" text NOT NULL,
	"content" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "schedules" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"cron" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"prompt" text NOT NULL,
	"thread_title_template" text,
	"allowed_tools" jsonb,
	"next_run_at" timestamp,
	"last_run_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"type" text DEFAULT 'recurring' NOT NULL,
	"run_at" timestamp,
	"timezone" text DEFAULT 'America/New_York' NOT NULL,
	"execution" text DEFAULT 'agent' NOT NULL,
	"function" text,
	"function_config" jsonb,
	"retry_enabled" boolean DEFAULT false NOT NULL,
	"max_retries" integer DEFAULT 3 NOT NULL,
	"retry_delay_ms" integer DEFAULT 60000 NOT NULL,
	"retry_backoff_multiplier" real DEFAULT 2 NOT NULL,
	"locked_by" text,
	"locked_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "schedule_runs" (
	"id" text PRIMARY KEY NOT NULL,
	"schedule_id" text NOT NULL,
	"execution" text DEFAULT 'agent' NOT NULL,
	"thread_id" text,
	"result" jsonb,
	"started_at" timestamp NOT NULL,
	"completed_at" timestamp,
	"duration_ms" integer,
	"status" text NOT NULL,
	"error_type" text,
	"error_message" text,
	"error_stack" text,
	"attempt_number" integer DEFAULT 1 NOT NULL,
	"retry_of_run_id" text,
	"triggered_by" text DEFAULT 'cron' NOT NULL,
	"scheduled_time" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session_mappings" (
	"id" text PRIMARY KEY NOT NULL,
	"thread_id" text NOT NULL,
	"opencode_session_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tasks" (
	"id" text PRIMARY KEY NOT NULL,
	"source" text NOT NULL,
	"source_id" text,
	"title" text NOT NULL,
	"description" text,
	"status" text DEFAULT 'inbox' NOT NULL,
	"priority" integer DEFAULT 0,
	"due_at" timestamp,
	"scheduled_at" timestamp,
	"project" text,
	"tags" jsonb,
	"obsidian_file" text,
	"obsidian_line" integer,
	"obsidian_checksum" text,
	"obsidian_synced_at" timestamp,
	"thread_id" text,
	"agent_actionable" integer DEFAULT 0,
	"sort_order" text,
	"completed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "client_subscriptions" (
	"client_id" text PRIMARY KEY NOT NULL,
	"thread_id" text NOT NULL,
	"subscribed_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "threads" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text,
	"status" text DEFAULT 'active' NOT NULL,
	"source_type" text NOT NULL,
	"source_id" text,
	"is_title_generated" boolean DEFAULT false,
	"tool_config" jsonb,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "workers" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text,
	"secret_hash" text NOT NULL,
	"platform" jsonb,
	"capabilities" jsonb,
	"tools" jsonb,
	"status" text DEFAULT 'offline' NOT NULL,
	"last_heartbeat" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "approvals" (
	"id" text PRIMARY KEY NOT NULL,
	"thread_id" text NOT NULL,
	"call_id" text NOT NULL,
	"tool" text NOT NULL,
	"arguments" jsonb NOT NULL,
	"summary" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"decided_by" text,
	"decided_at" timestamp,
	"expires_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tool_calls" (
	"id" text PRIMARY KEY NOT NULL,
	"thread_id" text NOT NULL,
	"tool" text NOT NULL,
	"arguments" jsonb NOT NULL,
	"worker_id" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"result" jsonb,
	"error" jsonb,
	"started_at" timestamp,
	"completed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "outbox" (
	"id" serial PRIMARY KEY NOT NULL,
	"stream_name" text NOT NULL,
	"event_json" jsonb NOT NULL,
	"txid" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"published_at" timestamp,
	"epoch" integer DEFAULT 1 NOT NULL,
	"schema_version" integer DEFAULT 1 NOT NULL,
	"compacted_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "stream_manifest" (
	"stream_name" text PRIMARY KEY NOT NULL,
	"current_epoch" integer DEFAULT 1 NOT NULL,
	"earliest_offset" text DEFAULT '-1' NOT NULL,
	"latest_offset" text,
	"latest_snapshot_offset" text,
	"latest_snapshot_epoch" integer,
	"latest_snapshot_event_count" integer,
	"retention_policy" text,
	"last_compacted_at" timestamp,
	"compaction_count" integer DEFAULT 0 NOT NULL,
	"total_events_published" integer DEFAULT 0 NOT NULL,
	"total_events_compacted" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "compaction_history" (
	"id" serial PRIMARY KEY NOT NULL,
	"stream_name" text NOT NULL,
	"from_epoch" integer NOT NULL,
	"to_epoch" integer NOT NULL,
	"from_offset" text NOT NULL,
	"to_offset" text NOT NULL,
	"snapshot_offset" text,
	"snapshot_event_count" integer,
	"events_removed" integer NOT NULL,
	"events_retained" integer NOT NULL,
	"duration_ms" integer,
	"status" text NOT NULL,
	"error_message" text,
	"started_at" timestamp NOT NULL,
	"completed_at" timestamp
);
--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_thread_id_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."threads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_runs" ADD CONSTRAINT "schedule_runs_schedule_id_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."schedules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_mappings" ADD CONSTRAINT "session_mappings_thread_id_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."threads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_thread_id_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."threads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_subscriptions" ADD CONSTRAINT "client_subscriptions_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_subscriptions" ADD CONSTRAINT "client_subscriptions_thread_id_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."threads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_thread_id_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."threads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tool_calls" ADD CONSTRAINT "tool_calls_thread_id_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."threads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_messages_thread" ON "messages" USING btree ("thread_id" text_ops,"created_at" text_ops);--> statement-breakpoint
CREATE INDEX "idx_schedules_lock" ON "schedules" USING btree ("enabled" text_ops,"next_run_at" timestamp_ops,"locked_by" timestamp_ops);--> statement-breakpoint
CREATE INDEX "idx_schedule_runs_schedule_id" ON "schedule_runs" USING btree ("schedule_id" timestamp_ops,"started_at" timestamp_ops);--> statement-breakpoint
CREATE INDEX "idx_schedule_runs_status" ON "schedule_runs" USING btree ("status" text_ops,"started_at" timestamp_ops);--> statement-breakpoint
CREATE INDEX "idx_tasks_due" ON "tasks" USING btree ("due_at" timestamp_ops);--> statement-breakpoint
CREATE INDEX "idx_tasks_sort_order" ON "tasks" USING btree ("sort_order" text_ops);--> statement-breakpoint
CREATE INDEX "idx_tasks_source" ON "tasks" USING btree ("source" text_ops,"source_id" text_ops);--> statement-breakpoint
CREATE INDEX "idx_tasks_status" ON "tasks" USING btree ("status" text_ops);--> statement-breakpoint
CREATE INDEX "idx_threads_status" ON "threads" USING btree ("status" text_ops);--> statement-breakpoint
CREATE INDEX "idx_approvals_status" ON "approvals" USING btree ("status" text_ops);--> statement-breakpoint
CREATE INDEX "idx_tool_calls_status" ON "tool_calls" USING btree ("status" text_ops);--> statement-breakpoint
CREATE INDEX "idx_tool_calls_thread" ON "tool_calls" USING btree ("thread_id" text_ops);--> statement-breakpoint
CREATE INDEX "idx_outbox_epoch" ON "outbox" USING btree ("stream_name" int4_ops,"epoch" text_ops,"id" text_ops);--> statement-breakpoint
CREATE INDEX "idx_outbox_unpublished" ON "outbox" USING btree ("stream_name" text_ops,"id" text_ops) WHERE (published_at IS NULL);--> statement-breakpoint
CREATE INDEX "idx_manifest_compaction" ON "stream_manifest" USING btree ("last_compacted_at" int4_ops,"current_epoch" int4_ops);--> statement-breakpoint
CREATE INDEX "idx_compaction_history_stream" ON "compaction_history" USING btree ("stream_name" text_ops,"started_at" text_ops);
*/