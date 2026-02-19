/**
 * Zero Custom Mutators for App
 *
 * Defines write operations for Zero sync.
 * These mutators run on both client (optimistic) and server (authoritative).
 *
 * @see https://zero.rocicorp.dev/docs/mutators
 */

import { defineMutator, defineMutators } from "@rocicorp/zero";
import { z } from "zod";

/**
 * Thread mutators
 */
const threadMutators = {
	/**
	 * Create a new thread
	 */
	create: defineMutator(
		z.object({
			id: z.string(),
			title: z.string().optional(),
			status: z.string().optional(),
			source_type: z.string(),
			source_id: z.string().optional(),
			is_title_generated: z.boolean().optional(),
			tool_config: z.any().optional(),
			timestamp: z.number(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.threads.insert({
				id: args.id,
				title: args.title,
				status: args.status,
				source_type: args.source_type,
				source_id: args.source_id,
				is_title_generated: args.is_title_generated,
				tool_config: args.tool_config,
				created_at: args.timestamp,
				updated_at: args.timestamp,
			});
		},
	),

	/**
	 * Update an existing thread
	 */
	update: defineMutator(
		z.object({
			id: z.string(),
			title: z.string().optional(),
			status: z.string().optional(),
			source_type: z.string().optional(),
			source_id: z.string().optional(),
			is_title_generated: z.boolean().optional(),
			tool_config: z.any().optional(),
			timestamp: z.number(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.threads.update({
				id: args.id,
				title: args.title,
				status: args.status,
				source_type: args.source_type,
				source_id: args.source_id,
				is_title_generated: args.is_title_generated,
				tool_config: args.tool_config,
				updated_at: args.timestamp,
			});
		},
	),

	/**
	 * Delete a thread
	 */
	delete: defineMutator(
		z.object({
			id: z.string(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.threads.delete({ id: args.id });
		},
	),

	/**
	 * Set thread to waiting state (Focus Mode)
	 */
	setWaiting: defineMutator(
		z.object({
			id: z.string(),
			waitingReason: z.string(),
			waitingType: z.enum(["question", "approval", "manual"]),
			timestamp: z.number(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.threads.update({
				id: args.id,
				status: "waiting",
				waiting_reason: args.waitingReason,
				waiting_type: args.waitingType,
				waiting_since: args.timestamp,
				updated_at: args.timestamp,
			});
		},
	),

	/**
	 * Resume thread from waiting state (Focus Mode)
	 */
	resumeFromWaiting: defineMutator(
		z.object({
			id: z.string(),
			timestamp: z.number(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.threads.update({
				id: args.id,
				status: "active",
				waiting_reason: null,
				waiting_type: null,
				waiting_since: null,
				updated_at: args.timestamp,
			});
		},
	),

	/**
	 * Link thread to a task (Focus Mode)
	 */
	linkToTask: defineMutator(
		z.object({
			id: z.string(),
			taskId: z.string(),
			timestamp: z.number(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.threads.update({
				id: args.id,
				task_id: args.taskId,
				updated_at: args.timestamp,
			});
		},
	),

	/**
	 * Unlink thread from task (Focus Mode)
	 */
	unlinkFromTask: defineMutator(
		z.object({
			id: z.string(),
			timestamp: z.number(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.threads.update({
				id: args.id,
				task_id: null,
				updated_at: args.timestamp,
			});
		},
	),

	/**
	 * Create thread linked to a task (Focus Mode)
	 */
	createForTask: defineMutator(
		z.object({
			id: z.string(),
			taskId: z.string(),
			title: z.string().optional(),
			source_type: z.string(),
			timestamp: z.number(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.threads.insert({
				id: args.id,
				task_id: args.taskId,
				title: args.title,
				status: "active",
				source_type: args.source_type,
				created_at: args.timestamp,
				updated_at: args.timestamp,
			});
		},
	),

	/**
	 * Assign task to AI (create thread with planning or active status)
	 */
	assignToAI: defineMutator(
		z.object({
			id: z.string(),
			taskId: z.string(),
			title: z.string(),
			context: z.string().optional(),
			mode: z.enum(["analyze", "immediate", "auto_approve"]),
			timestamp: z.number(),
		}),
		async ({ tx, args }) => {
			const needsPlan = args.mode === "analyze" || args.mode === "auto_approve";
			await tx.mutate.threads.insert({
				id: args.id,
				task_id: args.taskId,
				title: args.title,
				status: needsPlan ? "planning" : "active",
				source_type: "orchestrator",
				assigned_at: args.timestamp,
				assigned_by: "user",
				created_at: args.timestamp,
				updated_at: args.timestamp,
			});
		},
	),

	/**
	 * Approve plan and start execution
	 */
	approvePlan: defineMutator(
		z.object({
			id: z.string(),
			timestamp: z.number(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.threads.update({
				id: args.id,
				status: "active",
				plan_approved_at: args.timestamp,
				updated_at: args.timestamp,
			});
		},
	),

	/**
	 * Reject plan (archive thread)
	 */
	rejectPlan: defineMutator(
		z.object({
			id: z.string(),
			timestamp: z.number(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.threads.update({
				id: args.id,
				status: "archived",
				updated_at: args.timestamp,
			});
		},
	),

	/**
	 * Fork a thread (optimistic - actual fork happens via API)
	 */
	fork: defineMutator(
		z.object({
			id: z.string(),
			sourceThreadId: z.string(),
			atMessageId: z.string(),
			title: z.string().optional(),
			source_type: z.string(),
			timestamp: z.number(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.threads.insert({
				id: args.id,
				title: args.title,
				status: "active",
				source_type: args.source_type,
				forked_from_thread_id: args.sourceThreadId,
				forked_at_message_id: args.atMessageId,
				created_at: args.timestamp,
				updated_at: args.timestamp,
			});
		},
	),

	/**
	 * Pause thread (set to waiting with manual type)
	 */
	pause: defineMutator(
		z.object({
			id: z.string(),
			timestamp: z.number(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.threads.update({
				id: args.id,
				status: "waiting",
				waiting_type: "manual",
				waiting_reason: "Paused by user",
				waiting_since: args.timestamp,
				updated_at: args.timestamp,
			});
		},
	),
};

/**
 * Goal mutators
 */
const goalMutators = {
	/**
	 * Create a new goal
	 */
	create: defineMutator(
		z.object({
			id: z.string(),
			name: z.string(),
			description: z.string().optional(),
			identity_statement: z.string().optional(),
			category: z.string().optional(),
			outcome_metric: z.string().optional(),
			outcome_target: z.number().optional(),
			outcome_unit: z.string().optional(),
			target_date: z.number().optional(),
			color: z.string().optional(),
			icon: z.string().optional(),
			sort_order: z.string().optional(),
			archived: z.boolean().optional(),
			timestamp: z.number(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.goals.insert({
				id: args.id,
				name: args.name,
				description: args.description,
				identity_statement: args.identity_statement,
				category: args.category,
				outcome_metric: args.outcome_metric,
				outcome_target: args.outcome_target,
				outcome_unit: args.outcome_unit,
				target_date: args.target_date,
				color: args.color,
				icon: args.icon,
				sort_order: args.sort_order,
				archived: args.archived ?? false,
				created_at: args.timestamp,
				updated_at: args.timestamp,
			});
		},
	),

	/**
	 * Update an existing goal
	 */
	update: defineMutator(
		z.object({
			id: z.string(),
			name: z.string().optional(),
			description: z.string().optional(),
			identity_statement: z.string().optional(),
			category: z.string().optional(),
			outcome_metric: z.string().optional(),
			outcome_target: z.number().optional(),
			outcome_unit: z.string().optional(),
			target_date: z.number().optional(),
			color: z.string().optional(),
			icon: z.string().optional(),
			sort_order: z.string().optional(),
			archived: z.boolean().optional(),
			timestamp: z.number(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.goals.update({
				id: args.id,
				name: args.name,
				description: args.description,
				identity_statement: args.identity_statement,
				category: args.category,
				outcome_metric: args.outcome_metric,
				outcome_target: args.outcome_target,
				outcome_unit: args.outcome_unit,
				target_date: args.target_date,
				color: args.color,
				icon: args.icon,
				sort_order: args.sort_order,
				archived: args.archived,
				updated_at: args.timestamp,
			});
		},
	),

	/**
	 * Delete a goal
	 */
	delete: defineMutator(
		z.object({
			id: z.string(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.goals.delete({ id: args.id });
		},
	),
};

/**
 * Goal check-in mutators
 */
const goalCheckInMutators = {
	/**
	 * Upsert a goal check-in (create or update by goal+date)
	 */
	upsert: defineMutator(
		z.object({
			id: z.string(),
			goal_id: z.string(),
			date: z.string(),
			value: z.number(),
			notes: z.string().optional(),
			source: z.string().optional(),
			timestamp: z.number(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.goalCheckIns.delete({ id: args.id });
			await tx.mutate.goalCheckIns.insert({
				id: args.id,
				goal_id: args.goal_id,
				date: args.date,
				value: args.value,
				notes: args.notes,
				source: args.source ?? "manual",
				created_at: args.timestamp,
			});
		},
	),

	/**
	 * Delete a goal check-in
	 */
	delete: defineMutator(
		z.object({
			id: z.string(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.goalCheckIns.delete({ id: args.id });
		},
	),
};

/**
 * Habit mutators
 */
const habitMutators = {
	/**
	 * Create a new habit
	 */
	create: defineMutator(
		z.object({
			id: z.string(),
			name: z.string(),
			description: z.string().optional(),
			frequency_type: z.string(),
			frequency_count: z.number().optional(),
			frequency_period: z.string().optional(),
			tracking_type: z.string().optional(),
			target_value: z.number().optional(),
			unit: z.string().optional(),
			color: z.string().optional(),
			icon: z.string().optional(),
			enabled: z.boolean().optional(),
			sort_order: z.string().optional(),
			goal_id: z.string().optional(),
			timestamp: z.number(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.habits.insert({
				id: args.id,
				name: args.name,
				description: args.description,
				frequency_type: args.frequency_type,
				frequency_count: args.frequency_count,
				frequency_period: args.frequency_period,
				tracking_type: args.tracking_type,
				target_value: args.target_value,
				unit: args.unit,
				color: args.color,
				icon: args.icon,
				enabled: args.enabled,
				sort_order: args.sort_order,
				goal_id: args.goal_id,
				created_at: args.timestamp,
				updated_at: args.timestamp,
			});
		},
	),

	/**
	 * Update an existing habit
	 */
	update: defineMutator(
		z.object({
			id: z.string(),
			name: z.string().optional(),
			description: z.string().optional(),
			frequency_type: z.string().optional(),
			frequency_count: z.number().optional(),
			frequency_period: z.string().optional(),
			tracking_type: z.string().optional(),
			target_value: z.number().optional(),
			unit: z.string().optional(),
			color: z.string().optional(),
			icon: z.string().optional(),
			enabled: z.boolean().optional(),
			sort_order: z.string().optional(),
			goal_id: z.string().optional(),
			timestamp: z.number(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.habits.update({
				id: args.id,
				name: args.name,
				description: args.description,
				frequency_type: args.frequency_type,
				frequency_count: args.frequency_count,
				frequency_period: args.frequency_period,
				tracking_type: args.tracking_type,
				target_value: args.target_value,
				unit: args.unit,
				color: args.color,
				icon: args.icon,
				enabled: args.enabled,
				sort_order: args.sort_order,
				goal_id: args.goal_id,
				updated_at: args.timestamp,
			});
		},
	),

	/**
	 * Delete a habit
	 */
	delete: defineMutator(
		z.object({
			id: z.string(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.habits.delete({ id: args.id });
		},
	),
};

/**
 * Habit entry mutators
 */
const habitEntryMutators = {
	/**
	 * Upsert a habit entry (create or update by date)
	 */
	upsert: defineMutator(
		z.object({
			id: z.string(),
			habit_id: z.string(),
			date: z.string(),
			completed: z.boolean().optional(),
			value: z.number().optional(),
			notes: z.string().optional(),
			status: z.string().optional(),
			timestamp: z.number(),
		}),
		async ({ tx, args }) => {
			// Zero mutators don't expose queries, so implement upsert as delete + insert
			await tx.mutate.habitEntries.delete({ id: args.id });
			await tx.mutate.habitEntries.insert({
				id: args.id,
				habit_id: args.habit_id,
				date: args.date,
				completed: args.completed,
				value: args.value,
				notes: args.notes,
				status: args.status,
				created_at: args.timestamp,
			});
		},
	),

	/**
	 * Update an existing habit entry
	 */
	update: defineMutator(
		z.object({
			id: z.string(),
			completed: z.boolean().optional(),
			value: z.number().optional(),
			notes: z.string().optional(),
			status: z.string().optional(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.habitEntries.update({
				id: args.id,
				completed: args.completed,
				value: args.value,
				notes: args.notes,
				status: args.status,
			});
		},
	),

	/**
	 * Delete a habit entry
	 */
	delete: defineMutator(
		z.object({
			id: z.string(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.habitEntries.delete({ id: args.id });
		},
	),
};

/**
 * Task mutators
 */
const taskMutators = {
	/**
	 * Create a new task
	 */
	create: defineMutator(
		z.object({
			id: z.string(),
			source: z.string(),
			source_id: z.string().optional(),
			title: z.string(),
			description: z.string().optional(),
			status: z.string().optional(),
			priority: z.number().optional(),
			due_at: z.number().optional(),
			scheduled_at: z.number().optional(),
			project: z.string().optional(),
			tags: z.any().optional(),
			obsidian_file: z.string().optional(),
			obsidian_line: z.number().optional(),
			obsidian_checksum: z.string().optional(),
			obsidian_synced_at: z.number().optional(),
			thread_id: z.string().optional(),
			agent_actionable: z.number().optional(),
			sort_order: z.string().optional(),
			completed_at: z.number().optional(),
			timestamp: z.number(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.tasks.insert({
				id: args.id,
				source: args.source,
				source_id: args.source_id,
				title: args.title,
				description: args.description,
				status: args.status,
				priority: args.priority,
				due_at: args.due_at,
				scheduled_at: args.scheduled_at,
				project: args.project,
				tags: args.tags,
				obsidian_file: args.obsidian_file,
				obsidian_line: args.obsidian_line,
				obsidian_checksum: args.obsidian_checksum,
				obsidian_synced_at: args.obsidian_synced_at,
				thread_id: args.thread_id,
				agent_actionable: args.agent_actionable,
				sort_order: args.sort_order,
				completed_at: args.completed_at,
				created_at: args.timestamp,
				updated_at: args.timestamp,
			});
		},
	),

	/**
	 * Update an existing task
	 */
	update: defineMutator(
		z.object({
			id: z.string(),
			source: z.string().optional(),
			source_id: z.string().optional(),
			title: z.string().optional(),
			description: z.string().optional(),
			status: z.string().optional(),
			priority: z.number().optional(),
			due_at: z.number().optional(),
			scheduled_at: z.number().optional(),
			project: z.string().optional(),
			tags: z.any().optional(),
			obsidian_file: z.string().optional(),
			obsidian_line: z.number().optional(),
			obsidian_checksum: z.string().optional(),
			obsidian_synced_at: z.number().optional(),
			thread_id: z.string().optional(),
			agent_actionable: z.number().optional(),
			sort_order: z.string().optional(),
			completed_at: z.number().optional(),
			timestamp: z.number(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.tasks.update({
				id: args.id,
				source: args.source,
				source_id: args.source_id,
				title: args.title,
				description: args.description,
				status: args.status,
				priority: args.priority,
				due_at: args.due_at,
				scheduled_at: args.scheduled_at,
				project: args.project,
				tags: args.tags,
				obsidian_file: args.obsidian_file,
				obsidian_line: args.obsidian_line,
				obsidian_checksum: args.obsidian_checksum,
				obsidian_synced_at: args.obsidian_synced_at,
				thread_id: args.thread_id,
				agent_actionable: args.agent_actionable,
				sort_order: args.sort_order,
				completed_at: args.completed_at,
				updated_at: args.timestamp,
			});
		},
	),

	/**
	 * Delete a task
	 */
	delete: defineMutator(
		z.object({
			id: z.string(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.tasks.delete({ id: args.id });
		},
	),

	/**
	 * Move task to a different status
	 */
	moveToStatus: defineMutator(
		z.object({
			id: z.string(),
			status: z.string(),
			scheduled_at: z.number().optional(),
			timestamp: z.number(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.tasks.update({
				id: args.id,
				status: args.status,
				scheduled_at: args.scheduled_at,
				// Set completed_at when moving to "done" status
				completed_at: args.status === "done" ? args.timestamp : undefined,
				updated_at: args.timestamp,
			});
		},
	),
};

/**
 * Message mutators
 */
const messageMutators = {
	/**
	 * Create a single message
	 */
	create: defineMutator(
		z.object({
			id: z.string(),
			threadId: z.string(),
			role: z.string(),
			content: z.string(),
			status: z.string().optional(),
			timestamp: z.number(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.messages.insert({
				id: args.id,
				thread_id: args.threadId,
				role: args.role,
				content: args.content,
				status: args.status ?? "completed",
				created_at: args.timestamp,
			});
		},
	),

	/**
	 * Send a message and create assistant placeholder
	 *
	 * Note: The server may create these records first if Zero sync is slow.
	 * The server uses ON CONFLICT DO NOTHING, so this insert will succeed
	 * if the server hasn't created the record yet, or be a no-op if it has.
	 */
	send: defineMutator(
		z.object({
			threadId: z.string(),
			content: z.string(),
			userMessageId: z.string(),
			assistantMessageId: z.string(),
			userPartId: z.string(),
			timestamp: z.number(),
		}),
		async ({ tx, args }) => {
			const {
				threadId,
				content,
				userMessageId,
				assistantMessageId,
				userPartId,
				timestamp,
			} = args;

			// Insert user message
			await tx.mutate.messages.insert({
				id: userMessageId,
				thread_id: threadId,
				role: "user",
				content: "",
				status: "completed",
				created_at: timestamp,
			});

			// Insert user message text part
			await tx.mutate.messageParts.insert({
				id: userPartId,
				message_id: userMessageId,
				part_index: 0,
				type: "text",
				status: "completed",
				content: content,
				created_at: timestamp,
			});

			// Insert assistant message placeholder
			await tx.mutate.messages.insert({
				id: assistantMessageId,
				thread_id: threadId,
				role: "assistant",
				content: "",
				status: "streaming",
				created_at: timestamp + 1,
			});
		},
	),
};

/**
 * Schedule mutators
 * Note: schedules table uses 'cron' not 'cron_expression', and 'prompt' not 'task_template'
 */
const scheduleMutators = {
	/**
	 * Create a new schedule
	 */
	create: defineMutator(
		z.object({
			id: z.string(),
			name: z.string(),
			cron: z.string(),
			prompt: z.string(),
			timezone: z.string().optional(),
			enabled: z.boolean().optional(),
			type: z.string().optional(),
			thread_title_template: z.string().optional(),
			allowed_tools: z.any().optional(),
			timestamp: z.number(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.schedules.insert({
				id: args.id,
				name: args.name,
				cron: args.cron,
				prompt: args.prompt,
				timezone: args.timezone,
				enabled: args.enabled,
				type: args.type,
				thread_title_template: args.thread_title_template,
				allowed_tools: args.allowed_tools,
				created_at: args.timestamp,
			});
		},
	),

	/**
	 * Update an existing schedule
	 */
	update: defineMutator(
		z.object({
			id: z.string(),
			name: z.string().optional(),
			cron: z.string().optional(),
			prompt: z.string().optional(),
			timezone: z.string().optional(),
			enabled: z.boolean().optional(),
			type: z.string().optional(),
			thread_title_template: z.string().optional(),
			allowed_tools: z.any().optional(),
			timestamp: z.number(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.schedules.update({
				id: args.id,
				name: args.name,
				cron: args.cron,
				prompt: args.prompt,
				timezone: args.timezone,
				enabled: args.enabled,
				type: args.type,
				thread_title_template: args.thread_title_template,
				allowed_tools: args.allowed_tools,
			});
		},
	),

	/**
	 * Delete a schedule
	 */
	delete: defineMutator(
		z.object({
			id: z.string(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.schedules.delete({ id: args.id });
		},
	),
};

/**
 * Schedule run mutators
 * Note: uses error_message/error_type/error_stack instead of 'error', and thread_id instead of task_id
 */
const scheduleRunMutators = {
	/**
	 * Create a new schedule run
	 */
	create: defineMutator(
		z.object({
			id: z.string(),
			schedule_id: z.string(),
			started_at: z.number(),
			scheduled_time: z.number(),
			status: z.string(),
			execution: z.string().optional(),
			thread_id: z.string().optional(),
			completed_at: z.number().optional(),
			duration_ms: z.number().optional(),
			error_type: z.string().optional(),
			error_message: z.string().optional(),
			error_stack: z.string().optional(),
			attempt_number: z.number().optional(),
			triggered_by: z.string().optional(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.scheduleRuns.insert({
				id: args.id,
				schedule_id: args.schedule_id,
				started_at: args.started_at,
				scheduled_time: args.scheduled_time,
				status: args.status,
				execution: args.execution,
				thread_id: args.thread_id,
				completed_at: args.completed_at,
				duration_ms: args.duration_ms,
				error_type: args.error_type,
				error_message: args.error_message,
				error_stack: args.error_stack,
				attempt_number: args.attempt_number,
				triggered_by: args.triggered_by,
			});
		},
	),

	/**
	 * Trigger a schedule to run immediately (on-demand)
	 *
	 * This mutation creates a schedule run record with status='running'.
	 * The actual execution is triggered by the mutate.ts endpoint after
	 * the mutation completes (see /api/zero/mutate.ts).
	 *
	 * The run record ID is provided by the client so the UI can track the run
	 * immediately while the actual execution happens asynchronously.
	 */
	trigger: defineMutator(
		z.object({
			run_id: z.string(),
			schedule_id: z.string(),
			timestamp: z.number(),
		}),
		async ({ tx, args }) => {
			// Insert schedule run record with 'running' status
			// The actual execution is triggered server-side in mutate.ts
			await tx.mutate.scheduleRuns.insert({
				id: args.run_id,
				schedule_id: args.schedule_id,
				started_at: args.timestamp,
				scheduled_time: args.timestamp,
				status: "running",
				triggered_by: "manual",
				attempt_number: 1,
			});
		},
	),

	/**
	 * Update a schedule run
	 */
	update: defineMutator(
		z.object({
			id: z.string(),
			status: z.string().optional(),
			completed_at: z.number().optional(),
			duration_ms: z.number().optional(),
			thread_id: z.string().optional(),
			error_type: z.string().optional(),
			error_message: z.string().optional(),
			error_stack: z.string().optional(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.scheduleRuns.update({
				id: args.id,
				status: args.status,
				completed_at: args.completed_at,
				duration_ms: args.duration_ms,
				thread_id: args.thread_id,
				error_type: args.error_type,
				error_message: args.error_message,
				error_stack: args.error_stack,
			});
		},
	),
};

/**
 * Settings mutators
 */
const settingsMutators = {
	/**
	 * Upsert a setting (create or update by key)
	 */
	upsert: defineMutator(
		z.object({
			key: z.string(),
			value: z.any(),
			timestamp: z.number(),
		}),
		async ({ tx, args }) => {
			// Zero mutators implement upsert as delete + insert
			await tx.mutate.settings.delete({ key: args.key });
			await tx.mutate.settings.insert({
				key: args.key,
				value: args.value,
				updated_at: args.timestamp,
			});
		},
	),

	/**
	 * Delete a setting
	 */
	delete: defineMutator(
		z.object({
			key: z.string(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.settings.delete({ key: args.key });
		},
	),
};

/**
 * Worker mutators
 */
const workerMutators = {
	/**
	 * Update worker (name only - other fields managed by hub)
	 */
	update: defineMutator(
		z.object({
			id: z.string(),
			name: z.string().optional(),
			timestamp: z.number(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.workers.update({
				id: args.id,
				name: args.name,
			});
		},
	),
};

/**
 * Extension mutators
 */
const extensionMutators = {
	/**
	 * Create a new extension
	 */
	create: defineMutator(
		z.object({
			id: z.string(),
			name: z.string(),
			description: z.string().optional(),
			code: z.string(),
			enabled: z.boolean().optional(),
			created_by: z.string(),
			version: z.number().optional(),
			timestamp: z.number(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.extensions.insert({
				id: args.id,
				name: args.name,
				description: args.description,
				code: args.code,
				enabled: args.enabled ?? true,
				created_by: args.created_by,
				version: args.version ?? 1,
				created_at: args.timestamp,
			});
		},
	),

	/**
	 * Update an existing extension
	 */
	update: defineMutator(
		z.object({
			id: z.string(),
			name: z.string().optional(),
			description: z.string().optional(),
			code: z.string().optional(),
			enabled: z.boolean().optional(),
			version: z.number().optional(),
			timestamp: z.number(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.extensions.update({
				id: args.id,
				name: args.name,
				description: args.description,
				code: args.code,
				enabled: args.enabled,
				version: args.version,
				updated_at: args.timestamp,
			});
		},
	),

	/**
	 * Delete an extension
	 */
	delete: defineMutator(
		z.object({
			id: z.string(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.extensions.delete({ id: args.id });
		},
	),

	/**
	 * Toggle extension enabled state
	 */
	toggleEnabled: defineMutator(
		z.object({
			id: z.string(),
			enabled: z.boolean(),
			timestamp: z.number(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.extensions.update({
				id: args.id,
				enabled: args.enabled,
				updated_at: args.timestamp,
			});
		},
	),
};

/**
 * Tool registry mutators
 */
const toolRegistryMutators = {
	/**
	 * Upsert a tool registry entry (create or update by name)
	 */
	upsert: defineMutator(
		z.object({
			name: z.string(),
			label: z.string().optional(),
			description: z.string().optional(),
			parameters_json: z.any().optional(),
			source: z.string(),
			annotations: z.any().optional(),
			enabled_default: z.boolean().optional(),
			timestamp: z.number(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.toolRegistry.delete({ name: args.name });
			await tx.mutate.toolRegistry.insert({
				name: args.name,
				label: args.label,
				description: args.description,
				parameters_json: args.parameters_json,
				source: args.source,
				annotations: args.annotations,
				enabled_default: args.enabled_default ?? true,
				updated_at: args.timestamp,
			});
		},
	),

	/**
	 * Delete a tool registry entry
	 */
	delete: defineMutator(
		z.object({
			name: z.string(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.toolRegistry.delete({ name: args.name });
		},
	),
};

/**
 * Approval mutators
 */
const approvalMutators = {
	/**
	 * Update approval status (approve/deny)
	 */
	update: defineMutator(
		z.object({
			id: z.string(),
			status: z.string(),
			decided_by: z.string().optional(),
			remember_scope: z.string().optional(),
			timestamp: z.number(),
		}),
		async ({ tx, args }) => {
			await tx.mutate.approvals.update({
				id: args.id,
				status: args.status,
				decided_by: args.decided_by,
				decided_at: args.timestamp,
				remember_scope: args.remember_scope,
			});
		},
	),
};

/**
 * All mutators for the app
 */
export const mutators = defineMutators({
	threads: threadMutators,
	messages: messageMutators,
	goals: goalMutators,
	goalCheckIns: goalCheckInMutators,
	habits: habitMutators,
	habitEntries: habitEntryMutators,
	tasks: taskMutators,
	extensions: extensionMutators,
	toolRegistry: toolRegistryMutators,
	settings: settingsMutators,
	schedules: scheduleMutators,
	scheduleRuns: scheduleRunMutators,
	workers: workerMutators,
	approvals: approvalMutators,
});

export type Mutators = typeof mutators;
