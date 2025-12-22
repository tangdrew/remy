/**
 * Per-logId sequence number tracking and mutex
 *
 * Single-instance v1: in-memory Map for head tracking
 * Each log has a mutex to serialize push operations
 */

import type { LiveStoreEvent } from '../types.ts'
import { InvalidPayload, SeqNumConflict } from '../types.ts'

/**
 * Mutex lock for serializing operations on a single log
 */
class LogMutex {
  private locked = false
  private queue: Array<() => void> = []

  /**
   * Acquire the lock, waiting if necessary
   */
  async acquire(): Promise<void> {
    if (!this.locked) {
      this.locked = true
      return
    }

    return new Promise<void>((resolve) => {
      this.queue.push(resolve)
    })
  }

  /**
   * Release the lock, allowing next queued operation
   */
  release(): void {
    const next = this.queue.shift()
    if (next) {
      next()
    } else {
      this.locked = false
    }
  }

  /**
   * Execute a function with the lock held
   */
  async withLock<T>(fn: () => Promise<T>): Promise<T> {
    await this.acquire()
    try {
      return await fn()
    } finally {
      this.release()
    }
  }
}

/**
 * Sequencer manages per-log sequence numbers and ensures ordered writes
 */
export class Sequencer {
  /** In-memory head tracking: logId -> current head seqNum */
  private heads: Map<string, number> = new Map()

  /** Per-log mutexes to serialize push operations */
  private mutexes: Map<string, LogMutex> = new Map()

  /**
   * Get or create mutex for a log
   */
  private getMutex(logId: string): LogMutex {
    let mutex = this.mutexes.get(logId)
    if (!mutex) {
      mutex = new LogMutex()
      this.mutexes.set(logId, mutex)
    }
    return mutex
  }

  /**
   * Get current head sequence number for a log
   * Returns -1 if log has no events yet (first event should be seqNum 0)
   */
  getHead(logId: string): number {
    return this.heads.get(logId) ?? -1
  }

  /**
   * Validate a batch of events against current head
   * Throws SeqNumConflict or InvalidPayload if validation fails
   */
  validateBatch(logId: string, batch: LiveStoreEvent[]): void {
    if (batch.length === 0) {
      throw new InvalidPayload({
        reason: 'Empty batch',
        payload: batch,
      })
    }

    const currentHead = this.getHead(logId)

    // First event's parentSeqNum must equal current backend head
    const firstEvent = batch[0]
    if (!firstEvent) {
      throw new InvalidPayload({
        reason: 'Empty batch',
        payload: batch,
      })
    }

    const firstParent = firstEvent.parentSeqNum
    if (firstParent !== currentHead) {
      throw new SeqNumConflict({
        expected: currentHead,
        received: firstParent ?? -1,
        logId,
      })
    }

    // All seqNums must be strictly ascending and contiguous
    for (let i = 0; i < batch.length; i++) {
      const event = batch[i]
      if (!event) continue

      const expectedSeq = currentHead + i + 1

      if (event.seqNum !== expectedSeq) {
        throw new SeqNumConflict({
          expected: expectedSeq,
          received: event.seqNum,
          logId,
        })
      }

      // Check contiguity within batch
      const prevEvent = batch[i - 1]
      if (i > 0 && prevEvent && event.seqNum !== prevEvent.seqNum + 1) {
        throw new InvalidPayload({
          reason: 'Non-contiguous sequence within batch',
          payload: batch,
        })
      }
    }

    // Last seqNum must be > current head
    const lastEvent = batch[batch.length - 1]
    if (!lastEvent) {
      throw new InvalidPayload({
        reason: 'Empty batch',
        payload: batch,
      })
    }

    const lastSeqNum = lastEvent.seqNum
    if (lastSeqNum <= currentHead) {
      throw new SeqNumConflict({
        expected: currentHead + 1,
        received: lastSeqNum,
        logId,
      })
    }
  }

  /**
   * Update head after successful push
   */
  updateHead(logId: string, newHead: number): void {
    this.heads.set(logId, newHead)
  }

  /**
   * Execute a push operation with mutex protection
   */
  async withLock<T>(logId: string, fn: () => Promise<T>): Promise<T> {
    const mutex = this.getMutex(logId)
    return mutex.withLock(fn)
  }

  /**
   * Clear all state (for testing)
   */
  reset(): void {
    this.heads.clear()
    this.mutexes.clear()
  }
}
