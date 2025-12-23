import { toast as sonnerToast } from "sonner";

/**
 * Toast notification utilities using sonner
 * Provides consistent error handling and user feedback
 */

export const toast = {
	/**
	 * Show a success message
	 */
	success: (message: string, description?: string) => {
		sonnerToast.success(message, {
			description,
		});
	},

	/**
	 * Show an error message
	 */
	error: (message: string, description?: string) => {
		sonnerToast.error(message, {
			description,
		});
	},

	/**
	 * Show an info message
	 */
	info: (message: string, description?: string) => {
		sonnerToast.info(message, {
			description,
		});
	},

	/**
	 * Show a warning message
	 */
	warning: (message: string, description?: string) => {
		sonnerToast.warning(message, {
			description,
		});
	},

	/**
	 * Show a loading message with promise handling
	 */
	promise: <T>(
		promise: Promise<T>,
		{
			loading,
			success,
			error,
		}: {
			loading: string;
			success: string | ((data: T) => string);
			error: string | ((error: unknown) => string);
		},
	) => {
		return sonnerToast.promise(promise, {
			loading,
			success,
			error,
		});
	},

	/**
	 * Show a generic message
	 */
	message: (message: string, description?: string) => {
		sonnerToast(message, {
			description,
		});
	},
};

/**
 * Utility to handle async operations with toast notifications
 */
export async function withToast<T>(
	promise: Promise<T>,
	{
		loading = "Loading...",
		success = "Success!",
		error = "Something went wrong",
	}: {
		loading?: string;
		success?: string | ((data: T) => string);
		error?: string | ((error: unknown) => string);
	} = {},
): Promise<T> {
	toast.promise(promise, { loading, success, error });
	return promise;
}

/**
 * Utility to catch and display errors
 */
export function handleError(
	error: unknown,
	fallbackMessage = "An error occurred",
) {
	const message = error instanceof Error ? error.message : fallbackMessage;
	toast.error("Error", message);
	console.error(error);
}
