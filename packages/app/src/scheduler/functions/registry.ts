/**
 * Function Registry for Scheduled Functions
 *
 * Provides a registry for deterministic functions that can be executed
 * on a schedule, as an alternative to agent-based execution.
 */

export interface ScheduledFunction<TConfig = unknown, TResult = unknown> {
	name: string;
	description: string;
	configSchema?: object; // JSON schema for validation
	handler: (config?: TConfig) => Promise<TResult>;
}

export class FunctionRegistry {
	private functions = new Map<string, ScheduledFunction>();

	register<TConfig, TResult>(fn: ScheduledFunction<TConfig, TResult>): void {
		if (this.functions.has(fn.name)) {
			console.warn(
				`[function-registry] Overwriting existing function: ${fn.name}`,
			);
		}
		this.functions.set(fn.name, fn as ScheduledFunction);
		console.log(`[function-registry] Registered function: ${fn.name}`);
	}

	get(name: string): ScheduledFunction | undefined {
		return this.functions.get(name);
	}

	list(): ScheduledFunction[] {
		return Array.from(this.functions.values());
	}

	has(name: string): boolean {
		return this.functions.has(name);
	}

	unregister(name: string): boolean {
		const deleted = this.functions.delete(name);
		if (deleted) {
			console.log(`[function-registry] Unregistered function: ${name}`);
		}
		return deleted;
	}

	clear(): void {
		this.functions.clear();
		console.log("[function-registry] Cleared all functions");
	}
}

// Singleton instance for use throughout the app
export const functionRegistry = new FunctionRegistry();
