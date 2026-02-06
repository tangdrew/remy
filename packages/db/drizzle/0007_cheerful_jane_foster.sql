CREATE TABLE "extensions" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"code" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "extensions_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "tool_registry" (
	"name" text PRIMARY KEY NOT NULL,
	"label" text,
	"description" text,
	"parameters_json" jsonb,
	"source" text NOT NULL,
	"annotations" jsonb,
	"enabled_default" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "threads" ADD COLUMN "forked_from_thread_id" text;--> statement-breakpoint
ALTER TABLE "threads" ADD COLUMN "forked_at_message_id" text;