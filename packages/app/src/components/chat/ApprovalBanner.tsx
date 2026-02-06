/**
 * ApprovalBanner - In-chat approval UI for tool calls that need user permission
 *
 * Displayed when a thread is in waiting state with waiting_type="approval".
 * Shows pending approvals for the thread with approve/deny actions and
 * a "remember" scope selector.
 */

import { CheckCircle2, Loader2, Shield, XCircle } from "lucide-react";
import { memo, useCallback, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { useApprovals } from "@/hooks/use-approvals";
import { resolveApproval } from "@/lib/hub-client";
import type { Approval } from "@/types/approval";
import type { RememberScope } from "@/types/tool";

interface ApprovalBannerProps {
	threadId: string;
}

export const ApprovalBanner = memo(function ApprovalBanner({
	threadId,
}: ApprovalBannerProps) {
	const { pendingApprovals } = useApprovals();
	const [rememberScope, setRememberScope] = useState<RememberScope>("once");
	const [processingId, setProcessingId] = useState<string | null>(null);

	// Filter to only this thread's pending approvals
	const threadApprovals = useMemo(
		() => pendingApprovals.filter((a) => a.threadId === threadId),
		[pendingApprovals, threadId],
	);

	const handleApprove = useCallback(
		async (approval: Approval) => {
			setProcessingId(approval.id);
			try {
				await resolveApproval(approval.id, "approved", rememberScope);
			} catch (error) {
				console.error("Failed to approve:", error);
			} finally {
				setProcessingId(null);
			}
		},
		[rememberScope],
	);

	const handleDeny = useCallback(
		async (approval: Approval) => {
			setProcessingId(approval.id);
			try {
				await resolveApproval(approval.id, "denied", rememberScope);
			} catch (error) {
				console.error("Failed to deny:", error);
			} finally {
				setProcessingId(null);
			}
		},
		[rememberScope],
	);

	if (threadApprovals.length === 0) {
		return null;
	}

	return (
		<div className="my-3 rounded-xl border-2 border-amber-200 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/20 overflow-hidden">
			{/* Header */}
			<div className="px-4 py-3 bg-amber-100/50 dark:bg-amber-900/30 border-b border-amber-200 dark:border-amber-800">
				<div className="flex items-center gap-2">
					<div className="flex-shrink-0 w-8 h-8 rounded-full bg-amber-200 dark:bg-amber-800 flex items-center justify-center">
						<Shield className="h-4 w-4 text-amber-700 dark:text-amber-300" />
					</div>
					<div>
						<p className="text-sm font-medium text-amber-900 dark:text-amber-100">
							Tool approval required
						</p>
						<p className="text-xs text-amber-700 dark:text-amber-300">
							{threadApprovals.length === 1
								? "A tool needs your permission to run"
								: `${threadApprovals.length} tools need your permission`}
						</p>
					</div>
				</div>
			</div>

			{/* Approval items */}
			<div className="px-4 py-4 space-y-4">
				{threadApprovals.map((approval) => {
					const isProcessing = processingId === approval.id;
					const argsDisplay =
						typeof approval.arguments === "object"
							? JSON.stringify(approval.arguments, null, 2)
							: String(approval.arguments);

					return (
						<div
							key={approval.id}
							className="rounded-lg border border-amber-200 dark:border-amber-800 bg-background p-3 space-y-3"
						>
							{/* Tool name and summary */}
							<div>
								<div className="flex items-center gap-2">
									<code className="text-sm font-semibold text-amber-800 dark:text-amber-200">
										{approval.tool}
									</code>
								</div>
								{approval.summary && (
									<p className="text-xs text-muted-foreground mt-1">
										{approval.summary}
									</p>
								)}
							</div>

							{/* Arguments preview */}
							<pre className="text-xs bg-muted p-2 rounded overflow-x-auto max-h-32">
								{argsDisplay}
							</pre>

							{/* Actions */}
							<div className="flex items-center justify-between gap-2">
								{/* Remember scope selector */}
								<Select
									value={rememberScope}
									onValueChange={(v) =>
										setRememberScope(v as RememberScope)
									}
								>
									<SelectTrigger className="w-36 h-8 text-xs">
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="once">Just this once</SelectItem>
										<SelectItem value="thread">
											For this thread
										</SelectItem>
										<SelectItem value="global">Always allow</SelectItem>
									</SelectContent>
								</Select>

								{/* Approve / Deny */}
								<div className="flex items-center gap-2">
									<Button
										size="sm"
										variant="destructive"
										className="h-8 text-xs"
										disabled={isProcessing}
										onClick={() => handleDeny(approval)}
									>
										{isProcessing ? (
											<Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
										) : (
											<XCircle className="h-3.5 w-3.5 mr-1" />
										)}
										Deny
									</Button>
									<Button
										size="sm"
										className="h-8 text-xs bg-green-600 hover:bg-green-700"
										disabled={isProcessing}
										onClick={() => handleApprove(approval)}
									>
										{isProcessing ? (
											<Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
										) : (
											<CheckCircle2 className="h-3.5 w-3.5 mr-1" />
										)}
										Approve
									</Button>
								</div>
							</div>
						</div>
					);
				})}
			</div>
		</div>
	);
});
