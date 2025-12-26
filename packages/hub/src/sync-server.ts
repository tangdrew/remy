/**
 * Hub Sync Server - serves LiveStore events directly from Hub's eventlog
 *
 * Implements the sync protocol that clients expect:
 * - POST /sync/pull   - Batch pull events since cursor
 * - POST /sync/push   - Receive client events (for bidirectional sync)
 * - GET  /sync/ping   - Health check
 *
 * This queries the hub's LiveStore eventlog database directly,
 * ensuring clients get all persisted events including historical ones.
 */

import { Database } from 'bun:sqlite'
import { Hono } from 'hono'
import { join } from 'node:path'

/**
 * Encoded event format for sync protocol
 */
export interface SyncEventEncoded {
  name: string
  args: unknown
  seqNum: number
  parentSeqNum: number
  clientId: string
  sessionId: string
}

/**
 * Event row from LiveStore's eventlog table
 */
interface EventlogRow {
  seqNumGlobal: number
  seqNumClient: number
  parentSeqNumGlobal: number
  parentSeqNumClient: number
  name: string
  argsJson: string
  clientId: string
  sessionId: string
}

export interface HubSyncServerConfig {
  /** Data directory where LiveStore databases are stored */
  dataDir: string
  /** Enable verbose logging */
  verbose?: boolean
}

/**
 * Create sync server routes for Hub
 *
 * These routes serve LiveStore events directly from the hub's eventlog database,
 * allowing clients to sync all historical and new events.
 */
