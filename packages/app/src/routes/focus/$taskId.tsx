/**
 * Redirect from old /focus/$taskId to new /tasks/$taskId
 * Maintains backward compatibility for bookmarks and external links
 */

import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/focus/$taskId")({
	beforeLoad: ({ params }) => {
		throw redirect({
			to: "/tasks/$taskId",
			params: { taskId: params.taskId },
		});
	},
});
