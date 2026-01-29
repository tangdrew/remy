/**
 * Streaming Manager
 *
 * Handles in-memory streaming state for SSE connections.
 * - Tracks message streams with parts accumulating content
 * - Broadcasts deltas to subscribed clients
 * - Provides catchup data for late-joining clients
 * - Cleans up completed streams after a delay
 */

/**
 * Part metadata sent to subscribers
 */
export interface PartInfo {
	type: "text" | "tool_call" | "tool_result" | "reasoning";
	status: "pending" | "streaming" | "completed" | "error";
	tool_name?: string;
	tool_call_id?: string;
	tool_arguments?: unknown;
	tool_result?: unknown;
	tool_error?: unknown;
}

/**
 * Accumulated state for a streaming part
 */
export interface PartStreamState {
	content: string; // Accumulated content for this part
	complete: boolean;
	info: PartInfo; // Part metadata
}

/**
 * State for all parts in a message stream
 */
export interface MessageStreamState {
	parts: Map<number, PartStreamState>; // part_index -> state
	clients: Set<StreamSubscriber>;
	complete: boolean;
	error?: string;
}

/**
 * Subscriber interface for receiving stream events
 */
export interface StreamSubscriber {
	sendPart(index: number, part: PartInfo): void;
	sendDelta(index: number, delta: string): void;
	sendPartDone(index: number): void;
	sendComplete(): void;
	sendError(message: string): void;
}

/**
 * Data provided to late-joining subscribers for catchup
 */
export interface CatchupData {
	parts: Map<number, PartStreamState>;
	complete: boolean;
	error?: string;
}

/**
 * Manages in-memory streaming state for real-time SSE updates
 */
export class StreamingManager {
	private streams = new Map<string, MessageStreamState>();

	/**
	 * Initialize streaming state for a message
	 */
	startStream(messageId: string): void {
		if (this.streams.has(messageId)) {
			console.warn(
				`[StreamingManager] Stream already exists for message ${messageId}`,
			);
			return;
		}

		this.streams.set(messageId, {
			parts: new Map(),
			clients: new Set(),
			complete: false,
		});
	}

	/**
	 * Add a new part to the stream and broadcast to subscribers
	 */
	addPart(messageId: string, index: number, part: PartInfo): void {
		const stream = this.streams.get(messageId);
		if (!stream) {
			console.warn(
				`[StreamingManager] No stream found for message ${messageId}`,
			);
			return;
		}

		// Initialize part state
		stream.parts.set(index, {
			content: "",
			complete: false,
			info: part,
		});

		// Broadcast to all subscribers
		for (const client of stream.clients) {
			try {
				client.sendPart(index, part);
			} catch (error) {
				console.error(
					`[StreamingManager] Error sending part to subscriber:`,
					error,
				);
			}
		}
	}

	/**
	 * Update an existing part's metadata and broadcast to subscribers.
	 * Used to update tool_call parts with result data when workers complete.
	 */
	updatePart(messageId: string, index: number, updates: Partial<PartInfo>): void {
		const stream = this.streams.get(messageId);
		if (!stream) return;

		const part = stream.parts.get(index);
		if (!part) return;

		// Merge updates into part info
		part.info = { ...part.info, ...updates };

		// Re-broadcast the full part info so clients get the updated data
		for (const client of stream.clients) {
			try {
				client.sendPart(index, part.info);
			} catch (error) {
				console.error(
					`[StreamingManager] Error sending part update to subscriber:`,
					error,
				);
			}
		}
	}

	/**
	 * Push content delta to a part and broadcast to subscribers
	 */
	pushDelta(messageId: string, partIndex: number, delta: string): void {
		const stream = this.streams.get(messageId);
		if (!stream) {
			console.warn(
				`[StreamingManager] No stream found for message ${messageId}`,
			);
			return;
		}

		const part = stream.parts.get(partIndex);
		if (!part) {
			console.warn(
				`[StreamingManager] No part ${partIndex} found for message ${messageId}`,
			);
			return;
		}

		// Accumulate content
		part.content += delta;

		// Broadcast to all subscribers
		for (const client of stream.clients) {
			try {
				client.sendDelta(partIndex, delta);
			} catch (error) {
				console.error(
					`[StreamingManager] Error sending delta to subscriber:`,
					error,
				);
			}
		}
	}

