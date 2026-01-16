/**
 * useTaskSelection - Hook for managing multi-select state in task lists
 *
 * Features:
 * - Toggle individual task selection
 * - Shift+click for range selection
 * - Select all / clear all
 * - Track last clicked index for range selection
 */

import { useCallback, useState } from "react";

interface UseTaskSelectionOptions {
	taskIds: string[];
}

export function useTaskSelection({ taskIds }: UseTaskSelectionOptions) {
	const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
	const [lastClickedIndex, setLastClickedIndex] = useState<number | null>(null);

	const toggleSelection = useCallback(
		(taskId: string, shiftKey = false) => {
			const currentIndex = taskIds.indexOf(taskId);

			setSelectedIds((prev) => {
				const next = new Set(prev);

				// Shift+click for range selection
				if (shiftKey && lastClickedIndex !== null && currentIndex !== -1) {
					const start = Math.min(lastClickedIndex, currentIndex);
					const end = Math.max(lastClickedIndex, currentIndex);

					for (let i = start; i <= end; i++) {
						next.add(taskIds[i]);
					}
				} else {
					// Toggle single selection
					if (next.has(taskId)) {
						next.delete(taskId);
					} else {
						next.add(taskId);
					}
				}

				return next;
			});

			setLastClickedIndex(currentIndex);
		},
		[taskIds, lastClickedIndex],
	);

	const selectAll = useCallback(() => {
		setSelectedIds(new Set(taskIds));
	}, [taskIds]);

	const clearSelection = useCallback(() => {
		setSelectedIds(new Set());
		setLastClickedIndex(null);
	}, []);

	const isSelected = useCallback(
		(taskId: string) => selectedIds.has(taskId),
		[selectedIds],
	);

	// Remove any selected IDs that are no longer in the task list
	const validSelectedIds = new Set(
		[...selectedIds].filter((id) => taskIds.includes(id)),
	);
	if (validSelectedIds.size !== selectedIds.size) {
		setSelectedIds(validSelectedIds);
	}

	return {
		selectedIds: validSelectedIds,
		selectedCount: validSelectedIds.size,
		toggleSelection,
		selectAll,
		clearSelection,
		isSelected,
		isAllSelected:
			validSelectedIds.size === taskIds.length && taskIds.length > 0,
	};
}
