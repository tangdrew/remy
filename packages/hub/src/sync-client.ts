/**
 * Hub Sync Backend - LiveStore SyncBackend that syncs directly with Hub
 *
 * This replaces DurableSyncBackend, connecting clients directly to Hub
 * instead of going through Durable Streams.
 *
 * Implements LiveStore's SyncBackend interface:
 * - connect: Effect<void> - Verify connection to hub
 * - pull: Stream<{ batch, remaining }> - Stream events from hub
 * - push: Effect<void> - Send events to hub
 * - isConnected: SubscriptionRef<boolean> - Connection status
 * - metadata: object - Backend info
 */

import { Effect, Option, Stream, SubscriptionRef } from "effect";

export interface HubSyncBackendConfig {
  /** Hub server URL (e.g., "http://localhost:3100") */
  hubUrl: string;
  /** Request timeout in ms (default: 30000) */
  timeout?: number;
  /** Polling interval in ms for continuous sync (default: 2000) */
  pollInterval?: number;
}

/**
 * Create a sync backend that connects directly to Hub
 *
 * Implements LiveStore's SyncBackend interface for seamless integration
 * with the LiveStore sync system.
 */
// biome-ignore lint/suspicious/noExplicitAny: LiveStore SyncBackend has complex internal types
export function createHubSyncBackend(config: HubSyncBackendConfig): any {
  const { hubUrl, timeout = 30_000, pollInterval = 2000 } = config;
  const syncUrl = `${hubUrl.replace(/\/$/, "")}/sync`;

  // Connection status ref
  const isConnectedRef = Effect.runSync(SubscriptionRef.make(false));

  /**
   * Fetch JSON from hub sync endpoint
   */
  const fetchJSON = async (
    endpoint: string,
    method: "GET" | "POST",
    body?: unknown,
    // biome-ignore lint/suspicious/noExplicitAny: generic JSON response
  ): Promise<any> => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeout);

    try {
      const response = await fetch(`${syncUrl}${endpoint}`, {
        method,
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });

      if (!response.ok) {
        const text = await response.text();
        throw new Error(`HTTP ${response.status}: ${text}`);
      }

      return response.json();
    } finally {
      clearTimeout(timeoutId);
    }
  };

  /**
   * Connect to hub sync endpoint
   */
  const connect = Effect.gen(function* () {
    try {
      console.log(`[hub-sync] Connecting to ${syncUrl}`);
      const response = (yield* Effect.tryPromise(() =>
        fetchJSON("/ping", "GET"),
      )) as { ok: boolean };
      if (response.ok) {
        console.log(`[hub-sync] Connected successfully`);
        yield* SubscriptionRef.set(isConnectedRef, true);
      }
    } catch (error) {
      console.error(`[hub-sync] Connection failed:`, error);
      // Ignore - LiveStore will retry
    }
  });

  /**
   * Pull events from hub
   *
   * Returns a continuous Stream that emits batches of events.
   * LiveStore expects: { batch: Array<{ eventEncoded, metadata }>, remaining: number }
   *
   * The stream uses unfoldEffect to continuously poll for new events:
   * - If events are returned, emit them and continue from the new cursor
   * - If no events, wait (pollInterval) then check again
   * - remaining=0 means we're caught up (idle), remaining>0 means more to fetch
   */
  const pull = (
    cursorOpt: Option.Option<{
      cursor: unknown;
      metadata: Option.Option<{ seqNum?: number; offset?: string }>;
    }>,
  ) => {
    // Extract initial sequence number from cursor
    let initialSeqNum: number | undefined;
    if (Option.isSome(cursorOpt)) {
      const cursorVal = cursorOpt.value;
      if (Option.isSome(cursorVal.metadata)) {
        const meta = cursorVal.metadata.value;
        // Try seqNum first, then parse offset
        initialSeqNum =
          meta?.seqNum ??
          (meta?.offset ? parseInt(meta.offset, 10) : undefined);
      }
    }

    // Use Stream.unfoldEffect to create a continuous polling stream
    // State is the current sequence number cursor
    return Stream.unfoldEffect(initialSeqNum, (currentSeqNum) =>
      Effect.gen(function* () {
        console.log(
          `[hub-sync] Pulling from ${syncUrl} (seqNum: ${currentSeqNum ?? "beginning"})`,
        );

        const response = (yield* Effect.tryPromise({
          try: () =>
            fetchJSON("/pull", "POST", {
              fromSeqNum: currentSeqNum,
              limit: 100,
            }),
          catch: (e) => new Error(`Pull failed: ${e}`),
        })) as {
          events: Array<{
            event: {
              name: string;
              args: unknown;
              seqNum: number;
              parentSeqNum: number;
              clientId: string;
              sessionId: string;
            };
            metadata: { cursor: string };
          }>;
          hasMore: boolean;
          metadata: { cursor: number };
        };

        const eventCount = response.events?.length ?? 0;
        console.log(
          `[hub-sync] Pulled ${eventCount} events, hasMore: ${response.hasMore}`,
        );

        // Log event types for debugging
        if (eventCount > 0) {
          const eventNames = [
            ...new Set(response.events.map((e) => e.event.name)),
          ];
          console.log(`[hub-sync] Event types:`, eventNames.join(", "));
        }

        // Convert to LiveStore's expected format
        // biome-ignore lint/suspicious/noExplicitAny: LiveStore event type
        const batch: any[] = response.events.map((syncEvent) => ({
          eventEncoded: {
            name: syncEvent.event.name,
            args: syncEvent.event.args,
            // seqNum and parentSeqNum are GlobalEventSequenceNumber (branded numbers)
            seqNum: syncEvent.event.seqNum,
            parentSeqNum: syncEvent.event.parentSeqNum ?? 0,
            clientId: syncEvent.event.clientId,
            sessionId: syncEvent.event.sessionId,
          },
          // LiveStore expects metadata as Option type
          metadata: Option.some({
            seqNum: syncEvent.event.seqNum,
            offset: String(syncEvent.event.seqNum),
          }),
        }));

        // Calculate remaining - if hasMore, there are more events to fetch immediately
        // Otherwise, we're caught up and should poll after a delay
        const remaining = response.hasMore ? eventCount : 0;

        // Determine the next cursor - use the last event's seqNum or the response cursor
        const lastEvent = response.events[response.events.length - 1];
        const nextSeqNum =
          lastEvent?.event.seqNum ?? response.metadata?.cursor ?? currentSeqNum;

        // If no events, wait before next poll to avoid hammering the server
        if (eventCount === 0) {
          yield* Effect.sleep(`${pollInterval} millis`);
        }

        // Return the batch and continue with next cursor
        // Stream.unfoldEffect expects Option.some([value, nextState]) to continue
        // or Option.none() to end the stream - we always continue
        return Option.some([{ batch, remaining }, nextSeqNum] as const);
      }),
    );
  };

  /**
   * Push events to hub
   *
   * For hub-spoke architecture, clients are typically read-only.
   * This is a no-op unless bidirectional sync is needed.
   */
  // biome-ignore lint/suspicious/noExplicitAny: LiveStore event batch type
  const push = (batch: any[]) => {
    return Effect.gen(function* () {
      if (batch.length === 0) return;

      console.log(`[hub-sync] Pushing ${batch.length} events to ${syncUrl}`);

      // Convert LiveStore format for our API
      const events = batch.map((event) => ({
        name: event.name,
        args: event.args,
        seqNum: event.seqNum,
        parentSeqNum: event.parentSeqNum ?? 0,
        clientId: event.clientId,
        sessionId: event.sessionId,
      }));

      const response = (yield* Effect.tryPromise({
        try: () => fetchJSON("/push", "POST", { events }),
        catch: (e) => new Error(`Push failed: ${e}`),
      })) as { success: boolean };

      if (!response.success) {
        console.error(`[hub-sync] Push rejected`);
        yield* Effect.fail(new Error("Push rejected by hub"));
      } else {
        console.log(`[hub-sync] Push successful`);
      }
    });
  };

  return {
    connect,
    pull,
    push,
    isConnected: isConnectedRef,
    metadata: {
      name: "HubSyncBackend",
      description: "Direct sync with Remy Hub",
      hubUrl,
    },
  };
}
