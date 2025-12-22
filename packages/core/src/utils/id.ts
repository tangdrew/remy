/**
 * ID generation utilities with prefixes for PACS entities
 */

import { nanoid } from 'nanoid'

/**
 * Prefixes for different entity types
 */
export const ID_PREFIXES = {
  thread: 'th_',
  message: 'msg_',
  toolCall: 'tc_',
  worker: 'wk_',
  approval: 'ap_',
  schedule: 'sch_',
  client: 'cl_',
  sessionMapping: 'sm_',
} as const

export type IdPrefix = (typeof ID_PREFIXES)[keyof typeof ID_PREFIXES]

/**
 * Generate a unique ID with the given prefix
 * @param prefix - The prefix to use (e.g., 'th_', 'msg_')
 * @returns A unique ID string like 'th_abc123...'
 */
export function generateId(prefix: IdPrefix): string {
  return `${prefix}${nanoid(21)}`
}

/**
 * Convenience function to generate a thread ID
 */
export const generateThreadId = () => generateId(ID_PREFIXES.thread)

/**
 * Convenience function to generate a message ID
 */
export const generateMessageId = () => generateId(ID_PREFIXES.message)

/**
 * Convenience function to generate a tool call ID
 */
export const generateToolCallId = () => generateId(ID_PREFIXES.toolCall)

/**
 * Convenience function to generate a worker ID
 */
export const generateWorkerId = () => generateId(ID_PREFIXES.worker)

/**
 * Convenience function to generate an approval ID
 */
export const generateApprovalId = () => generateId(ID_PREFIXES.approval)

/**
 * Convenience function to generate a schedule ID
 */
export const generateScheduleId = () => generateId(ID_PREFIXES.schedule)

/**
 * Convenience function to generate a client ID
 */
export const generateClientId = () => generateId(ID_PREFIXES.client)

/**
 * Convenience function to generate a session mapping ID
 */
export const generateSessionMappingId = () => generateId(ID_PREFIXES.sessionMapping)

/**
 * Extract the prefix from an ID string
 * @param id - The ID to extract the prefix from
 * @returns The prefix or null if not found
 */
export function extractPrefix(id: string): IdPrefix | null {
  const prefix = Object.values(ID_PREFIXES).find((p) => id.startsWith(p))
  return prefix ?? null
}

/**
 * Validate that an ID has the expected prefix
 * @param id - The ID to validate
 * @param expectedPrefix - The expected prefix
 * @returns true if the ID has the expected prefix
 */
export function validateIdPrefix(id: string, expectedPrefix: IdPrefix): boolean {
  return id.startsWith(expectedPrefix)
}
