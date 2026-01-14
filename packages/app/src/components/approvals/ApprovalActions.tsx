/**
 * ApprovalActions - Approve/Deny action buttons for a tool approval
 */

import { CheckCircle2, XCircle } from "lucide-react";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

interface ApprovalActionsProps {
	approvalId: string;
	toolName: string;
	onApprove: (approvalId: string) => Promise<void>;
	onDeny: (approvalId: string) => Promise<void>;
	disabled?: boolean;
}

export function ApprovalActions({
	approvalId,
	toolName,
	onApprove,
	onDeny,
	disabled = false,
}: ApprovalActionsProps) {
	const handleApprove = async () => {
		await onApprove(approvalId);
	};

	const handleDeny = async () => {
		await onDeny(approvalId);
	};

	return (
		<div className="flex items-center gap-2">
			{/* Approve Button with Confirmation */}
			<AlertDialog>
				<AlertDialogTrigger asChild>
					<Button
						size="sm"
						variant="default"
						className="bg-green-600 hover:bg-green-700"
						disabled={disabled}
					>
						<CheckCircle2 className="mr-1.5 h-4 w-4" />
						Approve
					</Button>
				</AlertDialogTrigger>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>Approve Tool Execution</AlertDialogTitle>
						<AlertDialogDescription>
							Are you sure you want to approve the <code>{toolName}</code> tool
							execution? This action may modify your system.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>Cancel</AlertDialogCancel>
						<AlertDialogAction onClick={handleApprove}>
							Approve
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>

			{/* Deny Button with Confirmation */}
			<AlertDialog>
				<AlertDialogTrigger asChild>
					<Button
						size="sm"
						variant="destructive"
						className="bg-red-600 hover:bg-red-700"
						disabled={disabled}
					>
						<XCircle className="mr-1.5 h-4 w-4" />
						Deny
					</Button>
				</AlertDialogTrigger>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>Deny Tool Execution</AlertDialogTitle>
						<AlertDialogDescription>
							Are you sure you want to deny the <code>{toolName}</code> tool
							execution? The agent will be notified that the request was denied.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>Cancel</AlertDialogCancel>
						<AlertDialogAction onClick={handleDeny}>Deny</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</div>
	);
}
