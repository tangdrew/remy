/**
 * Retry Button Component
 *
 * Small, unobtrusive button for retrying failed tool operations.
 */

import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

interface RetryButtonProps {
	onRetry: () => void;
	disabled?: boolean;
}

export function RetryButton({ onRetry, disabled }: RetryButtonProps) {
	return (
		<Button
			variant="ghost"
			size="sm"
			onClick={onRetry}
			disabled={disabled}
			aria-label="Retry operation"
		>
			<RefreshCw />
			Retry
		</Button>
	);
}
