import { createFileRoute } from "@tanstack/react-router";
import { HabitList } from "@/components/habits/HabitList";
import { useHabits } from "@/store";
import { Target } from "lucide-react";

export const Route = createFileRoute("/habits/")({
	component: HabitsIndex,
	// Disable SSR for this route since Zero requires client-side rendering
	ssr: false,
});

function HabitsIndex() {
	const habits = useHabits();

	return (
		<div className="flex flex-col h-full max-w-4xl mx-auto px-4 py-4 md:px-8 md:py-8">
			<div className="flex items-center gap-3 mb-6">
				<Target className="w-6 h-6 text-primary" />
				<h1 className="text-2xl font-bold tracking-tight">Habits</h1>
			</div>

			<HabitList habits={habits} />
		</div>
	);
}
