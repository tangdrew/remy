CREATE TABLE "goal_check_ins" (
	"id" text PRIMARY KEY NOT NULL,
	"goal_id" text NOT NULL,
	"date" text NOT NULL,
	"value" real NOT NULL,
	"notes" text,
	"source" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "uq_goal_check_ins_goal_date" UNIQUE("goal_id","date")
);
--> statement-breakpoint
CREATE TABLE "goals" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"identity_statement" text,
	"category" text,
	"outcome_metric" text,
	"outcome_target" real,
	"outcome_unit" text,
	"target_date" timestamp,
	"color" text,
	"icon" text,
	"sort_order" text,
	"archived" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "habits" ADD COLUMN "goal_id" text;--> statement-breakpoint
ALTER TABLE "goal_check_ins" ADD CONSTRAINT "goal_check_ins_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "public"."goals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_goal_check_ins_goal_date" ON "goal_check_ins" USING btree ("goal_id","date");--> statement-breakpoint
CREATE INDEX "idx_goals_archived" ON "goals" USING btree ("archived");--> statement-breakpoint
ALTER TABLE "habits" ADD CONSTRAINT "habits_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "public"."goals"("id") ON DELETE set null ON UPDATE no action;