/**
 * Scheduler - manages cron-based scheduled tasks
 *
 * Polls the database for due schedules and triggers execution.
 * Uses atomic locking to prevent duplicate executions across processes.
 */

import { and, eq, isNotNull, isNull, lt, lte } from "drizzle-orm";
import { getDb } from "@/db/instance";
import { type Schedule, scheduleRuns, schedules } from "@/db/schema";
import { getNextRunTime } from "./cron";
import { executeScheduleRun } from "./executor";

export interface SchedulerOptions {
	/**
	 * Poll interval in milliseconds (default: 5000 = 5 seconds)
	 */
	pollInterval?: number;

	/**
	 * Lock timeout in milliseconds (default: 300000 = 5 minutes)
	 */
	lockTimeout?: number;
}

/**
 * Scheduler manages cron-based scheduled tasks
 *
 * Responsibilities:
 * - Periodically check for schedules that are due to run
 * - Create run records and trigger execution
 * - Update next_run_at timestamps after execution
 * - Use atomic locking to prevent duplicate executions
 */
export class Scheduler {
	public readonly instanceId: string;
	private running = false;
	private pollInterval: number;
	private lockTimeout: number;
	private intervalId: ReturnType<typeof setInterval> | null = null;

	constructor(options: SchedulerOptions = {}) {
		// Generate unique instance ID using crypto.randomUUID()
		this.instanceId = `app_${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
		this.pollInterval = options.pollInterval ?? 5000; // 5 seconds default
		this.lockTimeout = options.lockTimeout ?? 300000; // 5 minutes default
	}

	/**
	 * Start the scheduler
	 * Begins periodic checking for due schedules
	 */
	start(): void {
		if (this.running) {
			return;
		}

		this.running = true;

		console.log(
			`[scheduler] Starting with instanceId=${this.instanceId}, pollInterval=${this.pollInterval}ms`,
		);

		// Run first tick immediately
		this.tick().catch((error) => {
			console.error("[scheduler] Tick error:", error);
		});

		// Then run on interval
		this.intervalId = setInterval(() => {
			this.tick().catch((error) => {
				console.error("[scheduler] Tick error:", error);
			});
		}, this.pollInterval);
	}

	/**
	 * Stop the scheduler
	 * Stops periodic checking
	 */
	stop(): void {
		if (!this.running) {
			return;
		}

		this.running = false;

		if (this.intervalId) {
			clearInterval(this.intervalId);
			this.intervalId = null;
		}

		// Release any locks held by this instance
		this.releaseAllLocks().catch((error) => {
			console.error("[scheduler] Failed to release locks on shutdown:", error);
		});
		console.log("[scheduler] Stopped");
	}

	/**
	 * Perform one scheduler tick
	 * - Cleans up stale locks
	 * - Claims and executes due schedules atomically
	 */
	private async tick(): Promise<void> {
		if (!this.running) {
			return;
		}

		try {
			// Step 1: Clean up stale locks from crashed processes
			await this.cleanupStaleLocks();

			// Step 2: Try to claim and execute due schedules
			// Process multiple schedules per tick if several are due
			while (true) {
				const claimed = await this.tryClaimNextDue();
				if (claimed === null) break;
				this.executeSchedule(claimed); // Fire-and-forget
			}
		} catch (error) {
			console.error("[scheduler] Tick error:", error);
		}
	}

	/**
	 * Atomically claim the next due schedule.
	 * Returns null if no schedules are due or all are locked.
	 */
	private async tryClaimNextDue(): Promise<Schedule | null> {
		const db = getDb();
		const now = new Date();
		const nowIso = now.toISOString();

		return await db.transaction(async (tx) => {
			// Find a due, unlocked schedule
			const [due] = await tx
				.select()
				.from(schedules)
				.where(
					and(
						eq(schedules.enabled, true),
						lte(schedules.next_run_at, nowIso),
						isNull(schedules.locked_by),
					),
				)
				.orderBy(schedules.next_run_at) // Oldest first
				.limit(1);

			if (!due) return null;

			// Calculate next run time before claiming
			const isRecurring = due.type === "recurring";
			const nextRunAt = isRecurring
				? getNextRunTime(due.cron, now, due.timezone)
				: null;

			// Atomically claim it and update next_run_at
			await tx
				.update(schedules)
				.set({
					locked_by: this.instanceId,
					locked_at: nowIso,
					next_run_at: nextRunAt?.toISOString() ?? null,
					last_run_at: nowIso,
					// Disable one-time schedules
					enabled: isRecurring ? true : false,
				})
				.where(eq(schedules.id, due.id));

			return due;
		});
	}

	/**
	 * Execute a claimed schedule (fire-and-forget).
	 * Creates a run record and triggers execution.
	 * Releases the lock when complete.
	 */
	private executeSchedule(schedule: Schedule): void {
		const runId = crypto.randomUUID();
		const db = getDb();

		// Fire-and-forget - don't await
		(async () => {
			try {
				// Create run record
				await db.insert(scheduleRuns).values({
					id: runId,
					schedule_id: schedule.id,
					execution: schedule.execution,
					started_at: new Date().toISOString(),
					scheduled_time: schedule.next_run_at || new Date().toISOString(),
					status: "running",
					triggered_by: "scheduler",
					attempt_number: 1,
				});

				console.log(
					`[scheduler] Executing schedule ${schedule.name} (${schedule.id}), run ${runId}`,
				);

				// Execute the schedule
				await executeScheduleRun(schedule.id, runId);
			} catch (error) {
				console.error(
					`[scheduler] Execution failed for ${schedule.id}:`,
					error,
				);
			} finally {
				await this.releaseLock(schedule.id).catch((error) => {
					console.error(
						`[scheduler] Failed to release lock for ${schedule.id}:`,
						error,
					);
				});
			}
		})();
	}

	/**
	 * Release lock on a specific schedule
	 */
	private async releaseLock(scheduleId: string): Promise<void> {
		const db = getDb();
		await db
			.update(schedules)
			.set({ locked_by: null, locked_at: null })
			.where(
				and(
					eq(schedules.id, scheduleId),
					eq(schedules.locked_by, this.instanceId), // Only release our own lock
				),
			);
	}

	/**
	 * Release all locks held by this instance (on shutdown)
	 */
	private async releaseAllLocks(): Promise<void> {
		const db = getDb();
		await db
			.update(schedules)
			.set({ locked_by: null, locked_at: null })
			.where(eq(schedules.locked_by, this.instanceId));
	}

	/**
	 * Clean up locks from crashed processes.
	 * Any lock older than lockTimeout is considered stale.
	 */
	private async cleanupStaleLocks(): Promise<void> {
		const db = getDb();
		const staleThreshold = new Date(
			Date.now() - this.lockTimeout,
		).toISOString();

		const result = await db
			.update(schedules)
			.set({ locked_by: null, locked_at: null })
			.where(
				and(
					isNotNull(schedules.locked_by),
					lt(schedules.locked_at, staleThreshold),
				),
			)
			.returning({ id: schedules.id });

		if (result.length > 0) {
			console.log(`[scheduler] Cleaned up ${result.length} stale lock(s)`);
		}
	}

	/**
	 * Check if scheduler is running
	 */
	isRunning(): boolean {
		return this.running;
	}
}

// Singleton scheduler instance
let _scheduler: Scheduler | null = null;

/**
 * Get or create the scheduler instance
 */
export function getScheduler(options?: SchedulerOptions): Scheduler {
	if (!_scheduler) {
		_scheduler = new Scheduler(options);
	}
	return _scheduler;
}

/**
 * Shutdown the scheduler
 */
export function shutdownScheduler(): void {
	if (_scheduler) {
		_scheduler.stop();
		_scheduler = null;
	}
}
