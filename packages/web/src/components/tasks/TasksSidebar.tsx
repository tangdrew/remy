import { Link } from "@tanstack/react-router";
import {
	Inbox,
	Star,
	Calendar,
	Layers,
	Archive,
	BookCheck,
	Grid2X2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useTasks } from "@/store";
import { useMemo } from "react";

export function TasksSidebar({
	onNavigate,
	className,
}: {
	onNavigate?: () => void;
	className?: string;
}) {
	const tasks = useTasks();

	const counts = useMemo(
		() => ({
			inbox: tasks.filter((t) => t.status === "inbox").length,
			today: tasks.filter(
				(t) =>
					t.status === "todo" || (t.due_at && new Date(t.due_at) <= new Date()),
			).length,
			upcoming: tasks.filter((t) => t.due_at && new Date(t.due_at) > new Date())
				.length,
			anytime: tasks.filter((t) => t.status === "todo" && !t.due_at).length,
			someday: tasks.filter((t) => t.status === "cancelled").length,
			logbook: tasks.filter((t) => t.status === "done").length,
		}),
		[tasks],
	);

	const navItems = [
		{
			to: "/tasks/inbox",
			label: "Inbox",
			icon: Inbox,
			count: counts.inbox,
			color: "text-blue-500",
		},
		{
			to: "/tasks/today",
			label: "Today",
			icon: Star,
			count: counts.today,
			color: "text-yellow-500",
		},
		{
			to: "/tasks/upcoming",
			label: "Upcoming",
			icon: Calendar,
			count: counts.upcoming,
			color: "text-red-500",
		},
		{
			to: "/tasks/anytime",
			label: "Anytime",
			icon: Layers,
			count: counts.anytime,
			color: "text-emerald-500",
		},
		{
			to: "/tasks/someday",
			label: "Someday",
			icon: Archive,
			count: counts.someday,
			color: "text-amber-500",
		},
		{
			to: "/tasks/logbook",
			label: "Logbook",
			icon: BookCheck,
			count: counts.logbook,
			color: "text-slate-500",
		},
		{
			to: "/tasks/matrix",
			label: "Matrix",
			icon: Grid2X2,
			count: 0,
			color: "text-purple-500",
		},
	];

	return (
		<div
			className={cn(
				"w-[200px] shrink-0 border-r border-border/40 bg-card/10 h-full py-4 flex flex-col gap-1",
				className,
			)}
		>
			{navItems.map((item) => (
				<Link
					key={item.to}
					to={item.to}
					onClick={onNavigate}
					className="flex items-center justify-between px-3 py-1.5 mx-2 rounded-md text-sm font-medium text-muted-foreground hover:bg-accent/50 hover:text-accent-foreground transition-colors [&.active]:bg-accent [&.active]:text-accent-foreground"
				>
					<div className="flex items-center gap-3">
						<item.icon className={cn("w-4 h-4", item.color)} />
						<span>{item.label}</span>
					</div>
					{item.count > 0 && (
						<span className="text-xs opacity-60">{item.count}</span>
					)}
				</Link>
			))}
		</div>
	);
}