export function createHubSyncServer(config: HubSyncServerConfig) {
  const { dataDir, verbose = false } = config
  const app = new Hono()

  // Path to the eventlog database
  // LiveStore uses the pattern: {dataDir}/{storeId}/eventlog@{version}.db
  const eventlogPath = join(dataDir, 'remy-hub', 'eventlog@4.db')

  const log = (message: string, ...args: unknown[]) => {
    if (verbose) {
      console.log(`[sync-server] ${message}`, ...args)
    }
  }

  /**
   * Open the eventlog database for reading
   * Creates a new connection for each request to avoid concurrency issues
   */
  const openEventlog = (): Database | null => {
    try {
      return new Database(eventlogPath, { readonly: true })
    } catch (error) {
      console.error(`[sync-server] Failed to open eventlog at ${eventlogPath}:`, error)
      return null
    }
  }

  /**
   * Query events from the eventlog since a given sequence number
   */
  const queryEvents = (db: Database, fromSeqNum: number | undefined, limit: number): {
    events: SyncEventEncoded[]
    hasMore: boolean
    lastSeqNum: number
  } => {
    // If client requests a seqNum higher than our max, they need a full resync
    // This handles hub restarts, client stale data, etc.
    const maxSeqNum = getHeadSeqNum(db)
    if (fromSeqNum !== undefined && fromSeqNum > maxSeqNum) {
      console.log(`[sync-server] Client cursor ${fromSeqNum} > max ${maxSeqNum}, triggering full resync`)
      fromSeqNum = undefined  // Reset to beginning
    }

    // Query events after the given sequence number
    // Use seqNumGlobal as the primary ordering
    const query = fromSeqNum !== undefined
      ? db.query<EventlogRow, [number, number]>(
          `SELECT seqNumGlobal, seqNumClient, parentSeqNumGlobal, parentSeqNumClient,
                  name, argsJson, clientId, sessionId
           FROM eventlog
           WHERE seqNumGlobal > ?
           ORDER BY seqNumGlobal ASC, seqNumClient ASC
           LIMIT ?`
        )
      : db.query<EventlogRow, [number]>(
          `SELECT seqNumGlobal, seqNumClient, parentSeqNumGlobal, parentSeqNumClient,
                  name, argsJson, clientId, sessionId
           FROM eventlog
           ORDER BY seqNumGlobal ASC, seqNumClient ASC
           LIMIT ?`
        )

    const rows = fromSeqNum !== undefined
      ? query.all(fromSeqNum, limit + 1)
      : (query as ReturnType<typeof db.query<EventlogRow, [number]>>).all(limit + 1)

    // Check if there are more events
    const hasMore = rows.length > limit
    const events = rows.slice(0, limit)

    // Convert to sync protocol format
    const syncEvents: SyncEventEncoded[] = events.map(row => ({
      name: row.name,
      args: JSON.parse(row.argsJson),
      seqNum: row.seqNumGlobal,
      parentSeqNum: row.parentSeqNumGlobal,
      clientId: row.clientId,
      sessionId: row.sessionId,
    }))

    const lastEvent = events[events.length - 1]
    const lastSeqNum = lastEvent?.seqNumGlobal ?? (fromSeqNum ?? 0)

    return { events: syncEvents, hasMore, lastSeqNum }
  }

  /**
   * Get the current head sequence number
   */
  const getHeadSeqNum = (db: Database): number => {
    const result = db.query<{ max: number | null }, []>(
      'SELECT MAX(seqNumGlobal) as max FROM eventlog'
    ).get()
    return result?.max ?? 0
  }

  /**
   * Get total event count
   */
  const getEventCount = (db: Database): number => {
    const result = db.query<{ count: number }, []>(
      'SELECT COUNT(*) as count FROM eventlog'
    ).get()
    return result?.count ?? 0
  }

  // Health check
  app.get('/ping', (c) => {
    log('Ping request')
    const db = openEventlog()
    if (!db) {
      return c.json({ ok: false, error: 'Database not available' }, 503)
    }

    try {
      const eventCount = getEventCount(db)
      const headSeqNum = getHeadSeqNum(db)
      return c.json({
        ok: true,
        timestamp: Date.now(),
        eventCount,
        headSeqNum,
      })
    } finally {
      db.close()
    }
  })

  // Pull events since cursor
  app.post('/pull', async (c) => {
    try {
      const body = await c.req.json()
      const { fromSeqNum, limit = 100 } = body

      const db = openEventlog()
      if (!db) {
        return c.json({ error: 'Database not available' }, 503)
      }

      try {
        const eventCount = getEventCount(db)
        console.log(`[sync-server] Pull request: fromSeqNum=${fromSeqNum ?? 'beginning'}, limit=${limit}, totalEvents=${eventCount}`)

        const result = queryEvents(db, fromSeqNum, limit)

        console.log(`[sync-server] Returning ${result.events.length} events, hasMore=${result.hasMore}`)

        // Format events for the sync protocol
        const events = result.events.map((event) => ({
          event,
          metadata: { cursor: String(event.seqNum) },
        }))

        return c.json({
          events,
          hasMore: result.hasMore,
          metadata: {
            cursor: result.lastSeqNum,
          },
        })
      } finally {
        db.close()
      }
    } catch (error) {
      console.error('[sync-server] Pull error:', error)
      return c.json({ error: 'Pull failed' }, 500)
    }
  })

  // Push events from client (for bidirectional sync)
  app.post('/push', async (c) => {
    try {
      const body = await c.req.json()
      const { events } = body

      log(`Push request: ${events?.length ?? 0} events`)

      // For hub-spoke architecture, clients are typically read-only
      // Hub is the source of truth, so we don't accept client pushes
      // This could be extended to support bidirectional sync if needed

      return c.json({
        success: true,
        count: events?.length ?? 0,
      })
    } catch (error) {
      console.error('[sync-server] Push error:', error)
      return c.json({ error: 'Push failed' }, 500)
    }
  })

  // Batch pull for compatibility with some clients
  app.post('/batch', async (c) => {
    try {
      const body = await c.req.json()
      const { logId, fromOffset, limit = 100 } = body

      log(`Batch request: logId=${logId}, fromOffset=${fromOffset}, limit=${limit}`)

      const db = openEventlog()
      if (!db) {
        return c.json({ error: 'Database not available' }, 503)
      }

      try {
        // Parse offset as sequence number
        const fromSeqNum = fromOffset ? parseInt(fromOffset, 10) : undefined

        const result = queryEvents(db, fromSeqNum, limit)

        // Format events for the sync protocol
        const events = result.events.map((event) => ({
          event,
          metadata: { offset: String(event.seqNum) },
        }))

        return c.json({
          events,
          hasMore: result.hasMore,
          metadata: {
            offset: String(result.lastSeqNum),
          },
        })
      } finally {
        db.close()
      }
    } catch (error) {
      console.error('[sync-server] Batch error:', error)
      return c.json({ error: 'Batch failed' }, 500)
    }
  })

  return app
}

// Export empty function for backwards compatibility during migration
// This can be removed once all callers are updated
export function appendToSyncLog(_event: unknown): void {
  // No-op: events are persisted directly by LiveStore
  // This function is kept for backwards compatibility during migration
}
