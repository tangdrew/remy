/**
 * HabitFilters - Filter controls for habit list
 *
 * Provides compact filter UI for:
 * - Frequency type (daily/weekly/monthly)
 * - Enabled status (enabled/disabled/all)
 * - Tracking type (boolean/quantity)
 */

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

export interface HabitFilterState {
	frequencyType: "all" | "daily" | "weekly" | "monthly";
	enabledStatus: "all" | "enabled" | "disabled";
	trackingType: "all" | "boolean" | "numeric";
}

interface HabitFiltersProps {
	filters: HabitFilterState;
	onFiltersChange: (filters: HabitFilterState) => void;
}

export function HabitFilters({ filters, onFiltersChange }: HabitFiltersProps) {
	return (
		<div className="flex overflow-x-auto pb-2 gap-4 items-center -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex-wrap sm:overflow-visible sm:pb-0 scrollbar-hide">
			{/* Frequency Filter */}
			<div className="flex items-center gap-2 flex-shrink-0">
				<span className="text-sm text-muted-foreground whitespace-nowrap">
					Frequency:
				</span>
				<ToggleGroup
					type="single"
					value={filters.frequencyType}
					onValueChange={(value) => {
						if (value) {
							onFiltersChange({
								...filters,
								frequencyType: value as HabitFilterState["frequencyType"],
							});
						}
					}}
					variant="outline"
					size="sm"
				>
					<ToggleGroupItem value="all">All</ToggleGroupItem>
					<ToggleGroupItem value="daily">Daily</ToggleGroupItem>
					<ToggleGroupItem value="weekly">Weekly</ToggleGroupItem>
					<ToggleGroupItem value="monthly">Monthly</ToggleGroupItem>
				</ToggleGroup>
			</div>

			{/* Enabled Status Filter */}
			<div className="flex items-center gap-2 flex-shrink-0">
				<span className="text-sm text-muted-foreground whitespace-nowrap">
					Status:
				</span>
				<ToggleGroup
					type="single"
					value={filters.enabledStatus}
					onValueChange={(value) => {
						if (value) {
							onFiltersChange({
								...filters,
								enabledStatus: value as HabitFilterState["enabledStatus"],
							});
						}
					}}
					variant="outline"
					size="sm"
				>
					<ToggleGroupItem value="all">All</ToggleGroupItem>
					<ToggleGroupItem value="enabled">Enabled</ToggleGroupItem>
					<ToggleGroupItem value="disabled">Disabled</ToggleGroupItem>
				</ToggleGroup>
			</div>

			{/* Tracking Type Filter */}
			<div className="flex items-center gap-2 flex-shrink-0">
				<span className="text-sm text-muted-foreground whitespace-nowrap">
					Type:
				</span>
				<ToggleGroup
					type="single"
					value={filters.trackingType}
					onValueChange={(value) => {
						if (value) {
							onFiltersChange({
								...filters,
								trackingType: value as HabitFilterState["trackingType"],
							});
						}
					}}
					variant="outline"
					size="sm"
				>
					<ToggleGroupItem value="all">All</ToggleGroupItem>
					<ToggleGroupItem value="boolean">Checkbox</ToggleGroupItem>
					<ToggleGroupItem value="numeric">Quantity</ToggleGroupItem>
				</ToggleGroup>
			</div>
		</div>
	);
}
