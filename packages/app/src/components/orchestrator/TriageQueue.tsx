/**
 * TriageQueue - Card-by-card processing of waiting threads
 */

import { ArrowLeft, ArrowRight, SkipForward, X } from "lucide-react";
import { useCallback, useState } from "react";
import { ThreadPanel } from "@/components/task-details/ThreadPanel";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { mutators, useZero } from "@/store/zero";
import type { Thread } from "@/types/thread";

interface TriageQueueProps {
	threads: Thread[];
	onClose: () => void;
}

export function TriageQueue({ threads, onClose }: TriageQueueProps) {
	const zero = useZero();
	const [currentIndex, setCurrentIndex] = useState(0);

	const currentThread = threads[currentIndex];
	const progress = threads.length > 0 ? currentIndex + 1 : 0;

	const handleNext = useCallback(() => {
		if (currentIndex < threads.length - 1) {
			setCurrentIndex((i) => i + 1);
		} else {
			onClose();
		}
	}, [currentIndex, threads.length, onClose]);

	const handlePrevious = useCallback(() => {
		if (currentIndex > 0) {
			setCurrentIndex((i) => i - 1);
		}
	}, [currentIndex]);

	const handleSkip = useCallback(() => {
		handleNext();
	}, [handleNext]);

	const handleResume = useCallback(
		async (threadId: string) => {
			// Resume the thread from waiting status
			await zero.mutate(
				mutators.threads.resumeFromWaiting({
					id: threadId,
					timestamp: Date.now(),
				}),
			);
			// After responding, move to next
			handleNext();
		},
		[zero, handleNext],
	);

	if (!currentThread) {
		return (
			<div className="h-screen flex items-center justify-center">
				<Card className="p-8 text-center">
					<h2 className="text-xl font-semibold mb-2">All caught up!</h2>
					<p className="text-muted-foreground mb-4">
						No threads need your input right now.
					</p>
					<Button onClick={onClose}>Back to Orchestrator</Button>
				</Card>
			</div>
		);
	}

	return (
		<div className="h-screen flex flex-col bg-background">
			{/* Header */}
			<div className="flex items-center justify-between px-6 py-4 border-b">
				<div className="flex items-center gap-4">
					<Button variant="ghost" size="icon" onClick={onClose}>
						<ArrowLeft className="h-4 w-4" />
					</Button>
					<h1 className="text-lg font-semibold">
						Triage ({progress} of {threads.length})
					</h1>
				</div>
				<Button variant="ghost" size="icon" onClick={onClose}>
					<X className="h-4 w-4" />
				</Button>
			</div>

			{/* Thread info header */}
			<div className="px-6 py-3 bg-muted/30 border-b">
				<div className="flex items-center gap-2">
					<span className="text-sm text-muted-foreground">Thread:</span>
					<span className="font-medium">{currentThread.title}</span>
				</div>
			</div>

			{/* Thread panel */}
			<div className="flex-1 overflow-hidden">
				<ThreadPanel
					thread={currentThread}
					taskId={currentThread.taskId || ""}
					onClose={handleSkip}
					onResume={handleResume}
				/>
			</div>

			{/* Navigation footer */}
			<div className="flex items-center justify-between px-6 py-4 border-t">
				<Button
					variant="outline"
					onClick={handlePrevious}
					disabled={currentIndex === 0}
				>
					<ArrowLeft className="h-4 w-4 mr-1" />
					Previous
				</Button>

				{/* Progress dots */}
				<div className="flex items-center gap-1">
					{threads.map((_, idx) => (
						<div
							key={idx}
							className={cn(
								"w-2 h-2 rounded-full",
								idx === currentIndex ? "bg-primary" : "bg-muted",
							)}
						/>
					))}
				</div>

				<div className="flex items-center gap-2">
					<Button variant="outline" onClick={handleSkip}>
						<SkipForward className="h-4 w-4 mr-1" />
						Skip
					</Button>
					<Button onClick={handleNext}>
						Next
						<ArrowRight className="h-4 w-4 ml-1" />
					</Button>
				</div>
			</div>
		</div>
	);
}
