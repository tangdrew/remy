ALTER TABLE "threads" ADD COLUMN "plan" jsonb;--> statement-breakpoint
ALTER TABLE "threads" ADD COLUMN "plan_approved_at" timestamp;--> statement-breakpoint
ALTER TABLE "threads" ADD COLUMN "assigned_at" timestamp;--> statement-breakpoint
ALTER TABLE "threads" ADD COLUMN "assigned_by" text;