import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

/**
 * PGlite database client for Remy Hub
 *
 * Manages the embedded PostgreSQL database that stores:
 * - Threads and messages
 * - Tool calls and approvals
 * - Worker and client registrations
 * - Scheduled task definitions
 */
export class Database {
  private db: PGlite | null = null
  private initialized = false

  constructor(private dataDir?: string) {}

  /**
   * Initialize the database and run migrations
   */
  async init(): Promise<void> {
    if (this.initialized) {
      return
    }

    // Initialize PGlite with optional data directory
    this.db = new PGlite(this.dataDir)

    // Load and execute schema
    const schemaPath = join(dirname(fileURLToPath(import.meta.url)), 'schema.sql')
    const schema = readFileSync(schemaPath, 'utf-8')

    await this.db.exec(schema)
    this.initialized = true
  }

  /**
   * Get the underlying PGlite instance
   * Throws if not initialized
   */
  get client(): PGlite {
    if (!this.db) {
      throw new Error('Database not initialized. Call init() first.')
    }
    return this.db
  }

  /**
   * Execute a query with parameters
   */
  async query<T = any>(sql: string, params?: any[]): Promise<{ rows: T[]; fields: any[] }> {
    return this.client.query<T>(sql, params)
  }

  /**
   * Execute a SQL statement without returning results
   */
  async exec(sql: string): Promise<void> {
    await this.client.exec(sql)
  }

  /**
   * Close the database connection
   */
  async close(): Promise<void> {
    if (this.db) {
      await this.db.close()
      this.db = null
      this.initialized = false
    }
  }
}

/**
 * Create and initialize a new database instance
 */
export async function createDatabase(dataDir?: string): Promise<Database> {
  const db = new Database(dataDir)
  await db.init()
  return db
}

/**
 * Singleton instance for simple usage
 */
let defaultInstance: Database | null = null

/**
 * Get or create the default database instance
 */
export async function getDatabase(dataDir?: string): Promise<Database> {
  if (!defaultInstance) {
    defaultInstance = await createDatabase(dataDir)
  }
  return defaultInstance
}
