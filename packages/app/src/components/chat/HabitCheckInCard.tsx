/**
 * HabitCheckInCard - Interactive habit check-in widget for chat threads
 *
 * Renders inline when the agent calls the habit_checkin tool.
 * Shows auto-tracked habits as pre-filled and manual habits with
 * Done / Not Done / Skip controls. Submits all at once as JSON.
 *
 * Green color palette (distinct from orange InputRequestCard and blue AskUserQuestionCard).
 */

import { Activity, Calendar, Check, Minus, Send, SkipForward } from "lucide-react";
import { memo, useCallback, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";

// ─── Types ───────────────────────────────────────────────────────────────────

export interface CheckInHabit {
	habit_id: string;
	name: string;
	tracking_type: "boolean" | "numeric";
	target_value?: number;
	unit?: string;
	prefilled?: boolean;
	prefilled_value?: boolean | number;
	prefilled_source?: string;
	suggested_value?: number;
}

type EntryStatus = "done" | "not_done" | "skip";

interface HabitState {
	status: EntryStatus;
	value: number | null;
}

interface HabitCheckInCardProps {
	date: string;
	habits: CheckInHabit[];
	summary?: string;
	isActive: boolean;
	onSubmit: (response: string) => void;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function formatDate(dateStr: string): string {
	try {
		const d = new Date(dateStr + "T12:00:00");
		return d.toLocaleDateString("en-US", {
			weekday: "short",
			month: "short",
			day: "numeric",
			year: "numeric",
		});
	} catch {
		return dateStr;
	}
}

function formatValue(value: number, unit?: string): string {
	if (value >= 1000) {
		const k = (value / 1000).toFixed(1).replace(/\.0$/, "");
		return unit ? `${k}k ${unit}` : `${k}k`;
	}
	const formatted = Number.isInteger(value)
		? String(value)
		: value.toFixed(1);
	return unit ? `${formatted} ${unit}` : formatted;
}

// ─── Sub-components ──────────────────────────────────────────────────────────

function StatusButton({
	label,
	icon: Icon,
	isSelected,
	onClick,
	variant,
}: {
	label: string;
	icon: typeof Check;
	isSelected: boolean;
	onClick: () => void;
	variant: "done" | "not_done" | "skip";
}) {
	const baseClasses =
		"flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium transition-all min-h-[48px] min-w-[48px] justify-center";

	const variantClasses = {
		done: isSelected
			? "bg-green-600 text-white shadow-sm"
			: "bg-green-50 dark:bg-green-950/30 text-green-700 dark:text-green-300 hover:bg-green-100 dark:hover:bg-green-900/40",
		not_done: isSelected
			? "bg-gray-600 text-white shadow-sm"
			: "bg-gray-50 dark:bg-gray-800/50 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700/50",
		skip: isSelected
			? "bg-amber-500 text-white shadow-sm"
			: "bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/40",
	};

	return (
		<button
			type="button"
			onClick={onClick}
			className={`${baseClasses} ${variantClasses[variant]}`}
		>
			<Icon className="h-4 w-4" />
			<span className="hidden sm:inline">{label}</span>
		</button>
	);
}

function NumericStepper({
	value,
	unit,
	target,
	onChange,
}: {
	value: number;
	unit?: string;
	target?: number;
	onChange: (value: number) => void;
}) {
	const step = target ? Math.max(1, Math.round(target / 10)) : 1;

	return (
		<div className="flex items-center gap-2">
			<button
				type="button"
				onClick={() => onChange(Math.max(0, value - step))}
				className="w-8 h-8 rounded-full bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300 flex items-center justify-center text-lg font-medium hover:bg-green-200 dark:hover:bg-green-800/40 transition-colors"
			>
				-
			</button>
			<span className="text-sm font-mono min-w-[60px] text-center">
				{formatValue(value, unit)}
			</span>
			<button
				type="button"
				onClick={() => onChange(value + step)}
				className="w-8 h-8 rounded-full bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300 flex items-center justify-center text-lg font-medium hover:bg-green-200 dark:hover:bg-green-800/40 transition-colors"
			>
				+
			</button>
			{target && value < target && (
				<button
					type="button"
					onClick={() => onChange(target)}
					className="text-xs text-green-600 dark:text-green-400 hover:underline"
				>
					Set to {formatValue(target, unit)}
				</button>
			)}
		</div>
	);
}

// ─── Main Component ──────────────────────────────────────────────────────────

export const HabitCheckInCard = memo(function HabitCheckInCard({
	date,
	habits,
	summary,
	isActive,
	onSubmit,
}: HabitCheckInCardProps) {
	const [isSubmitting, setIsSubmitting] = useState(false);

	// Separate habits into auto-tracked and manual
	const { autoTracked, manual } = useMemo(() => {
		const auto: CheckInHabit[] = [];
		const man: CheckInHabit[] = [];
		for (const h of habits) {
			if (h.prefilled) auto.push(h);
			else man.push(h);
		}
		return { autoTracked: auto, manual: man };
	}, [habits]);

	// Initialize state for each habit
	const [habitStates, setHabitStates] = useState<Map<string, HabitState>>(
		() => {
			const map = new Map<string, HabitState>();
			for (const h of habits) {
				if (h.prefilled) {
					// Auto-tracked habits default to "done"
					map.set(h.habit_id, {
						status: "done",
						value:
							h.tracking_type === "numeric"
								? (typeof h.prefilled_value === "number"
										? h.prefilled_value
										: h.suggested_value ?? 0)
								: null,
					});
				} else {
					// Manual habits default to no selection
					map.set(h.habit_id, {
						status: "not_done",
						value:
							h.tracking_type === "numeric"
								? (h.suggested_value ?? 0)
								: null,
					});
				}
			}
			return map;
		},
	);

	const setHabitStatus = useCallback(
		(habitId: string, status: EntryStatus) => {
			setHabitStates((prev) => {
				const next = new Map(prev);
				const current = next.get(habitId);
				next.set(habitId, { status, value: current?.value ?? null });
				return next;
			});
		},
		[],
	);

	const setHabitValue = useCallback((habitId: string, value: number) => {
		setHabitStates((prev) => {
			const next = new Map(prev);
			const current = next.get(habitId);
			next.set(habitId, {
				status: current?.status ?? "done",
				value,
			});
			return next;
		});
	}, []);

	const handleSubmit = useCallback(async () => {
		if (isSubmitting) return;
		setIsSubmitting(true);

		try {
			const entries = habits.map((h) => {
				const state = habitStates.get(h.habit_id);
				const status =
					state?.status === "not_done" ? null : (state?.status ?? null);
				return {
					habit_id: h.habit_id,
					name: h.name,
					status: status as "done" | "skip" | null,
					value:
						h.tracking_type === "numeric" ? (state?.value ?? null) : null,
					source: h.prefilled ? (h.prefilled_source ?? null) : null,
				};
			});

			const payload = JSON.stringify({
				type: "habit_checkin_response",
				date,
				entries,
			});

			await onSubmit(payload);
		} finally {
			setIsSubmitting(false);
		}
	}, [habits, habitStates, date, onSubmit, isSubmitting]);

	// Inactive state: compact summary
	if (!isActive) {
		const doneCount = Array.from(habitStates.values()).filter(
			(s) => s.status === "done",
		).length;
		const skipCount = Array.from(habitStates.values()).filter(
			(s) => s.status === "skip",
		).length;

		return (
			<div className="my-3 rounded-lg border border-muted bg-muted/30 p-3">
				<div className="flex items-center gap-2 text-sm text-muted-foreground">
					<Activity className="h-4 w-4" />
					<span>
						Habit check-in for {formatDate(date)} | {doneCount}/
						{habits.length} done
						{skipCount > 0 && `, ${skipCount} skipped`}
					</span>
					<span className="ml-auto text-xs">Submitted</span>
				</div>
			</div>
		);
	}

	return (
		<div className="my-3 rounded-xl border-2 border-green-200 dark:border-green-800 bg-green-50/50 dark:bg-green-950/20 overflow-hidden">
			{/* Header */}
			<div className="px-4 py-3 bg-green-100/50 dark:bg-green-900/30 border-b border-green-200 dark:border-green-800">
				<div className="flex items-center gap-2">
					<div className="flex-shrink-0 w-8 h-8 rounded-full bg-green-200 dark:bg-green-800 flex items-center justify-center">
						<Activity className="h-4 w-4 text-green-700 dark:text-green-300" />
					</div>
					<div className="flex-1 min-w-0">
						<p className="text-sm font-medium text-green-900 dark:text-green-100">
							Daily Check-in: {formatDate(date)}
						</p>
						{summary && (
							<p className="text-xs text-green-700 dark:text-green-300 truncate">
								{summary}
							</p>
						)}
					</div>
				</div>
			</div>

			<div className="px-4 py-3 space-y-4">
				{/* Auto-tracked section */}
				{autoTracked.length > 0 && (
					<div>
						<div className="flex items-center gap-2 mb-2">
							<span className="text-xs font-semibold uppercase tracking-wider text-green-700 dark:text-green-300">
								Auto-tracked ({autoTracked.length})
							</span>
						</div>
						<div className="space-y-2">
							{autoTracked.map((habit) => {
								const state = habitStates.get(habit.habit_id);
								return (
									<div
										key={habit.habit_id}
										className="flex items-center gap-3 rounded-lg bg-green-100/50 dark:bg-green-900/20 px-3 py-2"
									>
										<Check className="h-4 w-4 text-green-600 dark:text-green-400 flex-shrink-0" />
										<div className="flex-1 min-w-0">
											<span className="text-sm font-medium text-foreground">
												{habit.name}
											</span>
											{habit.tracking_type === "numeric" &&
												state?.value != null && (
													<span className="ml-2 text-sm text-green-700 dark:text-green-300">
														{formatValue(state.value, habit.unit)}
													</span>
												)}
										</div>
										{habit.prefilled_source && (
											<span className="flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-green-200/60 dark:bg-green-800/40 text-green-700 dark:text-green-300">
												<Calendar className="h-3 w-3" />
												{habit.prefilled_source}
											</span>
										)}
									</div>
								);
							})}
						</div>
					</div>
				)}

				{/* Manual habits section */}
				{manual.length > 0 && (
					<div>
						<div className="flex items-center gap-2 mb-2">
							<span className="text-xs font-semibold uppercase tracking-wider text-green-700 dark:text-green-300">
								Needs your input ({manual.length})
							</span>
						</div>
						<div className="space-y-3">
							{manual.map((habit) => {
								const state = habitStates.get(habit.habit_id);
								return (
									<div
										key={habit.habit_id}
										className="rounded-lg border border-green-200 dark:border-green-800/60 bg-white dark:bg-background px-3 py-2.5"
									>
										<div className="flex items-center justify-between gap-2">
											<span className="text-sm font-medium text-foreground">
												{habit.name}
											</span>
											<div className="flex items-center gap-1.5">
												<StatusButton
													label="Done"
													icon={Check}
													isSelected={state?.status === "done"}
													onClick={() =>
														setHabitStatus(habit.habit_id, "done")
													}
													variant="done"
												/>
												<StatusButton
													label="No"
													icon={Minus}
													isSelected={state?.status === "not_done"}
													onClick={() =>
														setHabitStatus(habit.habit_id, "not_done")
													}
													variant="not_done"
												/>
												<StatusButton
													label="Skip"
													icon={SkipForward}
													isSelected={state?.status === "skip"}
													onClick={() =>
														setHabitStatus(habit.habit_id, "skip")
													}
													variant="skip"
												/>
											</div>
										</div>
										{/* Numeric stepper for numeric habits that are marked done */}
										{habit.tracking_type === "numeric" &&
											state?.status === "done" && (
												<div className="mt-2 pl-0">
													<NumericStepper
														value={state.value ?? 0}
														unit={habit.unit}
														target={habit.target_value}
														onChange={(v) =>
															setHabitValue(habit.habit_id, v)
														}
													/>
												</div>
											)}
									</div>
								);
							})}
						</div>
					</div>
				)}

				{/* Submit button */}
				<div className="pt-1">
					<Button
						onClick={handleSubmit}
						disabled={isSubmitting}
						className="w-full bg-green-600 hover:bg-green-700 text-white"
					>
						<Send className="h-3.5 w-3.5 mr-1.5" />
						{isSubmitting ? "Submitting..." : "Submit All"}
					</Button>
				</div>
			</div>
		</div>
	);
});
