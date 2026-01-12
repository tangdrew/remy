/**
 * Utility Functions
 *
 * Common utilities used throughout the Remy server app.
 */

import { type ClassValue, clsx } from 'clsx'
import { format, formatDistanceToNow } from 'date-fns'
import { twMerge } from 'tailwind-merge'

/**
 * Merges Tailwind CSS classes with proper conflict resolution
 *
 * Combines clsx for conditional classes with tailwind-merge for
 * handling Tailwind class conflicts (e.g., "p-4 p-2" -> "p-2")
 *
 * @example
 * ```tsx
 * cn('px-4 py-2', isActive && 'bg-blue-500', className)
 * ```
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Formats a date relative to now (e.g., "2 hours ago", "in 3 days")
 *
 * @example
 * ```tsx
 * formatRelative(new Date()) // "less than a minute ago"
 * formatRelative(new Date(Date.now() - 3600000)) // "about 1 hour ago"
 * ```
 */
export function formatRelative(date: Date | string | number): string {
  const d = typeof date === 'string' || typeof date === 'number' ? new Date(date) : date
  return formatDistanceToNow(d, { addSuffix: true })
}

/**
 * Formats a date as a human-readable string
 *
 * @example
 * ```tsx
 * formatDate(new Date(), 'PPP') // "April 29th, 2021"
 * formatDate(new Date(), 'PPpp') // "Apr 29, 2021, 12:00:00 PM"
 * ```
 */
export function formatDate(date: Date | string | number, formatStr = 'PPP'): string {
  const d = typeof date === 'string' || typeof date === 'number' ? new Date(date) : date
  return format(d, formatStr)
}

/**
 * Truncates a string to a maximum length with ellipsis
 *
 * @example
 * ```tsx
 * truncate('Hello world', 8) // "Hello..."
 * truncate('Short', 10) // "Short"
 * ```
 */
export function truncate(str: string, maxLength: number): string {
  if (str.length <= maxLength) return str
  return `${str.slice(0, maxLength - 3)}...`
}

/**
 * Debounces a function call
 *
 * @example
 * ```tsx
 * const debouncedSearch = debounce((query: string) => {
 *   // expensive search operation
 * }, 300)
 * ```
 */
export function debounce<T extends (...args: any[]) => any>(
  func: T,
  wait: number
): (...args: Parameters<T>) => void {
  let timeout: ReturnType<typeof setTimeout> | null = null

  return function executedFunction(...args: Parameters<T>) {
    const later = () => {
      timeout = null
      func(...args)
    }

    if (timeout) {
      clearTimeout(timeout)
    }
    timeout = setTimeout(later, wait)
  }
}

/**
 * Generates a random ID string
 * For production use, consider using nanoid from the nanoid package
 *
 * @example
 * ```tsx
 * const id = randomId() // "k3x9j2m1"
 * ```
 */
export function randomId(length = 8): string {
  return Math.random()
    .toString(36)
    .substring(2, 2 + length)
}

/**
 * Type-safe Object.keys
 *
 * @example
 * ```tsx
 * const obj = { name: 'Alice', age: 30 }
 * objectKeys(obj) // ['name', 'age'] with proper typing
 * ```
 */
export function objectKeys<T extends Record<string, unknown>>(obj: T): Array<keyof T> {
  return Object.keys(obj) as Array<keyof T>
}

/**
 * Type-safe Object.entries
 *
 * @example
 * ```tsx
 * const obj = { name: 'Alice', age: 30 }
 * objectEntries(obj) // [['name', 'Alice'], ['age', 30]] with proper typing
 * ```
 */
export function objectEntries<T extends Record<string, unknown>>(
  obj: T
): Array<[keyof T, T[keyof T]]> {
  return Object.entries(obj) as Array<[keyof T, T[keyof T]]>
}

/**
 * Sleep for a specified number of milliseconds
 *
 * @example
 * ```tsx
 * await sleep(1000) // Wait 1 second
 * ```
 */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
