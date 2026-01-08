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
 * Get topology data
 */
export function getTopology(startedAt: Date, version = '1.0.0'): TopologyData {
  const now = new Date()
  const uptime = now.getTime() - startedAt.getTime()

  // StreamManager has been removed - return empty topology data
  return {
    hub: {
      uptime,
      startedAt,
      version,
    },
    connections: {
      workers: {
        count: 0,
        list: [],
      },
      clients: {
        count: 0,
        list: [],
      },
    },
    metrics: {
      totalMessages: 0,
      averageLatency: null,
      maxLatency: null,
      minLatency: null,
    },
  }
}
