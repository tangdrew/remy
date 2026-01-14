/**
 * TaskFilters - Filter panel for tasks with popover UI
 */

import { Filter } from "lucide-react";
import { useId } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import type { TaskPriority, TaskQuadrant } from "@/types/task";

export interface TaskFilterState {
	priorities: TaskPriority[];
	quadrants: TaskQuadrant[];
	showCompleted: boolean;
	showActive: boolean;
}

interface TaskFiltersProps {
	filters: TaskFilterState;
	onFiltersChange: (filters: TaskFilterState) => void;
}

const PRIORITIES: { value: TaskPriority; label: string }[] = [
	{ value: "high", label: "High" },
	{ value: "medium", label: "Medium" },
	{ value: "low", label: "Low" },
];

const QUADRANTS: { value: TaskQuadrant; label: string }[] = [
	{ value: "do-first", label: "Do First" },
	{ value: "schedule", label: "Schedule" },
	{ value: "delegate", label: "Delegate" },
	{ value: "delete", label: "Delete" },
	{ value: "inbox", label: "Inbox" },
];

export function TaskFilters({ filters, onFiltersChange }: TaskFiltersProps) {
	const activeId = useId();
	const completedId = useId();

	const togglePriority = (priority: TaskPriority) => {
		const newPriorities = filters.priorities.includes(priority)
			? filters.priorities.filter((p) => p !== priority)
			: [...filters.priorities, priority];
		onFiltersChange({ ...filters, priorities: newPriorities });
	};

	const toggleQuadrant = (quadrant: TaskQuadrant) => {
		const newQuadrants = filters.quadrants.includes(quadrant)
			? filters.quadrants.filter((q) => q !== quadrant)
			: [...filters.quadrants, quadrant];
		onFiltersChange({ ...filters, quadrants: newQuadrants });
	};

	const toggleCompleted = () => {
		onFiltersChange({ ...filters, showCompleted: !filters.showCompleted });
	};

	const toggleActive = () => {
		onFiltersChange({ ...filters, showActive: !filters.showActive });
	};

	const clearFilters = () => {
		onFiltersChange({
			priorities: [],
			quadrants: [],
			showCompleted: true,
			showActive: true,
		});
	};

	// Count active filters (non-default selections)
	const activeFilterCount =
		filters.priorities.length +
		filters.quadrants.length +
		(!filters.showCompleted ? 1 : 0) +
		(!filters.showActive ? 1 : 0);

	return (
		<Popover>
			<PopoverTrigger asChild>
				<Button variant="outline" size="sm" className="h-8 relative">
					<Filter className="mr-1.5 h-3.5 w-3.5" />
					Filters
					{activeFilterCount > 0 && (
						<Badge
							variant="secondary"
							className="ml-1.5 px-1 min-w-[1.25rem] h-5"
						>
							{activeFilterCount}
						</Badge>
					)}
				</Button>
			</PopoverTrigger>
			<PopoverContent className="w-80" align="end">
				<div className="space-y-4">
					{/* Header */}
					<div className="flex items-center justify-between">
						<h4 className="font-medium text-sm">Filters</h4>
						{activeFilterCount > 0 && (
							<Button
								variant="ghost"
								size="sm"
								onClick={clearFilters}
								className="h-7 text-xs"
							>
								Clear all
							</Button>
						)}
					</div>

					{/* Status Filters */}
					<div className="space-y-2">
						<div className="text-sm font-medium">Status</div>
						<div className="space-y-2">
							<div className="flex items-center space-x-2">
								<Checkbox
									id={activeId}
									checked={filters.showActive}
									onCheckedChange={toggleActive}
								/>
								<label htmlFor={activeId} className="text-sm cursor-pointer">
									Active
								</label>
							</div>
							<div className="flex items-center space-x-2">
								<Checkbox
									id={completedId}
									checked={filters.showCompleted}
									onCheckedChange={toggleCompleted}
								/>
								<label htmlFor={completedId} className="text-sm cursor-pointer">
									Completed
								</label>
							</div>
						</div>
					</div>

					{/* Priority Filters */}
					<div className="space-y-2">
						<div className="text-sm font-medium">Priority</div>
						<div className="space-y-2">
							{PRIORITIES.map((priority) => {
								const id = `filter-priority-${priority.value}`;
								return (
									<div
										key={priority.value}
										className="flex items-center space-x-2"
									>
										<Checkbox
											id={id}
											checked={filters.priorities.includes(priority.value)}
											onCheckedChange={() => togglePriority(priority.value)}
										/>
										<label htmlFor={id} className="text-sm cursor-pointer">
											{priority.label}
										</label>
									</div>
								);
							})}
						</div>
					</div>

					{/* Quadrant Filters */}
					<div className="space-y-2">
						<div className="text-sm font-medium">Quadrant</div>
						<div className="space-y-2">
							{QUADRANTS.map((quadrant) => {
								const id = `filter-quadrant-${quadrant.value}`;
								return (
									<div
										key={quadrant.value}
										className="flex items-center space-x-2"
									>
										<Checkbox
											id={id}
											checked={filters.quadrants.includes(quadrant.value)}
											onCheckedChange={() => toggleQuadrant(quadrant.value)}
										/>
										<label htmlFor={id} className="text-sm cursor-pointer">
											{quadrant.label}
										</label>
									</div>
								);
							})}
						</div>
					</div>
				</div>
			</PopoverContent>
		</Popover>
	);
}
