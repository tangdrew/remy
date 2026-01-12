/**
 * ScheduleCard - Display schedule details with tabs
 * Shows overview, execution history, and configuration
 */

import type { Schedule, ScheduleRun } from '@remy/core'
import { Clock, Settings, TrendingUp } from 'lucide-react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ExecutionHistory } from './ExecutionHistory'
import { ScheduleStatistics } from './ScheduleStatistics'
import { TemplateVariableDocs } from './TemplateVariableDocs'

interface ScheduleCardProps {
  schedule: Schedule
  runs: ScheduleRun[]
}

export function ScheduleCard({ schedule, runs }: ScheduleCardProps) {
  return (
    <Tabs defaultValue="overview" className="flex-1 flex flex-col">
      <TabsList>
        <TabsTrigger value="overview">
          <TrendingUp className="h-4 w-4 mr-2" />
          Overview
        </TabsTrigger>
        <TabsTrigger value="history">
          <Clock className="h-4 w-4 mr-2" />
          Execution History
        </TabsTrigger>
        <TabsTrigger value="config">
          <Settings className="h-4 w-4 mr-2" />
          Config
        </TabsTrigger>
      </TabsList>

      <TabsContent value="overview" className="flex-1 space-y-6 overflow-auto">
        {/* Statistics */}
        <div>
          <h2 className="text-lg font-semibold mb-4">Statistics</h2>
          <ScheduleStatistics runs={runs} />
        </div>

        {/* Execution Details */}
        <div>
          <h2 className="text-lg font-semibold mb-2">
            {schedule.execution === 'agent' ? 'Prompt' : 'Function'}
          </h2>
          <div className="border rounded-md p-4 bg-muted/50">
            {schedule.execution === 'agent' ? (
              <pre className="text-sm whitespace-pre-wrap font-mono">{schedule.prompt}</pre>
            ) : (
              <div className="space-y-2">
                <div>
                  <p className="text-xs text-muted-foreground">Function</p>
                  <p className="text-sm font-mono">{schedule.function}</p>
                </div>
                {schedule.config && (
                  <div>
                    <p className="text-xs text-muted-foreground">Configuration</p>
                    <pre className="text-sm whitespace-pre-wrap font-mono bg-background p-2 rounded mt-1">
                      {JSON.stringify(schedule.config, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Recent Runs */}
        <div>
          <h2 className="text-lg font-semibold mb-4">Recent Runs</h2>
          <ExecutionHistory runs={runs.slice(0, 5)} />
        </div>
      </TabsContent>

      <TabsContent value="history" className="flex-1 overflow-auto">
        <ExecutionHistory runs={runs} />
      </TabsContent>

      <TabsContent value="config" className="flex-1 space-y-6 overflow-auto">
        {/* General Settings */}
        <div>
          <h2 className="text-lg font-semibold mb-4">General Settings</h2>
          <div className="space-y-3 border rounded-md p-4">
            <div>
              <p className="text-sm font-medium">Name</p>
              <p className="text-sm text-muted-foreground">{schedule.name}</p>
            </div>
            <div>
              <p className="text-sm font-medium">
                {schedule.type === 'recurring' ? 'Cron Expression' : 'Run At'}
              </p>
              <p className="text-sm text-muted-foreground font-mono">
                {schedule.type === 'recurring'
                  ? schedule.cron
                  : new Date(schedule.runAt).toLocaleString()}
              </p>
            </div>
            <div>
              <p className="text-sm font-medium">Enabled</p>
              <p className="text-sm text-muted-foreground">{schedule.enabled ? 'Yes' : 'No'}</p>
            </div>
            <div>
              <p className="text-sm font-medium">Timezone</p>
              <p className="text-sm text-muted-foreground">{schedule.timezone}</p>
            </div>
          </div>
        </div>

        {/* Execution-specific Settings */}
        {schedule.execution === 'agent' ? (
          <div>
            <h2 className="text-lg font-semibold mb-4">Thread Settings</h2>
            <div className="space-y-3 border rounded-md p-4">
              <div>
                <p className="text-sm font-medium">Title Template</p>
                <p className="text-sm text-muted-foreground">
                  {schedule.threadTitleTemplate || 'None'}
                </p>
              </div>
              <div>
                <p className="text-sm font-medium">Allowed Tools</p>
                <p className="text-sm text-muted-foreground">
                  {schedule.allowedTools.length > 0
                    ? schedule.allowedTools.join(', ')
                    : 'All tools'}
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div>
            <h2 className="text-lg font-semibold mb-4">Function Details</h2>
            <div className="space-y-3 border rounded-md p-4">
              <div>
                <p className="text-sm font-medium">Function Name</p>
                <p className="text-sm text-muted-foreground font-mono">{schedule.function}</p>
              </div>
              {schedule.config && (
                <div>
                  <p className="text-sm font-medium">Configuration</p>
                  <pre className="text-sm text-muted-foreground font-mono bg-background p-2 rounded mt-1">
                    {JSON.stringify(schedule.config, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Retry Settings */}
        <div>
          <h2 className="text-lg font-semibold mb-4">Retry Settings</h2>
          <div className="space-y-3 border rounded-md p-4">
            <div>
              <p className="text-sm font-medium">Retry Enabled</p>
              <p className="text-sm text-muted-foreground">
                {schedule.retryEnabled ? 'Yes' : 'No'}
              </p>
            </div>
            {schedule.retryEnabled && (
              <>
                <div>
                  <p className="text-sm font-medium">Max Retries</p>
                  <p className="text-sm text-muted-foreground">{schedule.maxRetries}</p>
                </div>
                <div>
                  <p className="text-sm font-medium">Retry Delay</p>
                  <p className="text-sm text-muted-foreground">{schedule.retryDelayMs}ms</p>
                </div>
                <div>
                  <p className="text-sm font-medium">Backoff Multiplier</p>
                  <p className="text-sm text-muted-foreground">{schedule.retryBackoffMultiplier}</p>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Template Variables Documentation */}
        {schedule.execution === 'agent' && (
          <div>
            <h2 className="text-lg font-semibold mb-4">Template Variables</h2>
            <TemplateVariableDocs />
          </div>
        )}
      </TabsContent>
    </Tabs>
  )
}
