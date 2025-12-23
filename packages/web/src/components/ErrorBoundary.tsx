import { AlertCircle, RefreshCw } from "lucide-react";
import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

interface ErrorBoundaryProps {
	children: ReactNode;
	fallback?: ReactNode;
	onError?: (error: Error, errorInfo: ErrorInfo) => void;
	resetKeys?: Array<string | number>;
}

interface ErrorBoundaryState {
	hasError: boolean;
	error: Error | null;
	errorInfo: ErrorInfo | null;
}

/**
 * React Error Boundary component with retry functionality
 * Catches JavaScript errors anywhere in the child component tree
 */
export class ErrorBoundary extends Component<
	ErrorBoundaryProps,
	ErrorBoundaryState
> {
	constructor(props: ErrorBoundaryProps) {
		super(props);
		this.state = {
			hasError: false,
			error: null,
			errorInfo: null,
		};
	}

	static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
		// Update state so the next render will show the fallback UI
		return { hasError: true, error };
	}

	componentDidCatch(error: Error, errorInfo: ErrorInfo) {
		// Log error details
		console.error("ErrorBoundary caught an error:", error, errorInfo);

		// Update state with error details
		this.setState({
			error,
			errorInfo,
		});

		// Call optional error handler
		this.props.onError?.(error, errorInfo);
	}

	componentDidUpdate(prevProps: ErrorBoundaryProps) {
		// Reset error boundary when resetKeys change
		if (this.state.hasError && prevProps.resetKeys !== this.props.resetKeys) {
			this.handleReset();
		}
	}

	handleReset = () => {
		this.setState({
			hasError: false,
			error: null,
			errorInfo: null,
		});
	};

	render() {
		if (this.state.hasError) {
			// Custom fallback UI
			if (this.props.fallback) {
				return this.props.fallback;
			}

			// Default error UI
			return (
				<div className="flex items-center justify-center min-h-screen p-4">
					<Card className="max-w-lg w-full p-6">
						<div className="flex flex-col items-center text-center space-y-4">
							<div className="rounded-full bg-destructive/10 p-3">
								<AlertCircle className="h-8 w-8 text-destructive" />
							</div>

							<div className="space-y-2">
								<h2 className="text-2xl font-bold">Something went wrong</h2>
								<p className="text-muted-foreground">
									An unexpected error occurred. Please try again.
								</p>
							</div>

							{this.state.error && (
								<details className="w-full text-left">
									<summary className="cursor-pointer text-sm font-medium text-muted-foreground hover:text-foreground">
										Error details
									</summary>
									<div className="mt-2 p-4 bg-muted rounded-md">
										<p className="text-sm font-mono text-destructive">
											{this.state.error.toString()}
										</p>
										{this.state.errorInfo && (
											<pre className="mt-2 text-xs overflow-auto max-h-48">
												{this.state.errorInfo.componentStack}
											</pre>
										)}
									</div>
								</details>
							)}

							<Button
								onClick={this.handleReset}
								className="w-full sm:w-auto"
								variant="default"
							>
								<RefreshCw className="h-4 w-4 mr-2" />
								Try again
							</Button>
						</div>
					</Card>
				</div>
			);
		}

		return this.props.children;
	}
}

/**
 * Hook-based error boundary wrapper for functional components
 * Usage: <ErrorBoundaryWrapper><YourComponent /></ErrorBoundaryWrapper>
 */
export function ErrorBoundaryWrapper({
	children,
	onError,
}: {
	children: ReactNode;
	onError?: (error: Error, errorInfo: ErrorInfo) => void;
}) {
	return <ErrorBoundary onError={onError}>{children}</ErrorBoundary>;
}

/**
 * Simple inline error display component
 * Use for displaying errors without full page replacement
 */
export function InlineError({
	error,
	onRetry,
}: {
	error: Error | string;
	onRetry?: () => void;
}) {
	const errorMessage = typeof error === "string" ? error : error.message;

	return (
		<div className="flex items-center justify-center p-8">
			<Card className="max-w-md w-full p-4">
				<div className="flex flex-col items-center text-center space-y-3">
					<AlertCircle className="h-6 w-6 text-destructive" />
					<div>
						<p className="font-medium">Error</p>
						<p className="text-sm text-muted-foreground mt-1">{errorMessage}</p>
					</div>
					{onRetry && (
						<Button onClick={onRetry} variant="outline" size="sm">
							<RefreshCw className="h-3 w-3 mr-2" />
							Retry
						</Button>
					)}
				</div>
			</Card>
		</div>
	);
}
