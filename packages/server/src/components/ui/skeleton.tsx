import { cn } from '@/lib/utils'
import { listItemAnimation } from '@/lib/animations'

/**
 * Skeleton loading component with smooth pulse animation.
 *
 * @example
 * ```tsx
 * // Basic skeleton
 * <Skeleton className="h-4 w-24" />
 *
 * // Card skeleton
 * <div className="space-y-2">
 *   <Skeleton className="h-32 w-full" />
 *   <Skeleton className="h-4 w-3/4" />
 *   <Skeleton className="h-4 w-1/2" />
 * </div>
 *
 * // Animated entry
 * <Skeleton className="h-4 w-24" animated />
 * ```
 */
function Skeleton({
  className,
  animated = false,
  ...props
}: React.ComponentProps<'div'> & {
  /**
   * Whether to animate the skeleton on mount.
   * Uses list item animation for smooth entry.
   */
  animated?: boolean
}) {
  return (
    <div
      data-slot="skeleton"
      className={cn(
        'bg-muted/50 rounded-md',
        // Smooth pulse animation
        'animate-pulse',
        // Optional entry animation
        animated && listItemAnimation.classes.enter,
        className
      )}
      {...props}
    />
  )
}

/**
 * Skeleton text component with preset height.
 */
function SkeletonText({
  className,
  lines = 1,
  animated = false,
  ...props
}: React.ComponentProps<'div'> & {
  /**
   * Number of text lines to display.
   */
  lines?: number
  /**
   * Whether to animate on mount.
   */
  animated?: boolean
}) {
  if (lines === 1) {
    return <Skeleton className={cn('h-4', className)} animated={animated} {...props} />
  }

  return (
    <div className="space-y-2" {...props}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton
          key={i}
          className={cn(
            'h-4',
            // Last line is shorter
            i === lines - 1 && 'w-4/5',
            className
          )}
          animated={animated}
          style={animated ? { animationDelay: `${i * 30}ms` } : undefined}
        />
      ))}
    </div>
  )
}

/**
 * Skeleton avatar component.
 */
function SkeletonAvatar({
  className,
  animated = false,
  ...props
}: React.ComponentProps<'div'> & {
  animated?: boolean
}) {
  return (
    <Skeleton className={cn('size-10 rounded-full', className)} animated={animated} {...props} />
  )
}

/**
 * Skeleton card component with preset layout.
 */
function SkeletonCard({
  className,
  animated = false,
  ...props
}: React.ComponentProps<'div'> & {
  animated?: boolean
}) {
  return (
    <div className={cn('space-y-3 rounded-lg border p-4', className)} {...props}>
      <Skeleton className="h-32 w-full" animated={animated} />
      <div className="space-y-2">
        <Skeleton className="h-4 w-3/4" animated={animated} style={{ animationDelay: '30ms' }} />
        <Skeleton className="h-4 w-1/2" animated={animated} style={{ animationDelay: '60ms' }} />
      </div>
    </div>
  )
}

export { Skeleton, SkeletonText, SkeletonAvatar, SkeletonCard }
