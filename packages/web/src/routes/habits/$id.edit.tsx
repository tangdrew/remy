import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { HabitForm, type HabitFormData } from "@/components/habits/HabitForm";
import { useHabit } from "@/store";
import { useZero } from "@/store/zero";
import { updateHabit } from "@/lib/zero-mutations";
import { ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Link } from "@tanstack/react-router";

export const Route = createFileRoute("/habits/$id/edit")({
	component: EditHabitRoute,
	// Disable SSR for this route since Zero requires client-side rendering
	ssr: false,
});

function EditHabitRoute() {
	const { id } = Route.useParams();
	const habit = useHabit(id);
	const zero = useZero();
	const navigate = useNavigate();

	const handleSubmit = async (data: HabitFormData) => {
		await updateHabit(zero, id, {
			name: data.name,
			description: data.description,
			frequency: data.frequency,
			trackingType: data.trackingType,
			targetValue: data.targetValue,
			unit: data.unit,
		});

		navigate({ to: "/habits/$id", params: { id } });
	};

	const handleCancel = () => {
		navigate({ to: "/habits/$id", params: { id } });
	};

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
					<Link to="/habits/$id" params={{ id }}>
						<ChevronLeft className="w-5 h-5" />
					</Link>
				</Button>
				<h1 className="text-2xl font-bold tracking-tight">Edit Habit</h1>
			</div>

			<HabitForm
				habit={habit}
				onSubmit={handleSubmit}
				onCancel={handleCancel}
				submitLabel="Save Changes"
			/>
		</div>
	);
}
