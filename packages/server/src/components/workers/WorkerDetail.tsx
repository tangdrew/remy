/**
 * WorkerDetail component
 * Expandable view showing full worker details including all tools
 */

import type { Worker } from '@remy/core'
import { useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ToolCard } from './ToolCard'

interface WorkerDetailProps {
  worker: Worker
}

export function WorkerDetail({ worker }: WorkerDetailProps) {
  const [showTools, setShowTools] = useState(false)

  // Parse tools if they exist
  const tools = worker.tools as Array<{
    name: string
    description?: string
    inputSchema?: {
      type?: string
      properties?: Record<string, unknown>
      required?: string[]
      [key: string]: unknown
    }
    [key: string]: unknown
  }> | null

  const toolCount = tools?.length || 0

  return (
    <div className="space-y-4">
      {/* Platform Information */}
      {worker.platform && (
        <Card className="bg-card/30">
          <CardHeader>
            <CardTitle className="text-sm">Platform</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-2 text-sm">
              {worker.platform.os && (
                <div>
                  <span className="text-muted-foreground">OS:</span>{' '}
                  <span className="font-mono">{worker.platform.os}</span>
                </div>
              )}
              {worker.platform.arch && (
                <div>
                  <span className="text-muted-foreground">Arch:</span>{' '}
                  <span className="font-mono">{worker.platform.arch}</span>
                </div>
              )}
              {worker.platform.hostname && (
                <div className="col-span-2">
                  <span className="text-muted-foreground">Hostname:</span>{' '}
                  <span className="font-mono">{worker.platform.hostname}</span>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Capabilities */}
      {worker.capabilities.length > 0 && (
        <Card className="bg-card/30">
          <CardHeader>
            <CardTitle className="text-sm">Capabilities</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2">
              {worker.capabilities.map((capability) => (
                <Badge key={capability} variant="secondary">
                  {capability}
                </Badge>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Tools */}
      {toolCount > 0 && (
        <Card className="bg-card/30">
          <CardHeader>
            <CardTitle className="text-sm flex items-center justify-between">
              <span>Tools ({toolCount})</span>
              <button
                type="button"
                onClick={() => setShowTools(!showTools)}
                className="text-xs text-primary hover:underline"
              >
                {showTools ? 'Hide' : 'Show'}
              </button>
            </CardTitle>
          </CardHeader>
          {showTools && (
            <CardContent>
              <div className="space-y-2">
                {tools?.map((tool) => (
                  <ToolCard key={tool.name} tool={tool} />
                ))}
              </div>
            </CardContent>
          )}
        </Card>
      )}

      {/* Last Heartbeat */}
      {worker.lastHeartbeat && (
        <Card className="bg-card/30">
          <CardHeader>
            <CardTitle className="text-sm">Last Heartbeat</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-sm text-muted-foreground">
              {new Date(worker.lastHeartbeat).toLocaleString()}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Worker ID */}
      <Card className="bg-card/30">
        <CardHeader>
          <CardTitle className="text-sm">Worker ID</CardTitle>
        </CardHeader>
        <CardContent>
          <code className="text-xs text-muted-foreground break-all">{worker.id}</code>
        </CardContent>
      </Card>
    </div>
  )
}
