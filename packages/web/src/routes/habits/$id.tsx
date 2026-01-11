import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { HabitDetail } from "@/components/habits/HabitDetail";
import { useHabit } from "@/store";
import { ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Link } from "@tanstack/react-router";

export const Route = createFileRoute("/habits/$id")({
	component: HabitDetailRoute,
	// Disable SSR for this route since Zero requires client-side rendering
	ssr: false,
});

function HabitDetailRoute() {
	const { id } = Route.useParams();
	const habit = useHabit(id);
	const navigate = useNavigate();

	if (!habit) {
		return (
			<div className="flex flex-col items-center justify-center h-full gap-4">
				<p className="text-muted-foreground">Habit not found</p>
				<Button onClick={() => navigate({ to: "/habits" })}>
					Back to Habits
				</Button>
			</div>
		);
	}

	return (
		<div className="flex flex-col h-full max-w-4xl mx-auto px-4 py-4 md:px-8 md:py-8">
			<div className="flex items-center gap-2 mb-6">
				<Button variant="ghost" size="icon" className="-ml-2" asChild>
					<Link to="/habits">
						<ChevronLeft className="w-5 h-5" />
					</Link>
				</Button>
				<h1 className="text-2xl font-bold tracking-tight">{habit.name}</h1>
			</div>

			<HabitDetail habit={habit} />
		</div>
	);
}
