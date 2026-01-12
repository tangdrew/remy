/**
 * Schedule Detail Route - Individual schedule detail view
 * Shows the full details for a specific schedule with tabs:
 * - Overview (config & stats)
 * - Execution History
 * - Config (detailed settings)
 */

import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useCallback, useEffect, useState } from 'react'
import type { Schedule, ScheduleRun } from '@remy/core'
import { Calendar, Clock, Edit, Play, Settings, Trash2, TrendingUp } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  fetchSchedule,
  fetchScheduleRuns,
  triggerSchedule,
  updateSchedule,
  deleteSchedule,
} from '@/lib/hub-client'
import { ScheduleForm } from '@/components/schedules/ScheduleForm'
import { ScheduleCard } from '@/components/schedules/ScheduleCard'

export const Route = createFileRoute('/schedules/$id')({
  component: ScheduleDetailRoute,
})

function ScheduleDetailRoute() {
  const params = Route.useParams()
  const id = params.id
  const navigate = useNavigate()
  const [schedule, setSchedule] = useState<Schedule | null>(null)
  const [runs, setRuns] = useState<ScheduleRun[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showEditDialog, setShowEditDialog] = useState(false)
  const [showDeleteDialog, setShowDeleteDialog] = useState(false)
  const [triggering, setTriggering] = useState(false)
  const [deleting, setDeleting] = useState(false)

  // Load schedule and runs
  const loadData = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)
      const [scheduleData, runsData] = await Promise.all([fetchSchedule(id), fetchScheduleRuns(id)])
      setSchedule(scheduleData)
      setRuns(runsData)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch schedule details')
      console.error('Error fetching schedule details:', err)
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    loadData()
  }, [loadData])

  const handleEdit = useCallback(
    async (data: Parameters<typeof updateSchedule>[1]) => {
      if (!schedule) return

      try {
        const updated = await updateSchedule(id, data)
        setSchedule(updated)
        setShowEditDialog(false)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to update schedule')
        console.error('Error updating schedule:', err)
      }
    },
    [id, schedule]
  )

  const handleDelete = useCallback(async () => {
    try {
      setDeleting(true)
      await deleteSchedule(id)
      // Navigate back to schedules list
      navigate({ to: '/schedules' })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete schedule')
      console.error('Error deleting schedule:', err)
    } finally {
      setDeleting(false)
    }
  }, [id, navigate])

  const handleTrigger = useCallback(async () => {
    try {
      setTriggering(true)
      await triggerSchedule(id)
      // Reload data to show the new run
      await loadData()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to trigger schedule')
      console.error('Error triggering schedule:', err)
    } finally {
      setTriggering(false)
    }
  }, [id, loadData])

  const formatDateTime = (date: Date | null): string => {
    if (!date) return 'Never'
    return new Date(date).toLocaleString()
  }

  // Loading state
  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <p className="text-muted-foreground">Loading schedule...</p>
      </div>
    )
  }

  // Error state
  if (error || !schedule) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <p className="text-destructive">Error: {error ?? 'Schedule not found'}</p>
      </div>
    )
  }

  return (
    <>
      {/* Main Content */}
      <div className="flex-1 flex flex-col overflow-hidden p-6">
        {/* Header */}
        <div className="mb-6">
          <div className="flex items-start justify-between mb-2">
            <div className="flex-1">
              <h1 className="text-3xl font-bold flex items-center gap-3">
                {schedule.name}
                <Badge variant={schedule.enabled ? 'default' : 'secondary'}>
                  {schedule.enabled ? 'Enabled' : 'Disabled'}
                </Badge>
                <Badge variant="outline">
                  {schedule.execution === 'function' ? 'Function' : 'Agent'}
                </Badge>
              </h1>
              <p className="text-sm text-muted-foreground font-mono mt-1">
                {schedule.type === 'recurring'
                  ? schedule.cron
                  : `Runs once at ${new Date(schedule.runAt).toLocaleString()}`}
              </p>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={handleTrigger} disabled={triggering}>
                <Play className="h-4 w-4 mr-2" />
                {triggering ? 'Running...' : 'Run Now'}
              </Button>
              <Button variant="outline" size="sm" onClick={() => setShowEditDialog(true)}>
                <Edit className="h-4 w-4 mr-2" />
                Edit
              </Button>
              <Button variant="outline" size="sm" onClick={() => setShowDeleteDialog(true)}>
                <Trash2 className="h-4 w-4 mr-2" />
                Delete
              </Button>
            </div>
          </div>

          {/* Quick Stats */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
            <div className="flex items-center gap-2 text-sm">
              <Clock className="text-muted-foreground h-4 w-4" />
              <div>
                <p className="text-muted-foreground text-xs">Next run</p>
                <p className="font-medium">{formatDateTime(schedule.nextRunAt)}</p>
              </div>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <Calendar className="text-muted-foreground h-4 w-4" />
              <div>
                <p className="text-muted-foreground text-xs">Last run</p>
                <p className="font-medium">{formatDateTime(schedule.lastRunAt)}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Schedule Card with all details */}
        <div className="flex-1 overflow-auto">
          <ScheduleCard schedule={schedule} runs={runs} />
        </div>
      </div>

      {/* Edit Dialog */}
      <Dialog open={showEditDialog} onOpenChange={setShowEditDialog}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit Schedule</DialogTitle>
          </DialogHeader>
          <ScheduleForm
            schedule={schedule}
            onSubmit={handleEdit}
            onCancel={() => setShowEditDialog(false)}
          />
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <Dialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Schedule</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Are you sure you want to delete the schedule "
              <span className="font-semibold">{schedule.name}</span>"? This action cannot be undone.
            </p>
            <div className="flex gap-2 justify-end">
              <Button
                variant="outline"
                onClick={() => setShowDeleteDialog(false)}
                disabled={deleting}
              >
                Cancel
              </Button>
              <Button variant="destructive" onClick={handleDelete} disabled={deleting}>
                {deleting ? 'Deleting...' : 'Delete'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
