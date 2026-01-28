ALTER TABLE "threads" ADD COLUMN "task_id" text;--> statement-breakpoint
ALTER TABLE "threads" ADD COLUMN "waiting_reason" text;--> statement-breakpoint
ALTER TABLE "threads" ADD COLUMN "waiting_since" timestamp;--> statement-breakpoint
ALTER TABLE "threads" ADD COLUMN "waiting_type" text;--> statement-breakpoint
ALTER TABLE "threads" ADD CONSTRAINT "threads_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_threads_task_id" ON "threads" USING btree ("task_id");