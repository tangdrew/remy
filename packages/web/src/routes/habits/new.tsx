import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { HabitForm, type HabitFormData } from "@/components/habits/HabitForm";
import { useZero } from "@/store/zero";
import { createHabit } from "@/lib/zero-mutations";
import { ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Link } from "@tanstack/react-router";

export const Route = createFileRoute("/habits/new")({
	component: NewHabitRoute,
	// Disable SSR for this route since Zero requires client-side rendering
	ssr: false,
});

function NewHabitRoute() {
	const zero = useZero();
	const navigate = useNavigate();

	const handleSubmit = async (data: HabitFormData) => {
		const habitId = await createHabit(zero, {
			name: data.name,
			description: data.description,
			frequency: data.frequency,
			trackingType: data.trackingType,
			targetValue: data.targetValue,
			unit: data.unit,
		});

		navigate({ to: "/habits/$id", params: { id: habitId } });
	};

	const handleCancel = () => {
		navigate({ to: "/habits" });
	};

	return (
		<div className="flex flex-col h-full max-w-4xl mx-auto px-4 py-4 md:px-8 md:py-8">
			<div className="flex items-center gap-2 mb-6">
				<Button variant="ghost" size="icon" className="-ml-2" asChild>
					<Link to="/habits">
						<ChevronLeft className="w-5 h-5" />
					</Link>
				</Button>
				<h1 className="text-2xl font-bold tracking-tight">New Habit</h1>
			</div>

			<HabitForm
				onSubmit={handleSubmit}
				onCancel={handleCancel}
				submitLabel="Create Habit"
			/>
		</div>
	);
}
