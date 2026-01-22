/**
 * Schedule Executor - runs scheduled workflows
 *
 * Handles:
 * - Creating threads for agent schedule runs
 * - Expanding template variables in prompts
 * - Running agent conversations
 * - Executing registered functions for function schedules
 * - Updating run status on completion/failure
 */

import { eq } from "drizzle-orm";
import { createAgent, runAgentWithHarness } from "@/agent";
import type { HarnessType } from "@/agent/harness";
import { createWorkerTools } from "@/agent/worker-tools";
import { getDb } from "@/db/instance";
import { createPart } from "@/db/queries/message-parts";
import { createMessage } from "@/db/queries/messages";
import { createThread } from "@/db/queries/threads";
import { type Schedule, scheduleRuns, schedules } from "@/db/schema";
import { functionRegistry } from "@/scheduler/functions/registry";
import { ensureServerInitialized } from "@/server/init";
import { streamingManager } from "@/streaming/manager";

/**
 * Expand template variables in a string
 * Supports: {{date}}, {{time}}, {{datetime}}, {{schedule.name}}
 */
/**
 * Get a schedule by ID using drizzle
 */
async function getSchedule(id: string): Promise<Schedule | null> {
	const db = getDb();
	const [row] = await db
		.select()
		.from(schedules)
		.where(eq(schedules.id, id))
		.limit(1);
	return row ?? null;
}

/**
 * Update a schedule run using drizzle
 */
async function updateScheduleRun(
	id: string,
	updates: {
		status?: string;
		threadId?: string;
		completedAt?: Date;
		durationMs?: number;
		result?: unknown;
		errorType?: string;
		errorMessage?: string;
		errorStack?: string;
	},
): Promise<void> {
	const db = getDb();

	const updateData: Record<string, unknown> = {};
	if (updates.status !== undefined) updateData.status = updates.status;
	if (updates.threadId !== undefined) updateData.thread_id = updates.threadId;
	if (updates.completedAt !== undefined)
		updateData.completed_at = updates.completedAt.toISOString();
	if (updates.durationMs !== undefined)
		updateData.duration_ms = updates.durationMs;
	if (updates.result !== undefined) updateData.result = updates.result;
	if (updates.errorType !== undefined)
		updateData.error_type = updates.errorType;
	if (updates.errorMessage !== undefined)
		updateData.error_message = updates.errorMessage;
	if (updates.errorStack !== undefined)
		updateData.error_stack = updates.errorStack;

	if (Object.keys(updateData).length > 0) {
		await db
			.update(scheduleRuns)
			.set(updateData)
			.where(eq(scheduleRuns.id, id));
	}
}

/**
 * Expand template variables in a string
 * Supports: {{date}}, {{time}}, {{datetime}}, {{schedule.name}}
 */
function expandTemplate(template: string, schedule: Schedule): string {
	const now = new Date();
	const dateStr = now.toLocaleDateString("en-US", {
		weekday: "long",
		year: "numeric",
		month: "long",
		day: "numeric",
	});
	const timeStr = now.toLocaleTimeString("en-US", {
		hour: "2-digit",
		minute: "2-digit",
	});

	return template
		.replace(/\{\{date\}\}/g, dateStr)
		.replace(/\{\{time\}\}/g, timeStr)
		.replace(/\{\{datetime\}\}/g, `${dateStr} at ${timeStr}`)
		.replace(/\{\{schedule\.name\}\}/g, schedule.name);
}

/**
 * Execute a function schedule
 *
 * Looks up the function in the registry and executes it with the
 * configured parameters. Stores the result in the schedule run.
 */
async function executeFunctionSchedule(
	schedule: Schedule,
	runId: string,
	startTime: number,
): Promise<void> {
	const functionName = schedule.function;
	if (!functionName) {
		throw new Error(
			`Schedule ${schedule.id} has execution=function but no function specified`,
		);
	}

	const fn = functionRegistry.get(functionName);
	if (!fn) {
		throw new Error(`Function not found in registry: ${functionName}`);
	}

	console.log(
		`[scheduler] Executing function ${functionName} for schedule ${schedule.name}`,
	);

	const config = schedule.function_config as
		| Record<string, unknown>
		| undefined;
	const result = await fn.handler(config);

	const durationMs = Date.now() - startTime;
	await updateScheduleRun(runId, {
		status: "completed",
		completedAt: new Date(),
		durationMs,
		result,
	});

	console.log(
		`[scheduler] Function ${functionName} completed in ${durationMs}ms`,
	);
}

