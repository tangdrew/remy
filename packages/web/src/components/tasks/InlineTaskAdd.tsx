/**
 * InlineTaskAdd - Things 3 style inline task creation row
 * 
 * A minimal inline task creation experience that sits at the top or bottom
 * of a task list. Shows a subtle "New To-Do" placeholder that expands
 * into a full task creation form when clicked or focused.
 * 
 * Features:
 * - Click to activate, expands inline
 * - Title input with expand trigger
 * - Quick date shortcuts
 * - Notes, project, tags, priority when expanded
 * - Enter to submit, Escape to cancel
 * - Smooth collapse after creation
 */

import { useState, useRef, useCallback, useId, useEffect } from "react";
import { cn } from "@/lib/utils";
import { createTask } from "@/lib/hub-client";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import {
	Plus,
	Calendar,
	CalendarDays,
	Sun,
	Sunrise,
	Moon,
	FolderOpen,
	Tag,
	Flag,
	X,
	Check,
} from "lucide-react";

// ============================================================================
// Types and Constants
// ============================================================================

type DateShortcut = {
	id: string;
	label: string;
	icon: React.ReactNode;
	getDate: () => Date;
	color?: string;
};

const DATE_SHORTCUTS: DateShortcut[] = [
	{
		id: "today",
		label: "Today",
		icon: <Sun className="w-3.5 h-3.5" />,
		getDate: () => new Date(),
		color: "text-yellow-500",
	},
	{
		id: "tomorrow",
		label: "Tomorrow",
		icon: <Sunrise className="w-3.5 h-3.5" />,
		getDate: () => {
			const d = new Date();
			d.setDate(d.getDate() + 1);
			return d;
		},
		color: "text-orange-500",
	},
	{
		id: "weekend",
		label: "Weekend",
		icon: <Moon className="w-3.5 h-3.5" />,
		getDate: () => {
			const d = new Date();
			const day = d.getDay();
			const daysUntilSaturday = day === 0 ? 6 : 6 - day;
			d.setDate(d.getDate() + daysUntilSaturday);
			return d;
		},
		color: "text-purple-500",
	},
	{
		id: "nextweek",
		label: "Next Week",
		icon: <CalendarDays className="w-3.5 h-3.5" />,
		getDate: () => {
			const d = new Date();
			const day = d.getDay();
			const daysUntilMonday = day === 0 ? 1 : 8 - day;
			d.setDate(d.getDate() + daysUntilMonday);
			return d;
		},
		color: "text-blue-500",
	},
];

const PRIORITY_OPTIONS = [
	{ value: 0, label: "None", color: "text-muted-foreground" },
	{ value: 1, label: "Low", color: "text-blue-500" },
	{ value: 2, label: "Medium", color: "text-yellow-500" },
	{ value: 3, label: "High", color: "text-red-500" },
] as const;

// ============================================================================
// Helper Functions
// ============================================================================

function formatDateForInput(date: Date): string {
	return date.toISOString().split("T")[0];
}

function formatDateDisplay(dateStr: string): string {
	if (!dateStr) return "";
	const date = new Date(dateStr);
	const today = new Date();
	const tomorrow = new Date(today);
	tomorrow.setDate(tomorrow.getDate() + 1);

	const dateDay = new Date(date.getFullYear(), date.getMonth(), date.getDate());
	const todayDay = new Date(today.getFullYear(), today.getMonth(), today.getDate());
	const tomorrowDay = new Date(tomorrow.getFullYear(), tomorrow.getMonth(), tomorrow.getDate());

	if (dateDay.getTime() === todayDay.getTime()) return "Today";
	if (dateDay.getTime() === tomorrowDay.getTime()) return "Tomorrow";

	return date.toLocaleDateString("en-US", {
		weekday: "short",
		month: "short",
		day: "numeric",
	});
}

// ============================================================================
// Mini Components for the inline form
// ============================================================================

interface MiniDatePickerProps {
	value: string;
	onChange: (date: string) => void;
	icon: React.ReactNode;
	label: string;
}