	/**
	 * Mark part as complete and broadcast to subscribers
	 */
	completePart(messageId: string, partIndex: number): void {
		const stream = this.streams.get(messageId);
		if (!stream) {
			console.warn(
				`[StreamingManager] No stream found for message ${messageId}`,
			);
			return;
		}

		const part = stream.parts.get(partIndex);
		if (!part) {
			console.warn(
				`[StreamingManager] No part ${partIndex} found for message ${messageId}`,
			);
			return;
		}

		part.complete = true;

		// Broadcast to all subscribers
		for (const client of stream.clients) {
			try {
				client.sendPartDone(partIndex);
			} catch (error) {
				console.error(
					`[StreamingManager] Error sending part_done to subscriber:`,
					error,
				);
			}
		}
	}

	/**
	 * Mark message stream as complete and broadcast to subscribers
	 */
	completeStream(messageId: string): void {
		const stream = this.streams.get(messageId);
		if (!stream) {
			console.warn(
				`[StreamingManager] No stream found for message ${messageId}`,
			);
			return;
		}

		stream.complete = true;

		// Broadcast to all subscribers
		for (const client of stream.clients) {
			try {
				client.sendComplete();
			} catch (error) {
				console.error(
					`[StreamingManager] Error sending complete to subscriber:`,
					error,
				);
			}
		}
	}

	/**
	 * Mark message stream as errored and broadcast to subscribers
	 */
	errorStream(messageId: string, error: string): void {
		const stream = this.streams.get(messageId);
		if (!stream) {
			console.warn(
				`[StreamingManager] No stream found for message ${messageId}`,
			);
			return;
		}

		stream.error = error;
		stream.complete = true;

		// Broadcast to all subscribers
		for (const client of stream.clients) {
			try {
				client.sendError(error);
			} catch (error) {
				console.error(
					`[StreamingManager] Error sending error to subscriber:`,
					error,
				);
			}
		}
	}

	/**
	 * Subscribe a client to stream updates
	 * Returns catchup data for parts that have already been streamed
	 */
	subscribe(messageId: string, subscriber: StreamSubscriber): CatchupData {
		const stream = this.streams.get(messageId);
		if (!stream) {
			console.warn(
				`[StreamingManager] No stream found for message ${messageId}`,
			);
			return { parts: new Map(), complete: false };
		}

		// Add subscriber to set
		stream.clients.add(subscriber);

		// Return catchup data (clone the parts map)
		return {
			parts: new Map(stream.parts),
			complete: stream.complete,
			error: stream.error,
		};
	}

	/**
	 * Unsubscribe a client from stream updates
	 */
	unsubscribe(messageId: string, subscriber: StreamSubscriber): void {
		const stream = this.streams.get(messageId);
		if (!stream) {
			return;
		}

		stream.clients.delete(subscriber);
	}

	/**
	 * Clean up stream state after delay
	 * Default delay: 60 seconds (allows late subscribers to catch up)
	 */
	cleanup(messageId: string, delayMs = 60000): void {
		setTimeout(() => {
			const stream = this.streams.get(messageId);
			if (!stream) {
				return;
			}

			// Only cleanup if no active clients
			if (stream.clients.size === 0) {
				this.streams.delete(messageId);
				console.log(
					`[StreamingManager] Cleaned up stream for message ${messageId}`,
				);
			} else {
				console.log(
					`[StreamingManager] Skipped cleanup for message ${messageId} (${stream.clients.size} active clients)`,
				);
			}
		}, delayMs);
	}
}

/**
 * Singleton instance
 */
export const streamingManager = new StreamingManager();
