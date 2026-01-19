/**
 * Error Message Mapping
 *
 * Converts technical errors into user-friendly messages with retry guidance.
 */

export interface ErrorInfo {
	title: string;
	description: string;
	isRetryable: boolean;
}

/**
 * Get a friendly error message from an error object
 *
 * @param error - The error to parse (unknown type for safety)
 * @returns User-friendly error information
 */
export function getErrorMessage(error: unknown): ErrorInfo {
	const errorString =
		error instanceof Error ? error.message : String(error || "Unknown error");

	// File not found
	if (errorString.includes("ENOENT") || errorString.includes("not found")) {
		return {
			title: "File not found",
			description:
				"The requested file or directory does not exist. Check the path and try again.",
			isRetryable: false,
		};
	}

	// Permission denied
	if (errorString.includes("EACCES") || errorString.includes("permission")) {
		return {
			title: "Permission denied",
			description:
				"You don't have permission to access this resource. Check file permissions.",
			isRetryable: false,
		};
	}

	// Timeout
	if (errorString.includes("ETIMEDOUT") || errorString.includes("timeout")) {
		return {
			title: "Request timed out",
			description:
				"The operation took too long to complete. Try again or check your connection.",
			isRetryable: true,
		};
	}

	// Network errors
	if (
		errorString.includes("network") ||
		errorString.includes("ECONNREFUSED") ||
		errorString.includes("ENOTFOUND")
	) {
		return {
			title: "Network error",
			description:
				"Could not connect to the server. Check your internet connection and try again.",
			isRetryable: true,
		};
	}

	// Rate limiting
	if (
		errorString.includes("rate limit") ||
		errorString.includes("429") ||
		errorString.includes("too many requests")
	) {
		return {
			title: "Rate limited",
			description: "Too many requests. Please wait a moment and try again.",
			isRetryable: true,
		};
	}

	// Generic error
	return {
		title: "Operation failed",
		description:
			errorString || "An unexpected error occurred. Please try again.",
		isRetryable: true,
	};
}
