/**
 * ScheduleDeleteConfirm - Confirmation dialog for deleting schedules
 *
 * Shows a warning dialog before deleting a schedule to prevent accidental deletions.
 */

import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";

interface ScheduleDeleteConfirmProps {
	open: boolean;
	scheduleName: string;
	onOpenChange: (open: boolean) => void;
	onConfirm: () => void;
	loading?: boolean;
}

export function ScheduleDeleteConfirm({
	open,
	scheduleName,
	onOpenChange,
	onConfirm,
	loading = false,
}: ScheduleDeleteConfirmProps) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>Delete Schedule</DialogTitle>
					<DialogDescription>
						Are you sure you want to delete the schedule "
						<span className="font-semibold">{scheduleName}</span>"? This action
						cannot be undone.
					</DialogDescription>
				</DialogHeader>
				<DialogFooter>
					<Button
						variant="outline"
						onClick={() => onOpenChange(false)}
						disabled={loading}
					>
						Cancel
					</Button>
					<Button variant="destructive" onClick={onConfirm} disabled={loading}>
						{loading ? "Deleting..." : "Delete"}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
