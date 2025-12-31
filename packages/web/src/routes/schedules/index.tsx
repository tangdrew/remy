/**
 * Schedules route - Schedule management interface
 *
 * Features:
 * - View all schedules
 * - Create new schedules
 * - Edit existing schedules
 * - Delete schedules
 * - Enable/disable schedules with optimistic updates
 */

import { createFileRoute } from "@tanstack/react-router";
import { ScheduleList } from "@/components/schedules/ScheduleList";

export const Route = createFileRoute("/schedules/")({
	component: SchedulesRoute,
	// Disable SSR for this route since TanStack DB requires client-side rendering
	ssr: false,
});

function SchedulesRoute() {
	return (
		/* Schedules Content */
		<div className="flex-1 overflow-auto">
			<div className="max-w-7xl mx-auto p-8">
				<ScheduleList />
			</div>
		</div>
	);
}
