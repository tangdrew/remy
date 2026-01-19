/**
 * Results Panel Context
 *
 * Provides global state management for the results panel.
 * Allows any component to select a tool result for detailed viewing.
 *
 * Usage:
 * 1. Wrap app with <ResultsPanelProvider>
 * 2. Use useResultsPanel() hook to access state and actions
 * 3. Call selectResult() to open panel with a specific tool result
 */

import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useState,
} from "react";

export interface ResultsPanelState {
	/** Currently selected tool result, or null if none */
	selectedResult: {
		toolName: string;
		args: unknown;
		result: unknown;
		error?: unknown;
	} | null;
	/** Whether the panel is pinned (stays open when selecting new results) */
	isPinned: boolean;
	/** Whether the panel is currently open */
	isOpen: boolean;
}

export interface ResultsPanelActions {
	/** Select a tool result to display in the panel */
	selectResult: (result: ResultsPanelState["selectedResult"]) => void;
	/** Pin the panel (stays open when selecting new results) */
	pinPanel: () => void;
	/** Unpin the panel */
	unpinPanel: () => void;
	/** Close the panel */
	closePanel: () => void;
}

type ResultsPanelContextValue = ResultsPanelState & ResultsPanelActions;

const ResultsPanelContext = createContext<ResultsPanelContextValue | null>(
	null,
);

interface ResultsPanelProviderProps {
	children: ReactNode;
}

export function ResultsPanelProvider({ children }: ResultsPanelProviderProps) {
	const [state, setState] = useState<ResultsPanelState>({
		selectedResult: null,
		isPinned: false,
		isOpen: false,
	});

	const selectResult = useCallback(
		(result: ResultsPanelState["selectedResult"]) => {
			setState((prev) => ({
				...prev,
				selectedResult: result,
				isOpen: true,
			}));
		},
		[],
	);

	const pinPanel = useCallback(() => {
		setState((prev) => ({
			...prev,
			isPinned: true,
		}));
	}, []);

	const unpinPanel = useCallback(() => {
		setState((prev) => ({
			...prev,
			isPinned: false,
		}));
	}, []);

	const closePanel = useCallback(() => {
		setState((prev) => ({
			...prev,
			isOpen: false,
			// Clear selection when closing if not pinned
			selectedResult: prev.isPinned ? prev.selectedResult : null,
		}));
	}, []);

	const value: ResultsPanelContextValue = {
		...state,
		selectResult,
		pinPanel,
		unpinPanel,
		closePanel,
	};

	return (
		<ResultsPanelContext.Provider value={value}>
			{children}
		</ResultsPanelContext.Provider>
	);
}

/**
 * Hook to access results panel state and actions
 * Must be used within a ResultsPanelProvider
 */
export function useResultsPanel() {
	const context = useContext(ResultsPanelContext);
	if (!context) {
		throw new Error(
			"useResultsPanel must be used within a ResultsPanelProvider",
		);
	}
	return context;
}

/**
 * Safe hook that returns null if outside provider
 * Use this in components that may render outside the provider
 */
export function useResultsPanelSafe() {
	return useContext(ResultsPanelContext);
}