function MiniDatePicker({ value, onChange, icon, label }: MiniDatePickerProps) {
	const [open, setOpen] = useState(false);
	const inputId = useId();

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger asChild>
				<button
					type="button"
					className={cn(
						"flex items-center gap-1.5 px-2 py-1 rounded text-xs transition-colors",
						"hover:bg-accent",
						value ? "text-foreground bg-accent/50" : "text-muted-foreground"
					)}
				>
					{icon}
					<span>{value ? formatDateDisplay(value) : label}</span>
					{value && (
						<X
							className="w-3 h-3 opacity-60 hover:opacity-100"
							onClick={(e) => {
								e.stopPropagation();
								onChange("");
							}}
						/>
					)}
				</button>
			</PopoverTrigger>
			<PopoverContent className="w-auto p-2" align="start">
				<div className="space-y-2">
					<div className="flex flex-wrap gap-1">
						{DATE_SHORTCUTS.map((shortcut) => (
							<button
								key={shortcut.id}
								type="button"
								onClick={() => {
									onChange(formatDateForInput(shortcut.getDate()));
									setOpen(false);
								}}
								className={cn(
									"flex items-center gap-1 px-2 py-1 rounded text-xs font-medium transition-colors",
									"bg-secondary hover:bg-secondary/80",
									shortcut.color
								)}
							>
								{shortcut.icon}
								{shortcut.label}
							</button>
						))}
					</div>
					<label htmlFor={inputId} className="sr-only">{label}</label>
					<Input
						id={inputId}
						type="date"
						value={value}
						onChange={(e) => {
							onChange(e.target.value);
							if (e.target.value) setOpen(false);
						}}
						className="h-8 text-xs"
					/>
				</div>
			</PopoverContent>
		</Popover>
	);
}

interface MiniPriorityPickerProps {
	value: number;
	onChange: (priority: number) => void;
}

function MiniPriorityPicker({ value, onChange }: MiniPriorityPickerProps) {
	const [open, setOpen] = useState(false);
	const current = PRIORITY_OPTIONS.find((p) => p.value === value) || PRIORITY_OPTIONS[0];

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger asChild>
				<button
					type="button"
					className={cn(
						"flex items-center gap-1 px-2 py-1 rounded text-xs transition-colors",
						"hover:bg-accent",
						current.color,
						value > 0 && "bg-accent/50"
					)}
				>
					<Flag className={cn("w-3.5 h-3.5", value > 0 && "fill-current")} />
					{value > 0 && <span>{current.label}</span>}
				</button>
			</PopoverTrigger>
			<PopoverContent className="w-28 p-1" align="start">
				{PRIORITY_OPTIONS.map((option) => (
					<button
						key={option.value}
						type="button"
						onClick={() => {
							onChange(option.value);
							setOpen(false);
						}}
						className={cn(
							"flex items-center gap-1.5 w-full px-2 py-1.5 rounded text-xs transition-colors",
							"hover:bg-accent text-left",
							option.color,
							value === option.value && "bg-accent"
						)}
					>
						<Flag className={cn("w-3.5 h-3.5", option.value > 0 && "fill-current")} />
						{option.label}
					</button>
				))}
			</PopoverContent>
		</Popover>
	);
}

interface MiniTagInputProps {
	value: string[];
	onChange: (tags: string[]) => void;
}

