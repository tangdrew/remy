/**
 * Function Registry for Scheduled Functions (STUB)
 *
 * NOTE: This is a minimal stub implementation to unblock executor development.
 * TODO: Replace with full implementation including:
 * - register() method with duplicate detection
 * - JSON schema validation for config
 * - Built-in functions (obsidian.syncTasks, tasks.cleanup)
 * - Comprehensive error handling
 */

export interface ScheduledFunction<TConfig = unknown, TResult = unknown> {
  /**
   * Unique function identifier (e.g., 'obsidian.syncTasks')
   */
  name: string

  /**
   * Human-readable description
   */
  description: string

  /**
   * Optional JSON schema for config validation
   */
  configSchema?: object

  /**
   * Function implementation
   */
  handler: (config?: TConfig) => Promise<TResult>
}

/**
 * Registry for scheduled functions (STUB)
 */
export class FunctionRegistry {
  private functions = new Map<string, ScheduledFunction>()

  /**
   * Register a function
   */
  register<TConfig, TResult>(fn: ScheduledFunction<TConfig, TResult>): void {
    if (this.functions.has(fn.name)) {
      throw new Error(`Function already registered: ${fn.name}`)
    }
    this.functions.set(fn.name, fn as ScheduledFunction)
  }

  /**
   * Get a function by name
   */
  get(name: string): ScheduledFunction | undefined {
    return this.functions.get(name)
  }

  /**
   * List all functions
   */
  list(): ScheduledFunction[] {
    return Array.from(this.functions.values())
  }

  /**
   * Check if function exists
   */
  has(name: string): boolean {
    return this.functions.has(name)
  }
}

/**
 * Global registry instance
 */
export const functionRegistry = new FunctionRegistry()
