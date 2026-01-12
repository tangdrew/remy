/**
 * WorkerCard component
 * Shows worker status, name, capabilities, last heartbeat
 */

import type { Worker } from '@remy/core'
import { useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { WorkerDetail } from './WorkerDetail'

interface WorkerCardProps {
  worker: Worker
  onEditName: (worker: Worker) => void
}

export function WorkerCard({ worker, onEditName }: WorkerCardProps) {
  const [expanded, setExpanded] = useState(false)

  // Determine status badge color
  const statusVariant = worker.status === 'online' ? 'default' : 'destructive'
  const statusColor =
    worker.status === 'online'
      ? 'bg-green-500/20 text-green-700 dark:text-green-400 border-green-500/30'
      : 'bg-red-500/20 text-red-700 dark:text-red-400 border-red-500/30'

  // Display name or ID
  const displayName = worker.name || worker.id

  // Time since last heartbeat
  const getHeartbeatStatus = () => {
    if (!worker.lastHeartbeat) return 'Never'

    const now = new Date()
    const lastBeat = new Date(worker.lastHeartbeat)
    const diffMs = now.getTime() - lastBeat.getTime()
    const diffSec = Math.floor(diffMs / 1000)
    const diffMin = Math.floor(diffSec / 60)
    const diffHour = Math.floor(diffMin / 60)
    const diffDay = Math.floor(diffHour / 24)

    if (diffSec < 60) return `${diffSec}s ago`
    if (diffMin < 60) return `${diffMin}m ago`
    if (diffHour < 24) return `${diffHour}h ago`
    return `${diffDay}d ago`
  }

  return (
    <Card className="bg-card/50 hover:bg-card/70 transition-colors">
      <CardHeader>
        <CardTitle className="text-base flex items-center justify-between">
          <span className="truncate">{displayName}</span>
          <CardAction>
            <Badge variant={statusVariant} className={statusColor}>
              {worker.status}
            </Badge>
          </CardAction>
        </CardTitle>
      </CardHeader>

      <CardContent className="space-y-3">
        {/* Quick info */}
        <div className="grid grid-cols-2 gap-2 text-sm">
          <div>
            <span className="text-muted-foreground">Capabilities:</span>{' '}
            <span className="font-medium">{worker.capabilities.length}</span>
          </div>
          <div>
            <span className="text-muted-foreground">Tools:</span>{' '}
            <span className="font-medium">
              {Array.isArray(worker.tools) ? worker.tools.length : 0}
            </span>
          </div>
          <div className="col-span-2">
            <span className="text-muted-foreground">Last seen:</span>{' '}
            <span className="font-medium">{getHeartbeatStatus()}</span>
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2 pt-2">
          <button
            type="button"
            onClick={() => setExpanded(!expanded)}
            className="text-xs text-primary hover:underline"
          >
            {expanded ? 'Hide details' : 'Show details'}
          </button>
          <span className="text-muted-foreground">•</span>
          <button
            type="button"
            onClick={() => onEditName(worker)}
            className="text-xs text-primary hover:underline"
          >
            Edit name
          </button>
        </div>

        {/* Expanded details */}
        {expanded && (
          <div className="pt-3 border-t border-border/40">
            <WorkerDetail worker={worker} />
          </div>
        )}
      </CardContent>
    </Card>
  )
}
