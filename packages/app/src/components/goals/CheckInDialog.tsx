/**
 * CheckInDialog - Dialog for logging a goal check-in
 */

import { format } from "date-fns";
import { useId, useState } from "react";
import type { Goal } from "../../types/goal";
import { Button } from "../ui/button";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Textarea } from "../ui/textarea";

interface CheckInDialogProps {
	goal: Goal;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onLogCheckIn: (input: {
		goalId: string;
		date: string;
		value: number;
		notes?: string;
	}) => void;
}

export function CheckInDialog({
	goal,
	open,
	onOpenChange,
	onLogCheckIn,
}: CheckInDialogProps) {
	const valueId = useId();
	const dateId = useId();
	const notesId = useId();

	const [value, setValue] = useState("");
	const [date, setDate] = useState(format(new Date(), "yyyy-MM-dd"));
	const [notes, setNotes] = useState("");

	const handleSubmit = (e: React.FormEvent) => {
		e.preventDefault();
		const numValue = Number(value);
		if (Number.isNaN(numValue)) return;

		onLogCheckIn({
			goalId: goal.id,
			date,
			value: numValue,
			notes: notes.trim() || undefined,
		});

		setValue("");
		setDate(format(new Date(), "yyyy-MM-dd"));
		setNotes("");
		onOpenChange(false);
	};

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-w-sm">
				<DialogHeader>
					<DialogTitle>Log Check-in</DialogTitle>
				</DialogHeader>

				<form onSubmit={handleSubmit} className="space-y-4">
					<div className="space-y-2">
						<Label htmlFor={valueId}>
							{goal.outcomeMetric || "Value"}{" "}
							{goal.outcomeUnit && (
								<span className="text-muted-foreground font-normal">
									({goal.outcomeUnit})
								</span>
							)}
						</Label>
						<Input
							id={valueId}
							type="number"
							value={value}
							onChange={(e) => setValue(e.target.value)}
							placeholder="Enter value"
							step="any"
							required
							autoFocus
						/>
					</div>

					<div className="space-y-2">
						<Label htmlFor={dateId}>Date</Label>
						<Input
							id={dateId}
							type="date"
							value={date}
							onChange={(e) => setDate(e.target.value)}
						/>
					</div>

					<div className="space-y-2">
						<Label htmlFor={notesId}>Notes</Label>
						<Textarea
							id={notesId}
							value={notes}
							onChange={(e) => setNotes(e.target.value)}
							placeholder="Optional notes"
							rows={2}
						/>
					</div>

					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							onClick={() => onOpenChange(false)}
						>
							Cancel
						</Button>
						<Button type="submit" disabled={!value}>
							Log Check-in
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
