import { describe, expect, test } from 'bun:test'
import {
  generateSortOrder,
  generateSortOrders,
  generateInitialSortOrder,
  generateAppendSortOrder,
  compareSortOrder,
  isValidSortOrder,
  getSurroundingSortOrders,
  calculateMoveTargetSortOrder,
} from './sort-order'

describe('sort-order utilities', () => {
  describe('generateSortOrder', () => {
    test('generates key between null bounds (first item)', () => {
      const key = generateSortOrder(null, null)
      expect(typeof key).toBe('string')
      expect(key.length).toBeGreaterThan(0)
    })

    test('generates key at the beginning', () => {
      const existingFirst = generateSortOrder(null, null)
      const newFirst = generateSortOrder(null, existingFirst)
      expect(compareSortOrder(newFirst, existingFirst)).toBe(-1)
    })

    test('generates key at the end', () => {
      const existingLast = generateSortOrder(null, null)
      const newLast = generateSortOrder(existingLast, null)
      expect(compareSortOrder(existingLast, newLast)).toBe(-1)
    })

    test('generates key between two existing keys', () => {
      const first = generateSortOrder(null, null)
      const second = generateSortOrder(first, null)
      const middle = generateSortOrder(first, second)

      expect(compareSortOrder(first, middle)).toBe(-1)
      expect(compareSortOrder(middle, second)).toBe(-1)
    })
  })

  describe('generateSortOrders', () => {
    test('generates multiple evenly-spaced keys', () => {
      const keys = generateSortOrders(null, null, 5)
      expect(keys).toHaveLength(5)

      // Verify they are sorted
      for (let i = 0; i < keys.length - 1; i++) {
        expect(compareSortOrder(keys[i], keys[i + 1])).toBe(-1)
      }
    })
  })

  describe('generateInitialSortOrder', () => {
    test('generates key before existing first (prepend behavior)', () => {
      const existingFirst = generateSortOrder(null, null)
      const newFirst = generateInitialSortOrder(existingFirst)
      expect(compareSortOrder(newFirst, existingFirst)).toBe(-1)
    })

    test('works with empty list', () => {
      const first = generateInitialSortOrder(null)
      expect(typeof first).toBe('string')
    })
  })

  describe('generateAppendSortOrder', () => {
    test('generates key after existing last', () => {
      const existingLast = generateSortOrder(null, null)
      const newLast = generateAppendSortOrder(existingLast)
      expect(compareSortOrder(existingLast, newLast)).toBe(-1)
    })
  })

  describe('compareSortOrder', () => {
    test('returns -1 when a < b', () => {
      expect(compareSortOrder('a0', 'a1')).toBe(-1)
    })

    test('returns 1 when a > b', () => {
      expect(compareSortOrder('a1', 'a0')).toBe(1)
    })

    test('returns 0 when a === b', () => {
      expect(compareSortOrder('a0', 'a0')).toBe(0)
    })

    test('handles null values (sort to end)', () => {
      expect(compareSortOrder(null, 'a0')).toBe(1)
      expect(compareSortOrder('a0', null)).toBe(-1)
      expect(compareSortOrder(null, null)).toBe(0)
    })
  })

  describe('isValidSortOrder', () => {
    test('returns true for valid keys', () => {
      expect(isValidSortOrder('a0')).toBe(true)
      expect(isValidSortOrder('Zz')).toBe(true)
    })

    test('returns false for invalid keys', () => {
      expect(isValidSortOrder('')).toBe(false)
      expect(isValidSortOrder(null)).toBe(false)
      expect(isValidSortOrder(undefined)).toBe(false)
      expect(isValidSortOrder(123)).toBe(false)
    })
  })

  describe('getSurroundingSortOrders', () => {
    test('returns correct before/after for middle insertion', () => {
      const items = [{ sortOrder: 'a0' }, { sortOrder: 'a1' }, { sortOrder: 'a2' }]

      const result = getSurroundingSortOrders(items, 1)
      expect(result.before).toBe('a0')
      expect(result.after).toBe('a1')
    })

    test('returns null for before when at beginning', () => {
      const items = [{ sortOrder: 'a0' }, { sortOrder: 'a1' }]
      const result = getSurroundingSortOrders(items, 0)
      expect(result.before).toBeNull()
      expect(result.after).toBe('a0')
    })

    test('returns null for after when at end', () => {
      const items = [{ sortOrder: 'a0' }, { sortOrder: 'a1' }]
      const result = getSurroundingSortOrders(items, 2)
      expect(result.before).toBe('a1')
      expect(result.after).toBeNull()
    })
  })

  describe('calculateMoveTargetSortOrder', () => {
    test('returns null when source equals destination', () => {
      const items = [{ sortOrder: 'a0' }, { sortOrder: 'a1' }]
      const result = calculateMoveTargetSortOrder(items, 0, 0)
      expect(result).toBeNull()
    })

    test('calculates new sort order when moving down', () => {
      const items = [{ sortOrder: 'a0' }, { sortOrder: 'a1' }, { sortOrder: 'a2' }]
      const newOrder = calculateMoveTargetSortOrder(items, 0, 2)
      expect(newOrder).not.toBeNull()
      // Should be between a1 and a2
      expect(compareSortOrder(newOrder!, 'a1')).toBe(1)
      expect(compareSortOrder(newOrder!, 'a2')).toBe(-1)
    })

    test('calculates new sort order when moving up', () => {
      const items = [{ sortOrder: 'a0' }, { sortOrder: 'a1' }, { sortOrder: 'a2' }]
      const newOrder = calculateMoveTargetSortOrder(items, 2, 0)
      expect(newOrder).not.toBeNull()
      // Should be before a0
      expect(compareSortOrder(newOrder!, 'a0')).toBe(-1)
    })
  })

  describe('sort order stability', () => {
    test('can insert many items between two keys', () => {
      let before = generateSortOrder(null, null)
      let after = generateSortOrder(before, null)

      // Insert 50 items between before and after
      for (let i = 0; i < 50; i++) {
        const middle = generateSortOrder(before, after)
        expect(compareSortOrder(before, middle)).toBe(-1)
        expect(compareSortOrder(middle, after)).toBe(-1)
        // Move before up to the middle for next iteration
        before = middle
      }
    })

    test('maintains sort order with standard string comparison', () => {
      const keys = generateSortOrders(null, null, 100)
      const sorted = [...keys].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
      expect(keys).toEqual(sorted)
    })
  })
})
