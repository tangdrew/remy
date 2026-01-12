/**
 * Global Keyboard Shortcuts
 *
 * Defines all keyboard shortcuts used throughout the Remy app.
 * Based on Linear's keyboard-first design principles.
 */

export type ModifierKey = 'Meta' | 'Ctrl' | 'Shift' | 'Alt'
export type KeyboardKey = string

/**
 * Shortcut definition
 */
export interface Shortcut {
  /** Unique identifier for the shortcut */
  id: string
  /** Human-readable label */
  label: string
  /** Keys to press (e.g., ['Meta', 'k'] or ['g', 't']) */
  keys: KeyboardKey[]
  /** Whether this is a sequential shortcut (like 'G T') */
  sequential?: boolean
  /** Action to execute when shortcut is triggered */
  action: () => void
  /** Optional context where shortcut is active (e.g., 'thread', 'task') */
  context?: string
  /** Whether shortcut should work in input fields */
  allowInInput?: boolean
}

/**
 * Shortcut category for organizing in command palette
 */
export interface ShortcutCategory {
  id: string
  label: string
  shortcuts: Shortcut[]
}

/**
 * Convert keys array to display string
 * @example keysToString(['Meta', 'k']) => '⌘K'
 * @example keysToString(['g', 't']) => 'G T'
 */
export function keysToString(keys: KeyboardKey[], sequential = false): string {
  const modifierMap: Record<string, string> = {
    Meta: '⌘',
    Ctrl: '⌃',
    Shift: '⇧',
    Alt: '⌥',
  }

  const mapped = keys.map((key) => {
    // Replace modifiers with symbols
    if (key in modifierMap) {
      return modifierMap[key]
    }
    // Uppercase single letters
    if (key.length === 1) {
      return key.toUpperCase()
    }
    return key
  })

  // Sequential shortcuts use spaces, regular shortcuts don't
  return sequential ? mapped.join(' ') : mapped.join('')
}

/**
 * Check if an element is an input field
 */
export function isInputElement(element: Element | null): boolean {
  if (!element) return false

  const tagName = element.tagName.toLowerCase()
  const isEditable = element.getAttribute('contenteditable') === 'true'

  return tagName === 'input' || tagName === 'textarea' || tagName === 'select' || isEditable
}

/**
 * Check if a key event matches a shortcut
 */
export function matchesShortcut(event: KeyboardEvent, keys: KeyboardKey[]): boolean {
  // For single key shortcuts
  if (keys.length === 1) {
    const key = keys[0]

    // Check if it's a modifier
    if (key === 'Meta') return event.metaKey
    if (key === 'Ctrl') return event.ctrlKey
    if (key === 'Shift') return event.shiftKey
    if (key === 'Alt') return event.altKey

    // Check regular key
    return event.key.toLowerCase() === key.toLowerCase()
  }

  // For multi-key shortcuts (e.g., Meta+K)
  const modifiers = keys.filter((k) => ['Meta', 'Ctrl', 'Shift', 'Alt'].includes(k))
  const regularKeys = keys.filter((k) => !['Meta', 'Ctrl', 'Shift', 'Alt'].includes(k))

  // Check all modifiers are pressed
  for (const mod of modifiers) {
    if (mod === 'Meta' && !event.metaKey) return false
    if (mod === 'Ctrl' && !event.ctrlKey) return false
    if (mod === 'Shift' && !event.shiftKey) return false
    if (mod === 'Alt' && !event.altKey) return false
  }

  // Check regular key matches
  if (regularKeys.length === 1) {
    return event.key.toLowerCase() === regularKeys[0].toLowerCase()
  }

  return false
}

/**
 * Get platform-specific modifier key name
 */
export function getPlatformModifier(): ModifierKey {
  if (typeof navigator === 'undefined') return 'Meta'
  return navigator.platform.toLowerCase().includes('mac') ? 'Meta' : 'Ctrl'
}

/**
 * Normalize key name for consistency
 */
export function normalizeKey(key: string): string {
  // Normalize common key names
  const keyMap: Record<string, string> = {
    cmd: 'Meta',
    command: 'Meta',
    ctrl: 'Ctrl',
    control: 'Ctrl',
    shift: 'Shift',
    alt: 'Alt',
    option: 'Alt',
    esc: 'Escape',
    escape: 'Escape',
  }

  const normalized = key.toLowerCase()
  return keyMap[normalized] || key
}
