/**
 * ApprovalList - List of approval cards with filtering
 */

import type { Approval, ApprovalStatus } from "@/types/approval";
import { ApprovalCard } from "./ApprovalCard";

interface ApprovalListProps {
	approvals: Approval[];
	onApprove: (approvalId: string) => Promise<void>;
	onDeny: (approvalId: string) => Promise<void>;
	onViewThread?: (threadId: string) => void;
	filterStatus?: ApprovalStatus;
	emptyMessage?: string;
}

export function ApprovalList({
	approvals,
	onApprove,
	onDeny,
	onViewThread,
	filterStatus,
	emptyMessage = "No approvals found",
}: ApprovalListProps) {
	// Filter approvals by status if specified
	const filteredApprovals = filterStatus
		? approvals.filter((approval) => approval.status === filterStatus)
		: approvals;

	if (filteredApprovals.length === 0) {
		return (
			<div className="flex items-center justify-center py-12 text-muted-foreground">
				<p>{emptyMessage}</p>
			</div>
		);
	}

	return (
		<div className="space-y-4">
			{filteredApprovals.map((approval) => (
				<ApprovalCard
					key={approval.id}
					approval={approval}
					onApprove={onApprove}
					onDeny={onDeny}
					onViewThread={onViewThread}
				/>
			))}
		</div>
	);
}
