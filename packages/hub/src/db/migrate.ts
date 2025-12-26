/**
 * Database Migration Utility
 *
 * Fixes data issues such as missing ThreadCreated events.
 * Run this to ensure threads exist for all messages.
 *
 * Usage:
 *   bun run packages/hub/src/db/migrate.ts [--data-dir <path>]
 */

import { createStore, setStore, events, tables, type Store } from './client'

interface MigrateOptions {
  dataDir?: string
  verbose?: boolean
}

/**
 * Find thread IDs from messages that don't have corresponding threads
 */
function findOrphanedThreadIds(store: Store): string[] {
  // Get all unique thread_ids from messages
  const messages = store.query(tables.messages.orderBy('created_at', 'asc'))
  const messageThreadIds = new Set<string>()
  for (const msg of messages) {
    messageThreadIds.add(msg.thread_id)
  }

  // Get all existing thread IDs
  const threads = store.query(tables.threads)
  const existingThreadIds = new Set<string>(threads.map(t => t.id))

  // Find orphaned thread IDs (have messages but no thread)
  const orphaned: string[] = []
  for (const threadId of messageThreadIds) {
    if (!existingThreadIds.has(threadId)) {
      orphaned.push(threadId)
    }
  }

  return orphaned
}

/**
 * Get the earliest message for a thread to derive thread creation time
 */
function getEarliestMessageForThread(store: Store, threadId: string): { created_at: string } | null {
  const messages = store.query(
    tables.messages.where({ thread_id: threadId }).orderBy('created_at', 'asc').limit(1)
  )
  return messages.length > 0 ? messages[0] : null
}

/**
 * Create missing threads for messages that reference non-existent threads
 */
export async function migrateOrphanedThreads(options: MigrateOptions = {}): Promise<{
  created: string[]
  errors: string[]
}> {
  const dataDir = options.dataDir ?? '.data'
  const verbose = options.verbose ?? true
  const created: string[] = []
  const errors: string[] = []

  if (verbose) {
    console.log(`[migrate] Opening store from: ${dataDir}`)
  }

  // Create store instance
  const store = await createStore(dataDir)
  setStore(store)

  // Find orphaned thread IDs
  const orphanedIds = findOrphanedThreadIds(store)

  if (orphanedIds.length === 0) {
    if (verbose) {
      console.log('[migrate] No orphaned threads found - all threads have records')
    }
    return { created, errors }
  }

  if (verbose) {
    console.log(`[migrate] Found ${orphanedIds.length} orphaned thread(s):`)
    for (const id of orphanedIds) {
      console.log(`  - ${id}`)
    }
  }

  // Create ThreadCreated events for each orphaned thread
  for (const threadId of orphanedIds) {
    try {
      const earliestMsg = getEarliestMessageForThread(store, threadId)
      const createdAt = earliestMsg?.created_at ?? new Date().toISOString()

      if (verbose) {
        console.log(`[migrate] Creating thread: ${threadId} (from ${createdAt})`)
      }

      // Commit the thread creation event
      await store.commit(
        events.threadCreated({
          id: threadId,
          title: undefined, // Will be set by user or auto-generated
          status: 'active',
          source_type: 'user', // Default to user-created
          source_id: undefined,
          created_at: createdAt,
          updated_at: createdAt,
        })
      )

      created.push(threadId)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      errors.push(`Failed to create thread ${threadId}: ${message}`)
      if (verbose) {
        console.error(`[migrate] Error creating ${threadId}: ${message}`)
      }
    }
  }

  if (verbose) {
    console.log(`[migrate] Created ${created.length} thread(s)`)
    if (errors.length > 0) {
      console.log(`[migrate] ${errors.length} error(s) occurred`)
    }
  }

  // Close the store to release database connections
  // Note: LiveStore doesn't have an explicit close method, so we rely on process exit

  return { created, errors }
}

// CLI entry point
if (import.meta.main) {
  const args = process.argv.slice(2)
  let dataDir: string | undefined

  // Parse --data-dir argument
  const dataDirIndex = args.indexOf('--data-dir')
  if (dataDirIndex !== -1 && args[dataDirIndex + 1]) {
    dataDir = args[dataDirIndex + 1]
  }

  console.log('='.repeat(50))
  console.log('LiveStore Migration Utility')
  console.log('='.repeat(50))
  console.log()

  migrateOrphanedThreads({ dataDir, verbose: true })
    .then((result) => {
      console.log()
      console.log('='.repeat(50))
      console.log('Summary')
      console.log('='.repeat(50))
      console.log(`Threads created: ${result.created.length}`)
      console.log(`Errors: ${result.errors.length}`)

      // Exit explicitly since LiveStore keeps event loop alive
      process.exit(result.errors.length > 0 ? 1 : 0)
    })
    .catch((error) => {
      console.error('Migration failed:', error)
      process.exit(1)
    })
}