/**
 * Execute an agent schedule
 *
 * Creates a thread, user message, and runs the agent with streaming.
 */
async function executeAgentSchedule(
	schedule: Schedule,
	runId: string,
	startTime: number,
): Promise<void> {
	// Create thread for the run
	const threadTitle = schedule.thread_title_template
		? expandTemplate(schedule.thread_title_template, schedule)
		: `Scheduled: ${schedule.name} - ${new Date().toISOString()}`;

	const thread = await createThread({
		title: threadTitle,
		sourceType: "schedule",
		sourceId: schedule.id,
	});

	// Update run with threadId
	await updateScheduleRun(runId, { threadId: thread.id });

	// Create user message with expanded prompt
	const expandedPrompt = expandTemplate(schedule.prompt, schedule);
	const userMessageId = crypto.randomUUID();
	const userPartId = crypto.randomUUID();

	await createMessage({
		id: userMessageId,
		threadId: thread.id,
		role: "user",
		content: "",
		status: "completed",
	});

	await createPart({
		id: userPartId,
		messageId: userMessageId,
		partIndex: 0,
		type: "text",
		status: "completed",
		content: expandedPrompt,
	});

	// Create assistant message placeholder
	const assistantMessageId = crypto.randomUUID();
	await createMessage({
		id: assistantMessageId,
		threadId: thread.id,
		role: "assistant",
		content: "",
		status: "streaming",
	});

	// Initialize streaming state
	streamingManager.startStream(assistantMessageId);

	// Get tools and run agent
	const workerTools = await createWorkerTools();
	const agentConfig = createAgent();

	console.log(
		`[scheduler] Running agent for schedule ${schedule.name} in thread ${thread.id}`,
	);

	// Default to claude-code harness, can override with AGENT_HARNESS env var
	const harnessType = (process.env.AGENT_HARNESS ||
		"claude-code") as HarnessType;
	console.log(
		`[scheduler] Using harness: ${harnessType} (AGENT_HARNESS env: ${process.env.AGENT_HARNESS || "not set"})`,
	);
	await runAgentWithHarness(
		thread.id,
		assistantMessageId,
		workerTools,
		harnessType,
		agentConfig.systemPrompt,
	);

	// Mark run as completed
	const durationMs = Date.now() - startTime;
	await updateScheduleRun(runId, {
		status: "completed",
		completedAt: new Date(),
		durationMs,
	});

	console.log(
		`[scheduler] Schedule ${schedule.name} completed in ${durationMs}ms`,
	);
}

/**
 * Execute a schedule run
 *
 * This function:
 * 1. Fetches the schedule by ID
 * 2. Routes to either function or agent execution based on schedule type
 * 3. Updates the run record with success/failure status
 *
 * @param scheduleId - The schedule to execute
 * @param runId - The run record ID (already created optimistically)
 */
export async function executeScheduleRun(
	scheduleId: string,
	runId: string,
): Promise<void> {
	// Ensure functions are registered before executing
	await ensureServerInitialized();

	const startTime = Date.now();

	console.log(
		`[scheduler] Starting execution for schedule ${scheduleId}, run ${runId}`,
	);

	try {
		// Get the schedule
		const schedule = await getSchedule(scheduleId);
		if (!schedule) {
			throw new Error(`Schedule not found: ${scheduleId}`);
		}

		// Route to appropriate execution handler
		if (schedule.execution === "function") {
			await executeFunctionSchedule(schedule, runId, startTime);
		} else {
			await executeAgentSchedule(schedule, runId, startTime);
		}
	} catch (error) {
		// Mark run as failed
		const durationMs = Date.now() - startTime;
		const errorMessage =
			error instanceof Error ? error.message : "Unknown error";
		const errorStack = error instanceof Error ? error.stack : undefined;
		const errorType = error instanceof Error ? error.constructor.name : "Error";

		console.error(`[scheduler] Schedule ${scheduleId} failed:`, errorMessage);

		await updateScheduleRun(runId, {
			status: "failed",
			completedAt: new Date(),
			durationMs,
			errorType,
			errorMessage,
			errorStack,
		});
	}
}
