/**
 * AttentionBanner - Shows count of threads needing input
 */

import { Link } from "@tanstack/react-router";
import { AlertCircle, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";

interface AttentionBannerProps {
	count: number;
}

export function AttentionBanner({ count }: AttentionBannerProps) {
	return (
		<div className="mx-6 mt-4 p-4 bg-orange-50 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-900 rounded-lg flex items-center justify-between">
			<div className="flex items-center gap-3">
				<AlertCircle className="h-5 w-5 text-orange-600" />
				<span className="font-medium text-orange-800 dark:text-orange-200">
					{count} thread{count !== 1 ? "s" : ""} need your input
				</span>
			</div>
			<Link to="/orchestrate" search={{ triage: true, view: "board" }}>
				<Button
					variant="outline"
					size="sm"
					className="border-orange-300 hover:bg-orange-100 dark:hover:bg-orange-900/50"
				>
					Triage All
					<ArrowRight className="h-4 w-4 ml-1" />
				</Button>
			</Link>
		</div>
	);
}
