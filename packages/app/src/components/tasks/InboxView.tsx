/**
 * InboxView - Inbox tasks with list and triage tabs
 *
 * Two modes:
 * - List: See all inbox tasks at a glance with multi-select and bulk actions
 * - Triage: Focused card-by-card processing with quick actions
 */

import { List, Zap } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Task } from "@/types/task";
import { SelectableTaskList } from "./SelectableTaskList";
import { TriageView } from "./TriageView";

interface InboxViewProps {
	tasks: Task[];
	onTaskClick: (task: Task) => void;
}

export function InboxView({ tasks, onTaskClick }: InboxViewProps) {
	const inboxTasks = tasks.filter(
		(task) => task.status === "inbox" && !task.completed,
	);

	return (
		<Tabs defaultValue="list" className="space-y-4">
			<div className="flex items-center justify-between">
				<TabsList>
					<TabsTrigger value="list" className="gap-1.5">
						<List className="h-4 w-4" />
						List
					</TabsTrigger>
					<TabsTrigger value="triage" className="gap-1.5">
						<Zap className="h-4 w-4" />
						Triage
					</TabsTrigger>
				</TabsList>
				<p className="text-sm text-muted-foreground">
					{inboxTasks.length} {inboxTasks.length === 1 ? "task" : "tasks"} to
					process
				</p>
			</div>

			<TabsContent value="list">
				<SelectableTaskList
					tasks={inboxTasks}
					onTaskClick={onTaskClick}
					emptyMessage="Inbox zero! No tasks to process."
				/>
			</TabsContent>

			<TabsContent value="triage">
				<TriageView tasks={inboxTasks} />
			</TabsContent>
		</Tabs>
	);
}
