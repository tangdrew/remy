/**
 * Approvals route - Tool call approval management interface
 *
 * Following TanStack Start patterns:
 * - ssr: false since Zero doesn't support SSR
 * - loader preloads data using context.zero.run()
 * - Same query used in loader and component for instant navigation
 */

import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { AlertCircle, CheckCircle2, Clock } from "lucide-react";
import { ApprovalList } from "@/components/approvals/ApprovalList";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useApprovals } from "@/hooks/use-approvals";
import { resolveApproval } from "@/lib/hub-client";
import { queries } from "@/store/zero";
import type { ApprovalStatus } from "@/types/approval";

export const Route = createFileRoute("/approvals/")({
	component: ApprovalsPage,
	// Zero doesn't support SSR - disable it for this route
	ssr: false,
	validateSearch: (search: Record<string, unknown>) => {
		return {
			status: (search.status as ApprovalStatus | undefined) || "pending",
		};
	},
	// Preload approval data when this route is about to be visited
	loader: async ({ context }) => {
		// Guard against Zero not being initialized yet
		context.zero?.run(queries.approvals.all());
		context.zero?.run(queries.approvals.pending());
	},
});

function ApprovalsPage() {
	const navigate = useNavigate();
	const { approvals, pendingApprovals } = useApprovals();

	// Count approvals by status
	const pendingCount = pendingApprovals.length;
	const approvedCount = approvals.filter((a) => a.status === "approved").length;
	const deniedCount = approvals.filter((a) => a.status === "denied").length;

	const handleApprove = async (approvalId: string) => {
		try {
			await resolveApproval(approvalId, "approved");
		} catch (error) {
			console.error("Failed to approve:", error);
			// TODO: Show error toast
		}
	};

	const handleDeny = async (approvalId: string) => {
		try {
			await resolveApproval(approvalId, "denied");
		} catch (error) {
			console.error("Failed to deny:", error);
			// TODO: Show error toast
		}
	};

	const handleViewThread = (threadId: string) => {
		navigate({ to: "/chat/$threadId", params: { threadId } });
	};

	return (
		<div className="container mx-auto py-4 px-4 space-y-4 max-w-4xl">
			{/* Header */}
			<div className="flex items-center justify-between">
				<div className="flex items-center gap-2">
					<h1 className="text-lg font-medium tracking-tight">Approvals</h1>
					<span className="text-muted-foreground text-sm">/</span>
					<p className="text-sm text-muted-foreground">Tool Call Management</p>
				</div>
				{pendingCount > 0 && (
					<Badge variant="destructive" className="text-sm">
						{pendingCount} pending
					</Badge>
				)}
			</div>

			{/* Tabs for filtering by status */}
			<Tabs defaultValue="pending" className="w-full">
				<TabsList className="grid w-full grid-cols-3">
					<TabsTrigger value="pending" className="gap-2">
						<Clock className="h-4 w-4" />
						Pending
						{pendingCount > 0 && (
							<Badge variant="secondary" className="ml-1">
								{pendingCount}
							</Badge>
						)}
					</TabsTrigger>
					<TabsTrigger value="approved" className="gap-2">
						<CheckCircle2 className="h-4 w-4" />
						Approved
						{approvedCount > 0 && (
							<Badge variant="secondary" className="ml-1">
								{approvedCount}
							</Badge>
						)}
					</TabsTrigger>
					<TabsTrigger value="denied" className="gap-2">
						<AlertCircle className="h-4 w-4" />
						Denied
						{deniedCount > 0 && (
							<Badge variant="secondary" className="ml-1">
								{deniedCount}
							</Badge>
						)}
					</TabsTrigger>
				</TabsList>

				<TabsContent value="pending" className="mt-4">
					<ApprovalList
						approvals={approvals}
						filterStatus="pending"
						onApprove={handleApprove}
						onDeny={handleDeny}
						onViewThread={handleViewThread}
						emptyMessage="No pending approvals. All caught up!"
					/>
				</TabsContent>

				<TabsContent value="approved" className="mt-4">
					<ApprovalList
						approvals={approvals}
						filterStatus="approved"
						onApprove={handleApprove}
						onDeny={handleDeny}
						onViewThread={handleViewThread}
						emptyMessage="No approved tool calls yet"
					/>
				</TabsContent>

				<TabsContent value="denied" className="mt-4">
					<ApprovalList
						approvals={approvals}
						filterStatus="denied"
						onApprove={handleApprove}
						onDeny={handleDeny}
						onViewThread={handleViewThread}
						emptyMessage="No denied tool calls yet"
					/>
				</TabsContent>
			</Tabs>
		</div>
	);
}
