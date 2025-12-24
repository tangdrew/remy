/**
 * DS-Native Sync Backend for Hub
 *
 * This backend talks directly to the Durable Streams server using its native
 * protocol (/v1/stream/:path), bypassing the sync proxy.
 *
 * Used by the hub to sync events directly to DS without going through
 * its own HTTP proxy (which would cause chicken-egg startup issues).
 *
 * Event Format:
 * Events are stored as SyncEvent objects (same as sync proxy) for compatibility.
 * Clients pulling from the sync proxy will receive the same event format.
 */

import { Effect, Option, Stream, SubscriptionRef } from "effect";
import { decodeSyncEvent, encodeSyncEvent } from "../codec.ts";
import type { LiveStoreEvent, SyncEvent } from "../types.ts";

export interface DSNativeBackendConfig {
  /** Durable Streams server URL (e.g., http://localhost:4437) */
  dsUrl: string;
  /** Stream path/logId (e.g., "remy-hub") */
  logId: string;
  /** Request timeout in ms (default: 30000) */
  timeout?: number;
}

/**
 * Create a sync backend that talks directly to Durable Streams
 *
 * This implements LiveStore's SyncBackend interface:
 * - connect: Effect<void>
 * - pull: (cursor) => Stream<{ batch, remaining }>
 * - push: (batch) => Effect<void>
 * - isConnected: SubscriptionRef<boolean>
 * - metadata: { name, ... }
 */
