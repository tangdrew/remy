/**
 * Run Registry - Tracks active agent runs per thread
 *
 * Singleton that manages AbortControllers for active runs.
 * When a new run starts for a thread, any existing run is cancelled first.
 * Same pattern as streamingManager.
 */

interface ActiveRun {
	assistantMessageId: string;
	controller: AbortController;
}

class RunRegistry {
	private runs = new Map<string, ActiveRun>();

	/**
	 * Register a new run for a thread.
	 * Cancels any existing run for this thread first.
	 * Returns an AbortSignal for the new run.
	 */
	register(threadId: string, assistantMessageId: string): AbortSignal {
		// Cancel existing run if any
		this.cancel(threadId);

		const controller = new AbortController();
		this.runs.set(threadId, { assistantMessageId, controller });
		return controller.signal;
	}

	/**
	 * Cancel the active run for a thread.
	 * Returns the cancelled assistantMessageId, or null if no active run.
	 */
	cancel(threadId: string): string | null {
		const run = this.runs.get(threadId);
		if (!run) return null;

		run.controller.abort();
		this.runs.delete(threadId);
		return run.assistantMessageId;
	}

	/**
	 * Unregister a completed run.
	 * Only removes if the current entry matches (prevents stale removal).
	 */
	unregister(threadId: string, assistantMessageId: string): void {
		const run = this.runs.get(threadId);
		if (run && run.assistantMessageId === assistantMessageId) {
			this.runs.delete(threadId);
		}
	}
}

export const runRegistry = new RunRegistry();
