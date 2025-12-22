/**
 * Worker entity - represents a connected tool executor
 */

export type WorkerStatus = 'online' | 'offline'

export interface WorkerPlatform {
  os?: string
  arch?: string
  hostname?: string
  [key: string]: unknown
}

export interface Worker {
  id: string
  name: string | null
  secretHash: string
  platform: WorkerPlatform | null
  capabilities: string[]
  tools: unknown | null
  status: WorkerStatus
  lastHeartbeat: Date | null
  createdAt: Date
}

export interface CreateWorkerInput {
  id?: string
  name?: string
  secretHash: string
  platform?: WorkerPlatform
  capabilities?: string[]
  tools?: unknown
}

export interface UpdateWorkerInput {
  name?: string
  platform?: WorkerPlatform
  capabilities?: string[]
  tools?: unknown
  status?: WorkerStatus
  lastHeartbeat?: Date
}

export interface WorkerRegistration {
  workerId: string
  name?: string
  platform?: WorkerPlatform
  capabilities: string[]
  tools: unknown
}