// biome-ignore lint/suspicious/noExplicitAny: LiveStore SyncBackend has complex internal types
export function createDSNativeSyncBackend(config: DSNativeBackendConfig): any {
  const { dsUrl, logId, timeout = 30_000 } = config;
  const isConnectedRef = Effect.runSync(SubscriptionRef.make(false));

  /**
   * Build URL for DS stream operations
   */
  const streamUrl = (query?: string): string => {
    const base = dsUrl.replace(/\/$/, "");
    const url = `${base}/v1/stream/${logId}`;
    return query ? `${url}?${query}` : url;
  };

  /**
   * Fetch with timeout and error handling
   */
  const fetchWithTimeout = async (
    url: string,
    options: RequestInit,
  ): Promise<Response> => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeout);

    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal,
      });
      return response;
    } finally {
      clearTimeout(timeoutId);
    }
  };

  /**
   * Connect to DS - just verify it's reachable
   */
  const connect = Effect.gen(function* () {
    try {
      console.log(`[ds-native] Connecting to ${dsUrl} (stream: ${logId})`);
      const response = yield* Effect.tryPromise(() =>
        fetchWithTimeout(`${dsUrl.replace(/\/$/, "")}/health`, {
          method: "GET",
        }),
      );

      if (response.ok) {
        console.log(`[ds-native] Connected successfully`);
        yield* SubscriptionRef.set(isConnectedRef, true);
      } else {
        console.warn(`[ds-native] Health check returned ${response.status}`);
      }
    } catch (error) {
      console.warn(`[ds-native] Connection check failed (will retry):`, error);
      // Don't fail - DS might not have health endpoint, sync will work anyway
    }
  });

  /**
   * Pull events from DS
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
    let fromOffset: string | undefined;
    if (Option.isSome(cursorOpt)) {
      const cursorVal = cursorOpt.value;
      if (Option.isSome(cursorVal.metadata)) {
        fromOffset = cursorVal.metadata.value?.offset;
      }
    }

    return Stream.fromEffect(
      Effect.gen(function* () {
        console.log(
          `[ds-native] Pulling from ${dsUrl} (offset: ${fromOffset ?? "beginning"})`,
        );

        const query = fromOffset
          ? `offset=${encodeURIComponent(fromOffset)}`
          : "";

        const response = yield* Effect.tryPromise({
          try: () =>
            fetchWithTimeout(streamUrl(query), {
              method: "GET",
              headers: {
                Accept: "application/json",
              },
            }),
          catch: (e) => new Error(`Pull failed: ${e}`),
        });

        // Handle 404 - stream doesn't exist yet
        if (response.status === 404) {
          console.log(`[ds-native] Stream not found, returning empty`);
          return { batch: [], remaining: 0 };
        }

        if (!response.ok) {
          const text = yield* Effect.tryPromise(() => response.text());
          console.error(`[ds-native] Pull failed: ${response.status} ${text}`);
          return { batch: [], remaining: 0 };
        }

        const data = yield* Effect.tryPromise(() => response.json());
        const nextOffset = response.headers.get("Stream-Next-Offset");
        const upToDate = response.headers.get("Stream-Up-To-Date") === "true";

        // Decode SyncEvents from DS response
        const syncEvents: SyncEvent[] = [];
        if (Array.isArray(data)) {
          for (const item of data) {
            try {
              const event = decodeSyncEvent(item);
              syncEvents.push(event);
            } catch (e) {
              console.warn(`[ds-native] Failed to decode event:`, e);
            }
          }
        }

        console.log(
          `[ds-native] Pulled ${syncEvents.length} events, hasMore: ${!upToDate}`,
        );

        // Convert to LiveStore's expected format
        // AnyEncodedGlobal = { name, args, seqNum: number, parentSeqNum: number, clientId, sessionId }
        const batch = syncEvents.map((syncEvent) => {
          const event = syncEvent.event;
          return {
            eventEncoded: {
              name: event.name,
              args: event.args,
              // seqNum and parentSeqNum are GlobalEventSequenceNumber (branded numbers, not objects)
              seqNum: event.seqNum,
              parentSeqNum: event.parentSeqNum ?? 0,
              clientId: event.clientId,
              // sessionId is required by LiveStore - use clientId as fallback
              sessionId: (event as any).sessionId ?? event.clientId,
            },
            metadata: Option.some({ offset: nextOffset ?? "" }),
          };
        });

        return {
          batch,
          remaining: upToDate ? 0 : 1,
        };
      }),
    );
  };

  /**
   * Push events to DS
   *
   * LiveStore sends: Array<AnyEncodedGlobal>
   * AnyEncodedGlobal = { name, args, seqNum: number, parentSeqNum: number, clientId, sessionId }
   */
  // biome-ignore lint/suspicious/noExplicitAny: LiveStore event batch type
  const push = (batch: any[]) => {
    return Effect.gen(function* () {
      if (batch.length === 0) return;

      console.log(`[ds-native] Pushing ${batch.length} events to ${dsUrl}`);

      // Convert LiveStore events to SyncEvent format
      // LiveStore sends AnyEncodedGlobal where seqNum/parentSeqNum are plain numbers
      const syncEvents: SyncEvent[] = batch.map((event) => ({
        type: "livestore.event.v1" as const,
        logId,
        event: {
          name: event.name,
          seqNum: event.seqNum,
          args: event.args,
          clientId: event.clientId,
          parentSeqNum: event.parentSeqNum ?? null,
        } as LiveStoreEvent,
      }));

      // Encode and send to DS
      const encoded = syncEvents.map((e) => encodeSyncEvent(e));

      console.log(
        `[ds-native] Event names:`,
        syncEvents.map((e) => e.event.name).join(", "),
      );

      const response = yield* Effect.tryPromise({
        try: () =>
          fetchWithTimeout(streamUrl(), {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify(encoded),
          }),
        catch: (e) => new Error(`Push failed: ${e}`),
      });

      if (!response.ok) {
        const text = yield* Effect.tryPromise(() => response.text());
        console.error(`[ds-native] Push failed: ${response.status} ${text}`);
        yield* Effect.fail(
          new Error(`Push failed: ${response.status} ${text}`),
        );
      } else {
        const offset = response.headers.get("Stream-Next-Offset");
        console.log(`[ds-native] Push successful, offset: ${offset}`);
      }
    });
  };

  return {
    connect,
    pull,
    push,
    isConnected: isConnectedRef,
    metadata: {
      name: "DSNativeSyncBackend",
      description: "Direct sync to Durable Streams server",
      dsUrl,
      logId,
    },
  };
}
