import { useId } from "react";
import { Button } from "@/components/ui/button";

interface Schedule {
	id?: string;
	name: string;
	cron: string;
}

interface ScheduleFormProps {
	schedule?: Schedule;
	onSubmit: (data: Omit<Schedule, "id">) => void;
}

export function ScheduleForm({ schedule, onSubmit }: ScheduleFormProps) {
	const nameId = useId();
	const cronId = useId();

	return (
		<form
			className="space-y-4"
			onSubmit={(e) => {
				e.preventDefault();
				const form = e.target as HTMLFormElement;
				const data = new FormData(form);
				onSubmit({
					name: data.get("name") as string,
					cron: data.get("cron") as string,
				});
			}}
		>
			<div>
				<label htmlFor={nameId} className="text-sm font-medium block mb-1">
					Name
				</label>
				<input
					id={nameId}
					name="name"
					defaultValue={schedule?.name}
					className="w-full border rounded px-3 py-2"
					required
				/>
			</div>
			<div>
				<label htmlFor={cronId} className="text-sm font-medium block mb-1">
					Cron Expression
				</label>
				<input
					id={cronId}
					name="cron"
					defaultValue={schedule?.cron}
					className="w-full border rounded px-3 py-2 font-mono"
					placeholder="0 * * * *"
					required
				/>
			</div>
			<Button type="submit">Save</Button>
		</form>
	);
}
