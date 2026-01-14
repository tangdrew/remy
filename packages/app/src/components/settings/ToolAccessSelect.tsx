/**
 * ToolAccessSelect - Segmented control for tool access level selection
 *
 * Provides three access levels:
 * - Disabled: Tool cannot be used
 * - Approval: Tool requires user approval before executing
 * - Auto: Tool executes automatically without approval
 */

import { cn } from "@/lib/utils";
import type { ToolAccessLevel } from "@/types/tool";

interface ToolAccessSelectProps {
	value: ToolAccessLevel;
	onChange: (level: ToolAccessLevel) => void;
	disabled?: boolean;
}

export function ToolAccessSelect({
	value,
	onChange,
	disabled,
}: ToolAccessSelectProps) {
	const options: { value: ToolAccessLevel; label: string }[] = [
		{ value: "disabled", label: "Disabled" },
		{ value: "approval", label: "Approval" },
		{ value: "auto", label: "Auto" },
	];

	return (
		<div className="inline-flex h-8 items-center justify-center rounded-lg bg-muted p-[3px]">
			{options.map((option) => (
				<button
					key={option.value}
					type="button"
					onClick={() => onChange(option.value)}
					disabled={disabled}
					className={cn(
						"inline-flex h-[calc(100%-1px)] items-center justify-center rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap transition-all",
						"focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
						"disabled:pointer-events-none disabled:opacity-50",
						value === option.value
							? "bg-background text-foreground shadow-sm border border-input"
							: "text-muted-foreground hover:text-foreground",
					)}
				>
					{option.label}
				</button>
			))}
		</div>
	);
}
