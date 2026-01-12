/**
 * Workers Route - Worker management dashboard
 * Shows all workers with real-time status updates
 * Allows editing worker names
 */

import type { Worker } from '@remy/core'
import { createFileRoute } from '@tanstack/react-router'
import { useCallback, useEffect, useState } from 'react'
import { WorkerList } from '../../components/workers/WorkerList'

export const Route = createFileRoute('/workers/')({
  component: WorkersRoute,
})

function WorkersRoute() {
  const [workers, setWorkers] = useState<Worker[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadWorkers = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)

      // Fetch workers from hub API
      const response = await fetch('/api/workers')

      if (!response.ok) {
        throw new Error(`Failed to fetch workers: ${response.statusText}`)
      }

      const json = await response.json()

      // Handle various response formats
      const rawData = Array.isArray(json) ? json : (json.workers ?? json.data)
      const data = (Array.isArray(rawData) ? rawData : []) as Array<{
        id: string
        name: string | null
        secretHash: string
        platform: Worker['platform']
        capabilities: string[]
        tools: unknown | null
        status: Worker['status']
        lastHeartbeat: string | null
        createdAt: string
      }>

      // Convert date strings to Date objects
      const parsedWorkers = data.map((worker) => ({
        ...worker,
        lastHeartbeat: worker.lastHeartbeat ? new Date(worker.lastHeartbeat) : null,
        createdAt: new Date(worker.createdAt),
      })) as Worker[]

      setWorkers(parsedWorkers)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch workers')
      console.error('Error fetching workers:', err)
    } finally {
      setLoading(false)
    }
  }, [])

  const updateWorker = async (id: string, name: string) => {
    const prevWorkers = workers
    try {
      // Optimistic update
      setWorkers((current) =>
        current.map((worker) => (worker.id === id ? { ...worker, name } : worker))
      )

      // Perform actual update
      const response = await fetch(`/api/workers/${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name }),
      })

      if (!response.ok) {
        throw new Error(`Failed to update worker: ${response.statusText}`)
      }

      const json = await response.json()
      const worker = (json.worker ?? json.data ?? json) as {
        id: string
        name: string | null
        secretHash: string
        platform: Worker['platform']
        capabilities: string[]
        tools: unknown | null
        status: Worker['status']
        lastHeartbeat: string | null
        createdAt: string
      }

      // Update with server response
      const parsedWorker = {
        ...worker,
        lastHeartbeat: worker.lastHeartbeat ? new Date(worker.lastHeartbeat) : null,
        createdAt: new Date(worker.createdAt),
      } as Worker

      setWorkers((current) => current.map((w) => (w.id === id ? parsedWorker : w)))
    } catch (err) {
      // Revert optimistic update on error
      setWorkers(prevWorkers)
      setError(err instanceof Error ? err.message : 'Failed to update worker')
      console.error('Error updating worker:', err)
    }
  }

  // Load workers on mount
  useEffect(() => {
    loadWorkers()
  }, [loadWorkers])

  return (
    /* Main Content */
    <div className="flex flex-col h-full overflow-hidden">
      {/* Page Header */}
      <div className="flex items-center justify-between w-full px-6 py-4 border-b border-border/40">
        <div>
          <h1 className="text-xl font-semibold">Workers</h1>
          <p className="text-sm text-muted-foreground">
            Manage connected workers and their capabilities
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground">
            {workers.length} worker{workers.length !== 1 ? 's' : ''}
          </span>
          <button
            type="button"
            onClick={loadWorkers}
            disabled={loading}
            className="px-3 py-1.5 text-sm bg-primary/10 text-primary rounded-md hover:bg-primary/20 transition-colors disabled:opacity-50"
          >
            Refresh
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-auto p-6">
        <WorkerList
          workers={workers}
          loading={loading}
          error={error}
          onUpdateWorker={updateWorker}
          onRefetch={loadWorkers}
        />
      </div>
    </div>
  )
}
