/**
 * AgentRun - Per-run isolated state for agent execution
 *
 * Replaces the global mutable ToolExecutionContext singleton with an explicit
 * object threaded through the call chain. Each concurrent agent run gets its
 * own AgentRun instance, preventing cross-run state corruption.
 */

export class AgentRun {
	readonly threadId: string;
	readonly messageId: string;
	private _nextPartIndex: number;
	readonly pendingToolCallParts = new Map<
		string,
		{ partIndex: number; partId: string }
	>();

	constructor(opts: {
		threadId: string;
		messageId: string;
		initialPartIndex?: number;
	}) {
		this.threadId = opts.threadId;
		this.messageId = opts.messageId;
		this._nextPartIndex = opts.initialPartIndex ?? 1;
	}

	/** Consume and return the next part index (post-increment) */
	getNextPartIndex(): number {
		return this._nextPartIndex++;
	}

	/** Read the next part index without consuming it */
	peekNextPartIndex(): number {
		return this._nextPartIndex;
	}
}
