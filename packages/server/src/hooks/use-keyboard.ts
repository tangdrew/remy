/**
 * useKeyboard Hook
 *
 * Manages global keyboard shortcuts with support for:
 * - Modifier keys (Meta, Ctrl, Shift, Alt)
 * - Sequential shortcuts (e.g., 'G T' = press G then T)
 * - Context awareness (don't trigger in input fields)
 * - Automatic cleanup
 */

import { useCallback, useEffect, useRef } from 'react'
import type { Shortcut } from '@/lib/shortcuts'
import { isInputElement, matchesShortcut } from '@/lib/shortcuts'

interface UseKeyboardOptions {
  /** Whether keyboard shortcuts are enabled */
  enabled?: boolean
  /** Current context (e.g., 'thread', 'task') for context-aware shortcuts */
  context?: string
}

/**
 * Sequential key tracker for shortcuts like 'G T'
 */
class SequentialKeyTracker {
  private lastKey: string | null = null
  private lastKeyTime = 0
  private readonly timeout = 1000 // 1 second timeout

  reset() {
    this.lastKey = null
    this.lastKeyTime = 0
  }

  recordKey(key: string): string[] {
    const now = Date.now()

    // If timeout expired, start fresh
    if (now - this.lastKeyTime > this.timeout) {
      this.lastKey = key
      this.lastKeyTime = now
      return [key]
    }

    // Return sequence
    const sequence = this.lastKey ? [this.lastKey, key] : [key]
    this.lastKey = key
    this.lastKeyTime = now

    return sequence
  }

  hasLastKey(): boolean {
    const now = Date.now()
    return this.lastKey !== null && now - this.lastKeyTime < this.timeout
  }
}

/**
 * Global keyboard shortcuts hook
 *
 * @example
 * ```tsx
 * const shortcuts: Shortcut[] = [
 *   {
 *     id: 'open-command',
 *     label: 'Open Command Palette',
 *     keys: ['Meta', 'k'],
 *     action: () => setCommandPaletteOpen(true),
 *   },
 *   {
 *     id: 'nav-threads',
 *     label: 'Go to Threads',
 *     keys: ['g', 't'],
 *     sequential: true,
 *     action: () => navigate('/threads'),
 *   },
 * ]
 *
 * useKeyboard(shortcuts)
 * ```
 */
export function useKeyboard(shortcuts: Shortcut[], options: UseKeyboardOptions = {}) {
  const { enabled = true, context } = options
  const sequentialTracker = useRef(new SequentialKeyTracker())

  const handleKeyDown = useCallback(
    (event: KeyboardEvent) => {
      if (!enabled) return

      // Skip if in input field (unless shortcut allows it)
      const target = event.target as Element
      const inInput = isInputElement(target)

      // Filter shortcuts by context and input allowance
      const activeShortcuts = shortcuts.filter((shortcut) => {
        // Check context match
        if (shortcut.context && shortcut.context !== context) {
          return false
        }

        // Check input allowance
        if (inInput && !shortcut.allowInInput) {
          return false
        }

        return true
      })

      // Handle sequential shortcuts
      const sequentialShortcuts = activeShortcuts.filter((s) => s.sequential)
      if (sequentialShortcuts.length > 0) {
        const sequence = sequentialTracker.current.recordKey(event.key)

        for (const shortcut of sequentialShortcuts) {
          // Check if sequence matches
          if (sequence.length === shortcut.keys.length) {
            const matches = sequence.every(
              (key, index) => key.toLowerCase() === shortcut.keys[index].toLowerCase()
            )

            if (matches) {
              event.preventDefault()
              sequentialTracker.current.reset()
              shortcut.action()
              return
            }
          }
        }
      }

      // Handle regular shortcuts
      const regularShortcuts = activeShortcuts.filter((s) => !s.sequential)
      for (const shortcut of regularShortcuts) {
        if (matchesShortcut(event, shortcut.keys)) {
          event.preventDefault()
          sequentialTracker.current.reset()
          shortcut.action()
          return
        }
      }
    },
    [enabled, shortcuts, context]
  )

  useEffect(() => {
    if (!enabled) return

    // Add global listener
    window.addEventListener('keydown', handleKeyDown)

    // Cleanup
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      sequentialTracker.current.reset()
    }
  }, [enabled, handleKeyDown])
}

/**
 * Hook for a single keyboard shortcut
 *
 * @example
 * ```tsx
 * useShortcut(['Meta', 'k'], () => {
 *   setCommandPaletteOpen(true)
 * })
 * ```
 */
export function useShortcut(
  keys: string[],
  action: () => void,
  options: {
    enabled?: boolean
    sequential?: boolean
    allowInInput?: boolean
  } = {}
) {
  const { enabled = true, sequential = false, allowInInput = false } = options

  const shortcut: Shortcut = {
    id: `shortcut-${keys.join('-')}`,
    label: keys.join(' + '),
    keys,
    sequential,
    action,
    allowInInput,
  }

  useKeyboard([shortcut], { enabled })
}

/**
 * Hook for creating a hotkey (single key shortcut)
 *
 * @example
 * ```tsx
 * useHotkey('/', () => {
 *   searchInputRef.current?.focus()
 * })
 * ```
 */
export function useHotkey(
  key: string,
  action: () => void,
  options: {
    enabled?: boolean
    allowInInput?: boolean
  } = {}
) {
  useShortcut([key], action, { ...options, sequential: false })
}
