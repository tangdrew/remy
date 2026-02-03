/**
 * Approval types for tool call approvals
 */

import type { RememberScope } from "./tool";

export type ApprovalStatus = "pending" | "approved" | "denied" | "expired";

export interface Approval {
	id: string;
	threadId: string;
	partId: string;
	tool: string;
	arguments: unknown;
	summary?: string;
	status: ApprovalStatus;
	decidedBy?: string;
	decidedAt?: Date;
	expiresAt?: Date;
	requestedPaths?: string[];
	rememberScope?: RememberScope;
	createdAt: Date;
}
