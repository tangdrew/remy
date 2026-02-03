/**
 * Approval data hook - Zero Sync integration
 * Uses Zero queries for real-time approval sync
 */

import { useCallback, useMemo } from "react";
import { queries, useQuery } from "../store/zero";
import type { Approval, ApprovalStatus } from "../types/approval";

interface UseApprovalsReturn {
	approvals: Approval[];
	pendingApprovals: Approval[];
	getApprovalsByThread: (threadId: string) => Approval[];
}

/**
 * Convert Zero row to App Approval type (snake_case → camelCase)
 */
function convertToAppApproval(row: any): Approval {
	return {
		id: row.id,
		threadId: row.thread_id,
		partId: row.part_id,
		tool: row.tool,
		arguments: row.arguments,
		summary: row.summary ?? undefined,
		status: (row.status as ApprovalStatus) ?? "pending",
		decidedBy: row.decided_by ?? undefined,
		decidedAt: row.decided_at ? new Date(row.decided_at) : undefined,
		expiresAt: row.expires_at ? new Date(row.expires_at) : undefined,
		requestedPaths: row.requested_paths ?? undefined,
		rememberScope: row.remember_scope ?? undefined,
		createdAt: row.created_at ? new Date(row.created_at) : new Date(),
	};
}

export function useApprovals(): UseApprovalsReturn {
	const [allRows] = useQuery(queries.approvals.all());
	const [pendingRows] = useQuery(queries.approvals.pending());

	// Convert Zero rows to App Approval objects
	const approvals = useMemo(() => {
		return allRows.map(convertToAppApproval);
	}, [allRows]);

	const pendingApprovals = useMemo(() => {
		return pendingRows.map(convertToAppApproval);
	}, [pendingRows]);

	const getApprovalsByThread = useCallback(
		(threadId: string): Approval[] => {
			return approvals.filter((approval) => approval.threadId === threadId);
		},
		[approvals],
	);

	return {
		approvals,
		pendingApprovals,
		getApprovalsByThread,
	};
}
