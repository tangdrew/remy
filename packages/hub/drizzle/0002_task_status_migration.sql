-- Task List Redesign: Migrate status values
-- Old model: inbox, todo, in_progress, done, cancelled
-- New model: inbox, today, upcoming, anytime, someday, waiting, done, cancelled

-- Convert 'todo' to 'anytime'
UPDATE tasks SET status = 'anytime' WHERE status = 'todo';--> statement-breakpoint

-- Convert 'in_progress' to 'today'
UPDATE tasks SET status = 'today' WHERE status = 'in_progress';--> statement-breakpoint

-- inbox, done, cancelled remain unchanged
