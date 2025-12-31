import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useMediaQuery } from "@/hooks/use-media-query";

export const Route = createFileRoute("/tasks/")({
	component: TasksIndex,
});

function TasksIndex() {
	const navigate = useNavigate();
	const isMobile = !useMediaQuery("(min-width: 768px)");

	useEffect(() => {
		if (!isMobile) {
			navigate({ to: "/tasks/today", replace: true });
		}
	}, [isMobile, navigate]);

	return null;
}
