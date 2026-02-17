/**
 * Home route - Dashboard page
 *
 * Following ztunes patterns:
 * - ssr: false since Zero doesn't support SSR
 * - Loader preloads Zero queries for better performance
 */

import { createFileRoute } from "@tanstack/react-router";
import { Dashboard } from "@/components/dashboard";
import { queries } from "@/store/zero";

export const Route = createFileRoute("/")({
	component: DashboardPage,
	// Zero doesn't support SSR
	ssr: false,
	loader: async ({ context }) => {
		// Preload all Zero queries used by dashboard components
		context.zero?.run(queries.tasks.all());
		context.zero?.run(queries.threads.all());
		context.zero?.run(queries.habits.all());
		context.zero?.run(queries.habitEntries.all());
		context.zero?.run(queries.goals.all());
		context.zero?.run(queries.goalCheckIns.all());
		context.zero?.run(queries.schedules.all());
		context.zero?.run(queries.workers.all());
		context.zero?.run(queries.approvals.pending());
	},
});

function DashboardPage() {
	return <Dashboard />;
}
