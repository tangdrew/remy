/**
 * Tasks index route - redirects to the default view (today)
 */

import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/tasks/")({
	beforeLoad: () => {
		throw redirect({ to: "/tasks/$view", params: { view: "today" } });
	},
});
