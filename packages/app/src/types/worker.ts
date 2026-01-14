/**
 * Worker types for the app
 *
 * Represents tool executors that connect to the hub.
 * Workers provide tools and capabilities for the AI agent.
 */

export type WorkerStatus = "online" | "offline";

export interface WorkerPlatform {
	os?: string;
	arch?: string;
	hostname?: string;
	[key: string]: unknown;
}

export interface ToolDefinition {
	name: string;
	description?: string;
	inputSchema?: {
		type?: string;
		properties?: Record<string, unknown>;
		required?: string[];
		[key: string]: unknown;
	};
	[key: string]: unknown;
}

export interface Worker {
	id: string;
	name: string | null;
	platform: WorkerPlatform | null;
	capabilities: string[];
	tools: ToolDefinition[] | null;
	status: WorkerStatus;
	lastHeartbeat: Date | null;
	createdAt: Date;
}

export interface UpdateWorkerInput {
	name?: string;
}