function MiniTagInput({ value, onChange }: MiniTagInputProps) {
	const [inputValue, setInputValue] = useState("");
	const [isEditing, setIsEditing] = useState(false);
	const inputRef = useRef<HTMLInputElement>(null);

	const addTag = useCallback((tag: string) => {
		const trimmed = tag.trim().replace(/^#/, "");
		if (trimmed && !value.includes(trimmed)) {
			onChange([...value, trimmed]);
		}
		setInputValue("");
	}, [value, onChange]);

	const removeTag = (tag: string) => {
		onChange(value.filter((t) => t !== tag));
	};

	const handleKeyDown = (e: React.KeyboardEvent) => {
		if (e.key === "Enter" || e.key === "," || e.key === " ") {
			e.preventDefault();
			e.stopPropagation();
			if (inputValue.trim()) {
				addTag(inputValue);
			}
		} else if (e.key === "Backspace" && !inputValue && value.length > 0) {
			removeTag(value[value.length - 1]);
		} else if (e.key === "Escape") {
			setIsEditing(false);
			inputRef.current?.blur();
		}
	};

	if (!isEditing && value.length === 0) {
		return (
			<button
				type="button"
				onClick={() => {
					setIsEditing(true);
					setTimeout(() => inputRef.current?.focus(), 0);
				}}
				className="flex items-center gap-1 px-2 py-1 rounded text-xs text-muted-foreground hover:bg-accent transition-colors"
			>
				<Tag className="w-3.5 h-3.5" />
				<span>Tags</span>
			</button>
		);
	}

	return (
		<div className="flex flex-wrap items-center gap-1">
			{value.map((tag) => (
				<span
					key={tag}
					className="flex items-center gap-0.5 px-1.5 py-0.5 bg-secondary rounded text-xs"
				>
					#{tag}
					<button
						type="button"
						onClick={() => removeTag(tag)}
						className="hover:text-destructive"
					>
						<X className="w-2.5 h-2.5" />
					</button>
				</span>
			))}
			<input
				ref={inputRef}
				type="text"
				value={inputValue}
				onChange={(e) => setInputValue(e.target.value)}
				onKeyDown={handleKeyDown}
				onFocus={() => setIsEditing(true)}
				onBlur={() => {
					if (inputValue.trim()) addTag(inputValue);
					setIsEditing(false);
				}}
				placeholder={value.length === 0 ? "#tag" : "+"}
				className="w-12 bg-transparent outline-none text-xs placeholder:text-muted-foreground"
			/>
		</div>
	);
}

// ============================================================================
// Main Component
// ============================================================================

interface InlineTaskAddProps {
	/** Callback when task is created */
	onTaskCreated?: () => void;
	/** Initial status for new tasks (default: inbox) */
	defaultStatus?: "inbox" | "todo";
	/** Placeholder text for title */
	placeholder?: string;
	/** Additional CSS classes */
	className?: string;
}

export function InlineTaskAdd({
	onTaskCreated,
	defaultStatus = "inbox",
	placeholder = "New To-Do",
	className,
}: InlineTaskAddProps) {
	const [isActive, setIsActive] = useState(false);
	const [isExpanded, setIsExpanded] = useState(false);
	
	// Form state
	const [title, setTitle] = useState("");
	const [description, setDescription] = useState("");
	const [priority, setPriority] = useState(0);
	const [dueDate, setDueDate] = useState("");
	const [scheduledDate, setScheduledDate] = useState("");
	const [project, setProject] = useState("");
	const [tags, setTags] = useState<string[]>([]);
	const [isSubmitting, setIsSubmitting] = useState(false);

	const containerRef = useRef<HTMLDivElement>(null);
	const titleInputRef = useRef<HTMLInputElement>(null);
	const titleId = useId();
	const descriptionId = useId();
	const projectId = useId();

	const resetForm = useCallback(() => {
		setTitle("");
		setDescription("");
		setPriority(0);
		setDueDate("");
		setScheduledDate("");
		setProject("");
		setTags([]);
		setIsActive(false);
		setIsExpanded(false);
	}, []);

	// Click outside to collapse
	useEffect(() => {
		function handleClickOutside(event: MouseEvent) {
			if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
				if (!title.trim() && isActive) {
					resetForm();
				}
			}
		}

		document.addEventListener("mousedown", handleClickOutside);
		return () => document.removeEventListener("mousedown", handleClickOutside);
	}, [title, isActive, resetForm]);

	// Auto-focus when activated
	useEffect(() => {
		if (isActive && titleInputRef.current) {
			titleInputRef.current.focus();
		}
	}, [isActive]);

	// Auto-expand when typing
	useEffect(() => {
		if (title.length > 0 && !isExpanded) {
			setIsExpanded(true);
		}
	}, [title, isExpanded]);

	const handleSubmit = async () => {
		if (!title.trim() || isSubmitting) return;

		setIsSubmitting(true);
		try {
			// Determine status
			let status = defaultStatus;
			if (scheduledDate) {
				const scheduled = new Date(scheduledDate);
				const today = new Date();
				scheduled.setHours(0, 0, 0, 0);
				today.setHours(0, 0, 0, 0);
				if (scheduled <= today) {
					status = "todo";
				}
			}

			await createTask({
				title: title.trim(),
				description: description.trim() || undefined,
				status,
				source: "web",
				priority,
				dueAt: dueDate ? new Date(dueDate) : undefined,
				scheduledAt: scheduledDate ? new Date(scheduledDate) : undefined,
				project: project.trim() || undefined,
				tags: tags.length > 0 ? tags : undefined,
			});

			resetForm();
			onTaskCreated?.();
		} catch (error) {
			console.error("Failed to create task:", error);
		} finally {
			setIsSubmitting(false);
		}
	};

	const handleKeyDown = (e: React.KeyboardEvent) => {
		if (e.key === "Enter" && !e.shiftKey) {
			e.preventDefault();
			handleSubmit();
		} else if (e.key === "Escape") {
			if (!title.trim()) {
				resetForm();
			}
		}
	};

	const handleActivate = () => {
		setIsActive(true);
	};

	// Inactive state - just shows the placeholder row
	if (!isActive) {
		return (
			<button
				type="button"
				onClick={handleActivate}
				className={cn(
					"group flex items-center gap-3 w-full py-2 px-3 rounded-md transition-colors",
					"text-muted-foreground hover:text-foreground hover:bg-accent/50",
					className
				)}
			>
				<div className="w-5 h-5 rounded-[4px] border-2 border-dashed border-muted-foreground/30 group-hover:border-muted-foreground/50 flex items-center justify-center shrink-0">
					<Plus className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity" />
				</div>
				<span className="text-sm">{placeholder}</span>
			</button>
		);
	}

	// Active state - shows the full form
	return (
		<div
			ref={containerRef}
			className={cn(
				"rounded-lg border bg-card shadow-sm overflow-hidden transition-all",
				className
			)}
		>
			{/* Title row */}
			<div className="flex items-center gap-3 px-3 py-2">
				<div className="w-5 h-5 rounded-[4px] border-2 border-muted-foreground/40 shrink-0" />
				<label htmlFor={titleId} className="sr-only">Task title</label>
				<input
					ref={titleInputRef}
					id={titleId}
					type="text"
					placeholder={placeholder}
					value={title}
					onChange={(e) => setTitle(e.target.value)}
					onKeyDown={handleKeyDown}
					disabled={isSubmitting}
					className={cn(
						"flex-1 bg-transparent text-sm font-medium outline-none",
						"placeholder:text-muted-foreground/60"
					)}
				/>
			</div>

			{/* Expanded content */}
			<div
				className={cn(
					"grid transition-all duration-150 ease-out",
					isExpanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
				)}
			>
				<div className="overflow-hidden">
					<div className="px-3 pb-2 space-y-2">
						{/* Notes */}
						<div className="pl-8">
							<label htmlFor={descriptionId} className="sr-only">Notes</label>
							<Textarea
								id={descriptionId}
								placeholder="Notes"
								value={description}
								onChange={(e) => setDescription(e.target.value)}
								disabled={isSubmitting}
								rows={1}
								className={cn(
									"resize-none border-0 p-0 shadow-none focus-visible:ring-0 min-h-0",
									"placeholder:text-muted-foreground/50 text-xs"
								)}
							/>
						</div>

						{/* Metadata row */}
						<div className="flex flex-wrap items-center gap-1 pl-6">
							<MiniDatePicker
								value={scheduledDate}
								onChange={setScheduledDate}
								icon={<Calendar className="w-3.5 h-3.5" />}
								label="When"
							/>
							<MiniDatePicker
								value={dueDate}
								onChange={setDueDate}
								icon={<CalendarDays className="w-3.5 h-3.5" />}
								label="Deadline"
							/>
							<MiniPriorityPicker value={priority} onChange={setPriority} />
							<MiniTagInput value={tags} onChange={setTags} />
						</div>

						{/* Project */}
						<div className="flex items-center gap-1.5 pl-6">
							<FolderOpen className="w-3.5 h-3.5 text-muted-foreground" />
							<label htmlFor={projectId} className="sr-only">Project</label>
							<input
								id={projectId}
								type="text"
								placeholder="Project"
								value={project}
								onChange={(e) => setProject(e.target.value)}
								disabled={isSubmitting}
								className="flex-1 bg-transparent outline-none text-xs placeholder:text-muted-foreground/50"
							/>
						</div>
					</div>
				</div>
			</div>

			{/* Actions */}
			<div className="flex items-center justify-end gap-2 px-3 py-2 bg-muted/30 border-t">
				<Button
					type="button"
					variant="ghost"
					size="sm"
					onClick={resetForm}
					disabled={isSubmitting}
					className="h-7 text-xs"
				>
					Cancel
				</Button>
				<Button
					type="button"
					size="sm"
					onClick={handleSubmit}
					disabled={!title.trim() || isSubmitting}
					className="h-7 text-xs gap-1"
				>
					<Check className="w-3.5 h-3.5" />
					{isSubmitting ? "Adding..." : "Add"}
				</Button>
			</div>
		</div>
	);
}
