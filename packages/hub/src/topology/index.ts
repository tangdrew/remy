/**
 * Topology module - aggregates connection and message stats
 *
 * Provides topology data for Hub including:
 * - Hub stats (uptime, version)
 * - Worker connections (count, list)
 * - Client connections (count, list)
 * - Message counts per connection
 * - Latency metrics
 */

import type { StreamManager } from '../streams'

export interface TopologyData {
  hub: {
    uptime: number
    startedAt: Date
    version: string
  }
  connections: {
    workers: {
      count: number
      list: Array<{
        id: string
        connectedAt: Date
        messageCount: number
        lastMessageAt: Date | null
      }>
    }
    clients: {
      count: number
      list: Array<{
        id: string
        connectedAt: Date
        messageCount: number
        lastMessageAt: Date | null
      }>
    }
  }
  metrics: {
    totalMessages: number
    averageLatency: number | null
    maxLatency: number | null
    minLatency: number | null
  }
}

/**
 * Get topology data from StreamManager
 */
export function getTopology(
  streamManager: StreamManager,
  startedAt: Date,
  version = '1.0.0'
): TopologyData {
  const now = new Date()
  const uptime = now.getTime() - startedAt.getTime()

  // Get connected entities
  const entities = streamManager.getConnectedEntities()

  // Separate workers and clients
  const workers = entities.filter((e) => e.type === 'worker')
  const clients = entities.filter((e) => e.type === 'client')

  // Get message stats from StreamManager
  const stats = streamManager.getMessageStats()

  return {
    hub: {
      uptime,
      startedAt,
      version,
    },
    connections: {
      workers: {
        count: workers.length,
        list: workers.map((w) => ({
          id: w.id,
          connectedAt: w.connectedAt,
          messageCount: stats.messageCountByEntity.get(`worker:${w.id}`) || 0,
          lastMessageAt: stats.lastMessageByEntity.get(`worker:${w.id}`) || null,
        })),
      },
      clients: {
        count: clients.length,
        list: clients.map((c) => ({
          id: c.id,
          connectedAt: c.connectedAt,
          messageCount: stats.messageCountByEntity.get(`client:${c.id}`) || 0,
          lastMessageAt: stats.lastMessageByEntity.get(`client:${c.id}`) || null,
        })),
      },
    },
    metrics: {
      totalMessages: stats.totalMessages,
      averageLatency: stats.averageLatency,
      maxLatency: stats.maxLatency,
      minLatency: stats.minLatency,
    },
  }
}
