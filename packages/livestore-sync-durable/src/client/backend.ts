/**
 * DurableSyncBackend: LiveStore SyncBackend implementation for Durable Streams
 *
 * This implements a compatible interface with LiveStore's SyncBackend.
 * We use 'any' types where needed for compatibility with LiveStore's internal types.
 */

import { Effect, Option, Stream, SubscriptionRef } from "effect";
import { ENDPOINTS } from "../protocol.ts";
import type { SyncEvent } from "../types.ts";

export interface DurableSyncBackendConfig {
  /** Base URL of the sync server */
  baseUrl: string;
  /** Log ID to sync */
  logId: string;
  /** Request timeout (default: 30s) */
  timeout?: number;
}

/**
 * Create a DurableSyncBackend that is compatible with LiveStore's SyncBackend interface
 *
 * The interface requirements from LiveStore:
 * - connect: Effect<void, IsOfflineError, Scope | HttpClient>
 * - pull: (cursor) => Stream<{ batch, remaining }, Error, HttpClient>
 * - push: (batch) => Effect<void, Error, HttpClient>
 * - isConnected: SubscriptionRef<boolean>
 * - metadata: { name, description, ... }
 */
// biome-ignore lint/suspicious/noExplicitAny: LiveStore SyncBackend has complex internal types
export function createDurableSyncBackend(
  config: DurableSyncBackendConfig,
): any {
  // Create the SubscriptionRef synchronously
  const isConnectedRef = Effect.runSync(SubscriptionRef.make(false));
  const timeout = config.timeout ?? 30_000;

  /**
   * Build URL by appending endpoint to baseUrl
   */
  const buildUrl = (endpoint: string): string => {
    const baseUrl = config.baseUrl.endsWith("/")
      ? config.baseUrl.slice(0, -1)
      : config.baseUrl;
    const endpointPath = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
    return `${baseUrl}${endpointPath}`;
  };

  /**
   * Fetch JSON with error handling
   */
  // biome-ignore lint/suspicious/noExplicitAny: generic JSON response
  const fetchJSON = async (
    endpoint: string,
    method: "GET" | "POST",
    body?: unknown,
  ): Promise<any> => {
    const url = buildUrl(endpoint);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeout);

    try {
      const response = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`HTTP ${response.status}: ${errorText}`);
      }

      return await response.json();
    } finally {
      clearTimeout(timeoutId);
    }
  };

  /**
   * Connect to the sync backend
   */
  const connect = Effect.gen(function* () {
    try {
      console.log(
        `[sync-backend] Connecting to ${config.baseUrl} (logId: ${config.logId})`,
      );
      const response = yield* Effect.tryPromise(() =>
        fetchJSON(ENDPOINTS.ping(config.logId), "GET"),
      );
      if (response.ok) {
        console.log(`[sync-backend] Connected successfully`);
        yield* SubscriptionRef.set(isConnectedRef, true);
      }
    } catch (error) {
      console.error(`[sync-backend] Connection failed:`, error);
      // Ignore connection errors - LiveStore will retry
    }
  });

  /**
   * Pull events from the server
   *
   * LiveStore expects: Stream<{ batch: Array<{ eventEncoded, metadata }>, remaining: number }>
   */
  // biome-ignore lint/suspicious/noExplicitAny: LiveStore cursor type is complex
  const pull = (
    cursorOpt: Option.Option<{
      cursor: unknown;
      metadata: Option.Option<{ offset?: string }>;
    }>,
  ) => {
    // Extract offset from cursor if available
    // cursorOpt is Option<{ cursor: EventSequenceNumber, metadata: Option<SyncMetadata> }>
    let fromOffset: string | undefined;
    if (Option.isSome(cursorOpt)) {
      const cursorVal = cursorOpt.value;
      if (Option.isSome(cursorVal.metadata)) {
        fromOffset = cursorVal.metadata.value?.offset;
      }
    }

    // Return a Stream that emits batches
    return Stream.fromEffect(
      Effect.gen(function* () {
        console.log(
          `[sync-backend] Pulling from ${config.baseUrl} (offset: ${fromOffset ?? "beginning"})`,
        );

        const requestBody = {
          logId: config.logId,
          fromOffset,
          limit: 100,
        };

        const response = yield* Effect.tryPromise({
          try: () =>
            fetchJSON(ENDPOINTS.pull(config.logId), "POST", requestBody),
          catch: (e) => new Error(`Pull failed: ${e}`),
        });

        console.log(
          `[sync-backend] Pulled ${response.events?.length ?? 0} events, hasMore: ${response.hasMore}`,
        );

        // Convert our SyncEvent format to LiveStore's expected format
        // LiveStore expects: { eventEncoded: AnyEncodedGlobal, metadata: Option<TSyncMetadata> }
        // AnyEncodedGlobal = { name, args, seqNum: number, parentSeqNum: number, clientId, sessionId }
        // biome-ignore lint/suspicious/noExplicitAny: SyncEvent to LiveStore event conversion
        const batch: any[] = [];
        for (const syncEvent of response.events as SyncEvent[]) {
          try {
            const event = syncEvent.event;

            batch.push({
              eventEncoded: {
                name: event.name,
                args: event.args,
                // seqNum and parentSeqNum are GlobalEventSequenceNumber (branded numbers, not objects)
                seqNum: event.seqNum,
                parentSeqNum: event.parentSeqNum ?? 0,
                clientId: event.clientId,
                // sessionId is required by LiveStore - use clientId as fallback if not provided
                sessionId: (event as any).sessionId ?? event.clientId,
              },
              // LiveStore expects metadata as Option type
              metadata: Option.some({
                offset: response.metadata?.offset ?? "",
              }),
            });
          } catch (e) {
            console.error(
              `[sync-backend] Failed to convert event:`,
              syncEvent,
              e,
            );
          }
        }

        // Log first few events for debugging
        if (batch.length > 0) {
          console.log(
            `[sync-backend] First event sample:`,
            JSON.stringify(batch[0], null, 2),
          );
          // Log unique event names
          const eventNames = [
            ...new Set(batch.map((b: any) => b.eventEncoded.name)),
          ];
          console.log(`[sync-backend] Event types in batch:`, eventNames);
        }

        return {
          batch,
          remaining: response.hasMore ? 1 : 0,
        };
      }),
    );
  };

  /**
   * Push events to the server
   *
   * LiveStore sends: Array<AnyEncodedGlobal>
   * AnyEncodedGlobal = { name, args, seqNum: number, parentSeqNum: number, clientId, sessionId }
   */
  // biome-ignore lint/suspicious/noExplicitAny: LiveStore event batch type
  const push = (batch: any[]) => {
    return Effect.gen(function* () {
      if (batch.length === 0) return;

      console.log(
        `[sync-backend] Pushing ${batch.length} events to ${config.baseUrl}`,
      );

      // Convert LiveStore format back to our format
      // LiveStore sends AnyEncodedGlobal where seqNum/parentSeqNum are plain numbers
      const events = batch.map((event) => ({
        name: event.name,
        seqNum: event.seqNum,
        args: event.args,
        clientId: event.clientId,
        parentSeqNum: event.parentSeqNum ?? null,
      }));

      console.log(
        `[sync-backend] Event names:`,
        events.map((e) => e.name).join(", "),
      );

      const requestBody = {
        logId: config.logId,
        events,
      };

      const response = yield* Effect.tryPromise({
        try: () => fetchJSON(ENDPOINTS.push(config.logId), "POST", requestBody),
        catch: (e) => new Error(`Push failed: ${e}`),
      });

      if (!response.success) {
        console.error(`[sync-backend] Push rejected:`, response);
        yield* Effect.fail(new Error("Push rejected by server"));
      } else {
        console.log(
          `[sync-backend] Push successful, offset: ${response.metadata?.offset}`,
        );
      }
    });
  };

  return {
    connect,
    pull,
    push,
    isConnected: isConnectedRef,
    metadata: {
      name: "DurableSyncBackend",
      description: "Sync backend for Durable Streams",
      logId: config.logId,
      baseUrl: config.baseUrl,
    },
  };
}

// Legacy class wrapper for backward compatibility
export class DurableSyncBackend {
  // biome-ignore lint/suspicious/noExplicitAny: internal backend instance
  private backend: any;

  constructor(config: DurableSyncBackendConfig) {
    this.backend = createDurableSyncBackend(config);
  }

  get connect() {
    return this.backend.connect;
  }

  get pull() {
    return this.backend.pull;
  }

  get push() {
    return this.backend.push;
  }

  get isConnected() {
    return this.backend.isConnected;
  }

  get metadata() {
    return this.backend.metadata;
  }
}

// Re-export the interface type
export type { DurableSyncBackendConfig as SyncBackendConfig };
