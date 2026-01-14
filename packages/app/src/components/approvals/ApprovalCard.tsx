/**
 * ApprovalCard - Individual approval card showing tool call details
 */

import { formatDistanceToNow } from "date-fns";
import { Clock, MessageSquare, Wrench } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
	Card,
	CardContent,
	CardDescription,
	CardFooter,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import type { Approval } from "@/types/approval";
import { ApprovalActions } from "./ApprovalActions";

interface ApprovalCardProps {
	approval: Approval;
	onApprove: (approvalId: string) => Promise<void>;
	onDeny: (approvalId: string) => Promise<void>;
	onViewThread?: (threadId: string) => void;
}

export function ApprovalCard({
	approval,
	onApprove,
	onDeny,
	onViewThread,
}: ApprovalCardProps) {
	// Format arguments for display
	const argsDisplay =
		typeof approval.arguments === "object"
			? JSON.stringify(approval.arguments, null, 2)
			: String(approval.arguments);

	// Status badge variant
	const statusVariant =
		approval.status === "approved"
			? "default"
			: approval.status === "denied"
				? "destructive"
				: approval.status === "expired"
					? "secondary"
					: "outline";

	// Check if approval is actionable (pending)
	const isActionable = approval.status === "pending";

	return (
		<Card className="w-full">
			<CardHeader>
				<div className="flex items-start justify-between">
					<div className="space-y-1">
						<CardTitle className="flex items-center gap-2 text-base">
							<Wrench className="h-4 w-4" />
							{approval.tool}
						</CardTitle>
						{approval.summary && (
							<CardDescription>{approval.summary}</CardDescription>
						)}
					</div>
					<Badge variant={statusVariant}>{approval.status}</Badge>
				</div>
			</CardHeader>

			<CardContent className="space-y-3">
				{/* Arguments */}
				<div>
					<h4 className="text-sm font-medium mb-1.5 text-muted-foreground">
						Arguments
					</h4>
					<pre className="text-xs bg-muted p-3 rounded-md overflow-x-auto">
						{argsDisplay}
					</pre>
				</div>

				{/* Metadata */}
				<div className="flex items-center gap-4 text-xs text-muted-foreground">
					<div className="flex items-center gap-1.5">
						<Clock className="h-3 w-3" />
						<span>
							{formatDistanceToNow(approval.createdAt, { addSuffix: true })}
						</span>
					</div>
					{onViewThread && (
						<button
							type="button"
							className="flex items-center gap-1.5 hover:text-foreground transition-colors"
							onClick={() => onViewThread(approval.threadId)}
						>
							<MessageSquare className="h-3 w-3" />
							<span>View thread</span>
						</button>
					)}
				</div>

				{/* Decision info (if decided) */}
				{approval.decidedBy && approval.decidedAt && (
					<div className="text-xs text-muted-foreground pt-2 border-t">
						<p>
							{approval.status === "approved" ? "Approved" : "Denied"} by{" "}
							{approval.decidedBy}{" "}
							{formatDistanceToNow(approval.decidedAt, { addSuffix: true })}
						</p>
					</div>
				)}
			</CardContent>

			{/* Actions - only show for pending approvals */}
			{isActionable && (
				<CardFooter className="border-t bg-muted/30 pt-4">
					<div className="w-full flex items-center justify-between">
						<p className="text-xs text-muted-foreground">
							This action requires your approval
						</p>
						<ApprovalActions
							approvalId={approval.id}
							toolName={approval.tool}
							onApprove={onApprove}
							onDeny={onDeny}
						/>
					</div>
				</CardFooter>
			)}
		</Card>
	);
}
