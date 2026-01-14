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
	secretHash: string;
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

/**
 * Event sent when worker first connects to register its capabilities
 */
export interface WorkerRegisterEvent {
	type: "register";
	workerId: string;
	name?: string;
	tools: ToolDefinition[];
	capabilities: string[];
	secretHash?: string;
	platform?: {
		os?: string;
		arch?: string;
		version?: string;
		hostname?: string;
	};
}
