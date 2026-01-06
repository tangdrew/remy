/**
 * Sort order utilities using fractional indexing
 *
 * Fractional indexing allows inserting items at any position in an ordered list
 * without needing to reindex other items. This is the same technique used by
 * Linear, Figma, and other collaborative apps.
 *
 * @see https://www.figma.com/blog/realtime-editing-of-ordered-sequences/
 * @see https://github.com/rocicorp/fractional-indexing
 */

import { generateKeyBetween, generateNKeysBetween } from 'fractional-indexing'

/**
 * Generate a sort order key between two existing keys.
 *
 * @param before - The key that should come before, or null/undefined for start
 * @param after - The key that should come after, or null/undefined for end
 * @returns A new key that sorts between the two given keys
 *
 * @example
 * // Insert at the beginning
 * generateSortOrder(null, 'a0') // Returns something like 'Zz'
 *
 * @example
 * // Insert at the end
 * generateSortOrder('a0', null) // Returns something like 'a1'
 *
 * @example
 * // Insert between two items
 * generateSortOrder('a0', 'a1') // Returns something like 'a0V'
 */
export function generateSortOrder(
  before: string | null | undefined,
  after: string | null | undefined
): string {
  return generateKeyBetween(before, after)
}

/**
 * Generate multiple sort order keys between two existing keys.
 * This is more efficient than calling generateSortOrder multiple times
 * as it spaces out the keys more evenly.
 *
 * @param before - The key that should come before all generated keys
 * @param after - The key that should come after all generated keys
 * @param count - Number of keys to generate
 * @returns Array of keys that sort between the given keys
 *
 * @example
 * // Generate 3 keys at the beginning
 * generateSortOrders(null, 'a0', 3) // Returns ['Zw', 'Zx', 'Zz'] or similar
 */
export function generateSortOrders(
  before: string | null | undefined,
  after: string | null | undefined,
  count: number
): string[] {
  return generateNKeysBetween(before, after, count)
}

/**
 * Generate an initial sort order for a new item.
 * By default, generates a key at the start (prepend) like Linear does.
 *
 * @param existingFirst - The current first item's sort order (or null if list is empty)
 * @returns A sort order that will place the item at the beginning
 */
export function generateInitialSortOrder(existingFirst: string | null | undefined): string {
  // Prepend to the beginning (like Linear)
  return generateKeyBetween(null, existingFirst)
}

/**
 * Generate a sort order for appending an item to the end of the list.
 *
 * @param existingLast - The current last item's sort order (or null if list is empty)
 * @returns A sort order that will place the item at the end
 */
export function generateAppendSortOrder(existingLast: string | null | undefined): string {
  return generateKeyBetween(existingLast, null)
}

/**
 * Compare two sort order keys for sorting.
 * Use this as a comparator function for Array.sort().
 *
 * @example
 * items.sort((a, b) => compareSortOrder(a.sortOrder, b.sortOrder))
 */
export function compareSortOrder(a: string | null, b: string | null): number {
  // Null values sort to the end
  if (a === null && b === null) return 0
  if (a === null) return 1
  if (b === null) return -1

  // Standard string comparison (case-sensitive, which is what fractional-indexing requires)
  return a < b ? -1 : a > b ? 1 : 0
}

/**
 * Check if a sort order key is valid.
 * A valid key is a non-empty string.
 */
export function isValidSortOrder(key: unknown): key is string {
  return typeof key === 'string' && key.length > 0
}

/**
 * Given a list of items sorted by sort_order, find the sort order keys
 * of the items before and after a target position.
 *
 * @param sortedItems - Items sorted by sort_order ascending
 * @param targetIndex - The index where a new item should be inserted
 * @returns Object with before and after sort order keys
 */
export function getSurroundingSortOrders<T extends { sortOrder: string | null }>(
  sortedItems: T[],
  targetIndex: number
): { before: string | null; after: string | null } {
  const before = targetIndex > 0 ? (sortedItems[targetIndex - 1]?.sortOrder ?? null) : null
  const after =
    targetIndex < sortedItems.length ? (sortedItems[targetIndex]?.sortOrder ?? null) : null

  return { before, after }
}

/**
 * Calculate a new sort order for moving an item to a new position.
 *
 * @param sortedItems - All items sorted by sort_order ascending
 * @param fromIndex - Current index of the item being moved
 * @param toIndex - Target index for the item
 * @returns New sort order for the item, or null if no change needed
 */
export function calculateMoveTargetSortOrder<T extends { sortOrder: string | null }>(
  sortedItems: T[],
  fromIndex: number,
  toIndex: number
): string | null {
  if (fromIndex === toIndex) return null

  // Create a copy without the moving item
  const itemsWithoutMoving = [
    ...sortedItems.slice(0, fromIndex),
    ...sortedItems.slice(fromIndex + 1),
  ]

  // Adjust target index if moving down
  const adjustedToIndex = toIndex > fromIndex ? toIndex - 1 : toIndex

  const { before, after } = getSurroundingSortOrders(itemsWithoutMoving, adjustedToIndex)

  return generateSortOrder(before, after)
}
