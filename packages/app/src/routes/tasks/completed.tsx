/**
 * /tasks/completed - Completed/Logbook view for tasks
 */

import { createFileRoute } from "@tanstack/react-router";
import { TasksViewPage } from "@/components/tasks/TasksViewPage";
import { queries } from "@/store/zero";

export const Route = createFileRoute("/tasks/completed")({
	component: () => <TasksViewPage view="completed" />,
	ssr: false,
	loader: async ({ context }) => {
		context.zero?.run(queries.tasks.active());
	},
});
