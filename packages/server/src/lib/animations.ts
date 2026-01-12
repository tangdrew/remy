/**
 * Animation presets for consistent, performant UI animations.
 *
 * Uses CSS custom properties and Tailwind utilities for 60fps transitions.
 * All animations use GPU-accelerated properties (opacity, transform).
 */

/**
 * Custom easing function: cubic-bezier(0.25, 0.1, 0.25, 1)
 * Provides smooth, natural motion for UI elements.
 */
export const EASING = {
  /**
   * Standard easing for most animations.
   * Similar to ease-in-out but with more character.
   */
  standard: 'cubic-bezier(0.25, 0.1, 0.25, 1)',

  /**
   * Snappy easing for quick interactions.
   */
  snappy: 'cubic-bezier(0.4, 0, 0.2, 1)',

  /**
   * Smooth easing for gentle transitions.
   */
  smooth: 'cubic-bezier(0.4, 0, 0.6, 1)',
} as const

/**
 * Standard animation durations in milliseconds.
 * Keep animations fast (100-200ms) for responsive feel.
 */
export const DURATION = {
  fast: 100,
  normal: 150,
  slow: 200,
} as const

/**
 * Animation preset: List item enter/exit
 *
 * Usage with Tailwind:
 * ```tsx
 * <div className="animate-in slide-in-from-left-2 fade-in duration-150">
 *   List Item
 * </div>
 * ```
 */
export const listItemAnimation = {
  enter: {
    opacity: 0,
    x: -8,
  },
  exit: {
    opacity: 0,
    x: 8,
  },
  duration: DURATION.normal,
  easing: EASING.standard,

  /**
   * Tailwind classes for list item animations.
   */
  classes: {
    enter: 'animate-in slide-in-from-left-2 fade-in duration-150',
    exit: 'animate-out slide-out-to-right-2 fade-out duration-150',
  },
} as const

/**
 * Animation preset: Sidebar expand/collapse
 *
 * Usage:
 * ```tsx
 * <aside
 *   className={cn(
 *     'transition-all duration-200',
 *     isOpen ? 'w-64' : 'w-12'
 *   )}
 *   style={{ transitionTimingFunction: EASING.standard }}
 * >
 *   Sidebar
 * </aside>
 * ```
 */
export const sidebarAnimation = {
  duration: DURATION.slow,
  easing: EASING.standard,

  /**
   * Width values for collapsed/expanded states.
   */
  widths: {
    collapsed: '3rem', // 48px
    expanded: '16rem', // 256px
  },

  /**
   * CSS properties to transition.
   */
  properties: ['width', 'opacity'] as const,

  /**
   * Tailwind class for smooth width transitions.
   */
  classes: {
    base: 'transition-all duration-200',
  },
} as const

/**
 * Animation preset: Modal open/close
 *
 * Usage:
 * ```tsx
 * <DialogContent className="data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 duration-200">
 *   Modal Content
 * </DialogContent>
 * ```
 */
export const modalAnimation = {
  enter: {
    opacity: 0,
    scale: 0.95,
  },
  exit: {
    opacity: 0,
    scale: 0.95,
  },
  duration: DURATION.slow,
  easing: EASING.standard,

  /**
   * Tailwind classes for modal animations.
   * Works with Radix UI data-state attributes.
   */
  classes: {
    overlay:
      'data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
    content:
      'data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 duration-200',
  },
} as const

/**
 * Animation preset: Command palette open/close
 *
 * Usage:
 * ```tsx
 * <div className="data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:slide-out-to-top-2 data-[state=open]:slide-in-from-top-2 duration-200">
 *   Command Palette
 * </div>
 * ```
 */
export const commandAnimation = {
  enter: {
    opacity: 0,
    y: -8,
  },
  exit: {
    opacity: 0,
    y: -8,
  },
  duration: DURATION.slow,
  easing: EASING.standard,

  /**
   * Tailwind classes for command palette animations.
   */
  classes: {
    overlay:
      'data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
    content:
      'data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:slide-out-to-top-2 data-[state=open]:slide-in-from-top-2 duration-200',
  },
} as const

/**
 * Animation preset: Toast notifications
 *
 * Usage:
 * ```tsx
 * <div className="data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:slide-out-to-right-full data-[state=open]:slide-in-from-right-full duration-150">
 *   Toast
 * </div>
 * ```
 */
export const toastAnimation = {
  enter: {
    opacity: 0,
    x: '100%',
  },
  exit: {
    opacity: 0,
    x: '100%',
  },
  duration: DURATION.normal,
  easing: EASING.snappy,

  /**
   * Tailwind classes for toast animations.
   */
  classes: {
    enter:
      'data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-right-full duration-150',
    exit: 'data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:slide-out-to-right-full duration-150',
  },
} as const

/**
 * Helper function to create staggered animations for lists.
 *
 * @param index - Item index in the list
 * @param baseDelay - Base delay in milliseconds (default: 30ms)
 * @returns CSS delay value
 *
 * @example
 * ```tsx
 * {items.map((item, i) => (
 *   <div
 *     key={item.id}
 *     className={listItemAnimation.classes.enter}
 *     style={{ animationDelay: getStaggerDelay(i) }}
 *   >
 *     {item.name}
 *   </div>
 * ))}
 * ```
 */
export function getStaggerDelay(index: number, baseDelay = 30): string {
  return `${index * baseDelay}ms`
}

/**
 * Helper to create a transition string for inline styles.
 *
 * @param properties - CSS properties to transition
 * @param duration - Duration in milliseconds
 * @param easing - Easing function
 * @returns CSS transition value
 *
 * @example
 * ```tsx
 * <div style={{ transition: createTransition(['width', 'opacity'], 200) }}>
 *   Transitioning element
 * </div>
 * ```
 */
export function createTransition(
  properties: string[],
  duration = DURATION.normal,
  easing = EASING.standard
): string {
  return properties.map((prop) => `${prop} ${duration}ms ${easing}`).join(', ')
}

/**
 * Reduced motion media query helper.
 * Use to respect user's motion preferences.
 *
 * @example
 * ```tsx
 * <div className={cn(
 *   listItemAnimation.classes.enter,
 *   reducedMotion && 'duration-0'
 * )}>
 *   Respects motion preferences
 * </div>
 * ```
 */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * CSS custom properties for animation configuration.
 * Add these to your global CSS or component styles.
 */
export const animationVars = {
  '--animation-duration-fast': `${DURATION.fast}ms`,
  '--animation-duration-normal': `${DURATION.normal}ms`,
  '--animation-duration-slow': `${DURATION.slow}ms`,
  '--animation-easing-standard': EASING.standard,
  '--animation-easing-snappy': EASING.snappy,
  '--animation-easing-smooth': EASING.smooth,
} as const
