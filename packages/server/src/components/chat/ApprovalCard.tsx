/**
 * ApprovalCard component
 *
 * Displays a pending tool approval request with approve/deny actions.
 * Shows tool name, arguments, and expiration countdown.
 *
 * Usage:
 * ```tsx
 * <ApprovalCard
 *   approval={approval}
 *   onApprove={(id) => handleApprove(id)}
 *   onDeny={(id) => handleDeny(id)}
 * />
 * ```
 */

import type { Approval } from '@remy/core'
import { useEffect, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  formatTimeRemaining,
  getApprovalTimeRemaining,
  isApprovalExpired,
  submitApprovalDecision,
} from '@/lib/approval/manager'
import { cn } from '@/lib/utils'

interface ApprovalCardProps {
  /** The approval to display */
  approval: Approval
  /** Callback when approval is approved */
  onApprove?: (id: string) => void
  /** Callback when approval is denied */
  onDeny?: (id: string) => void
  /** Optional className for styling */
  className?: string
}

export function ApprovalCard({ approval, onApprove, onDeny, className }: ApprovalCardProps) {
  const [timeRemaining, setTimeRemaining] = useState<number | null>(
    getApprovalTimeRemaining(approval)
  )
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Update countdown timer
  useEffect(() => {
    if (!approval.expiresAt || approval.status !== 'pending') return

    const interval = setInterval(() => {
      const remaining = getApprovalTimeRemaining(approval)
      setTimeRemaining(remaining)

      // Stop updating if expired
      if (remaining === 0) {
        clearInterval(interval)
      }
    }, 1000)

    return () => clearInterval(interval)
  }, [approval.expiresAt, approval.status])

  const handleApprove = async () => {
    setIsSubmitting(true)
    setError(null)
    try {
      await submitApprovalDecision(approval.id, 'approved')
      onApprove?.(approval.id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to approve')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleDeny = async () => {
    setIsSubmitting(true)
    setError(null)
    try {
      await submitApprovalDecision(approval.id, 'denied')
      onDeny?.(approval.id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to deny')
    } finally {
      setIsSubmitting(false)
    }
  }

  const expired = isApprovalExpired(approval)
  const isPending = approval.status === 'pending' && !expired

  // Format arguments for display
  const formatArguments = (args: unknown): string => {
    if (typeof args === 'string') return args
    if (typeof args === 'object' && args !== null) {
      return JSON.stringify(args, null, 2)
    }
    return String(args)
  }

  return (
    <Card
      className={cn(
        'border-l-4 transition-all',
        isPending && 'border-l-yellow-500 bg-yellow-50/50 dark:bg-yellow-950/20',
        approval.status === 'approved' && 'border-l-green-500 bg-green-50/50 dark:bg-green-950/20',
        approval.status === 'denied' && 'border-l-red-500 bg-red-50/50 dark:bg-red-950/20',
        expired && 'border-l-gray-500 bg-gray-50/50 dark:bg-gray-950/20 opacity-60',
        className
      )}
    >
      <CardHeader>
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <CardTitle className="text-base flex items-center gap-2">
              <span>Tool Approval Required</span>
              {isPending && (
                <Badge
                  variant="outline"
                  className="bg-yellow-100 text-yellow-800 border-yellow-300"
                >
                  Pending
                </Badge>
              )}
              {approval.status === 'approved' && (
                <Badge variant="outline" className="bg-green-100 text-green-800 border-green-300">
                  Approved
                </Badge>
              )}
              {approval.status === 'denied' && (
                <Badge variant="outline" className="bg-red-100 text-red-800 border-red-300">
                  Denied
                </Badge>
              )}
              {expired && (
                <Badge variant="outline" className="bg-gray-100 text-gray-800 border-gray-300">
                  Expired
                </Badge>
              )}
            </CardTitle>
            <CardDescription className="font-mono text-sm">{approval.tool}</CardDescription>
          </div>

          {/* Timer */}
          {isPending && timeRemaining !== null && (
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <svg
                className="w-3.5 h-3.5"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
              >
                <title>Clock</title>
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
              <span>{formatTimeRemaining(timeRemaining)}</span>
            </div>
          )}
        </div>
      </CardHeader>

      <CardContent>
        {/* Summary if available */}
        {approval.summary && <p className="text-sm text-foreground mb-3">{approval.summary}</p>}

        {/* Arguments */}
        <div className="space-y-2">
          <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
            Arguments
          </h4>
          <pre className="text-xs bg-muted/50 rounded-md p-3 overflow-x-auto border border-border/50">
            <code className="text-foreground/90">{formatArguments(approval.arguments)}</code>
          </pre>
        </div>

        {/* Error message */}
        {error && (
          <div className="mt-3 text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-md p-2">
            {error}
          </div>
        )}
      </CardContent>

      {/* Actions - only show for pending approvals */}
      {isPending && (
        <CardFooter className="flex gap-2 justify-end">
          <Button
            variant="outline"
            size="sm"
            onClick={handleDeny}
            disabled={isSubmitting}
            className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-950/30"
          >
            {isSubmitting ? 'Denying...' : 'Deny'}
          </Button>
          <Button
            variant="default"
            size="sm"
            onClick={handleApprove}
            disabled={isSubmitting}
            className="bg-green-600 hover:bg-green-700 text-white"
          >
            {isSubmitting ? 'Approving...' : 'Approve'}
          </Button>
        </CardFooter>
      )}

      {/* Show decision info for resolved approvals */}
      {!isPending && (
        <CardFooter className="text-xs text-muted-foreground">
          {approval.decidedBy && approval.decidedAt && (
            <span>
              Decided by {approval.decidedBy} at {approval.decidedAt.toLocaleString()}
            </span>
          )}
        </CardFooter>
      )}
    </Card>
  )
}
