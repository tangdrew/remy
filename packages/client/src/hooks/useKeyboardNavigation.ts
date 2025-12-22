/**
 * useKeyboardNavigation Hook
 *
 * Provides vim-style keyboard navigation for scrollable lists.
 * Supports acceleration, page scrolling, and boundary navigation.
 */

import { useCallback, useState } from "react";
import { useScrollAcceleration } from "./useScrollAcceleration";

export interface KeyboardNavigationOptions {
  /**
   * Total number of items in the list
   */
  itemCount: number;

  /**
   * Number of items visible per page
   * @default 10
   */
  pageSize?: number;

  /**
   * Enable scroll acceleration
   * @default true
   */
  enableAcceleration?: boolean;

  /**
   * Callback when current index changes
   */
  onIndexChange?: (index: number) => void;
}

export interface KeyboardNavigation {
  /**
   * Current selected index
   */
  currentIndex: number;

  /**
   * Scroll to a specific index
   */
  scrollToIndex: (index: number) => void;

  /**
   * Scroll by a delta amount
   */
  scrollBy: (delta: number) => void;

  /**
   * Scroll to top (first item)
   */
  scrollToTop: () => void;

  /**
   * Scroll to bottom (last item)
   */
  scrollToBottom: () => void;

  /**
   * Scroll down by one item (with acceleration)
   */
  scrollDown: () => void;

  /**
   * Scroll up by one item (with acceleration)
   */
  scrollUp: () => void;

  /**
   * Scroll down by page
   */
  pageDown: () => void;

  /**
   * Scroll up by page
   */
  pageUp: () => void;

  /**
   * Scroll down by half page (vim Ctrl+d)
   */
  halfPageDown: () => void;

  /**
   * Scroll up by half page (vim Ctrl+u)
   */
  halfPageUp: () => void;

  /**
   * Reset scroll position and acceleration
   */
  reset: () => void;
}

/**
 * Hook for vim-style keyboard navigation with acceleration
 *
 * @example
 * const nav = useKeyboardNavigation({
 *   itemCount: threads.length,
 *   pageSize: 10,
 *   onIndexChange: (index) => selectThread(threads[index].id)
 * });
 *
 * // In keyboard handler:
 * if (key.name === 'j') nav.scrollDown();
 * if (key.name === 'k') nav.scrollUp();
 * if (key.name === 'g') nav.scrollToTop();
 * if (key.name === 'G') nav.scrollToBottom();
 */
export function useKeyboardNavigation(
  options: KeyboardNavigationOptions,
): KeyboardNavigation {
  const {
    itemCount,
    pageSize = 10,
    enableAcceleration = true,
    onIndexChange,
  } = options;

  const [currentIndex, setCurrentIndex] = useState(0);
  const [lastDirection, setLastDirection] = useState<"up" | "down" | null>(
    null,
  );

  const { onScrollInput, resetVelocity } = useScrollAcceleration({
    baseAmount: 1,
    maxAmount: 5,
    repeatWindow: 500,
    accelerationFactor: 1.3,
  });

  /**
   * Clamp index to valid range [0, itemCount-1]
   */
  const clampIndex = useCallback(
    (index: number): number => {
      if (itemCount === 0) return 0;
      return Math.max(0, Math.min(index, itemCount - 1));
    },
    [itemCount],
  );

  /**
   * Update current index with clamping and callback
   */
  const updateIndex = useCallback(
    (newIndex: number) => {
      const clamped = clampIndex(newIndex);
      setCurrentIndex(clamped);
      onIndexChange?.(clamped);
    },
    [clampIndex, onIndexChange],
  );

  /**
   * Scroll to specific index
   */
  const scrollToIndex = useCallback(
    (index: number) => {
      updateIndex(index);
      resetVelocity();
      setLastDirection(null);
    },
    [updateIndex, resetVelocity],
  );

  /**
   * Scroll by delta amount
   */
  const scrollBy = useCallback(
    (delta: number) => {
      updateIndex(currentIndex + delta);
    },
    [currentIndex, updateIndex],
  );

  /**
   * Scroll to top (g in vim)
   */
  const scrollToTop = useCallback(() => {
    scrollToIndex(0);
  }, [scrollToIndex]);

  /**
   * Scroll to bottom (G in vim)
   */
  const scrollToBottom = useCallback(() => {
    scrollToIndex(itemCount - 1);
  }, [scrollToIndex, itemCount]);

  /**
   * Scroll down by one (j in vim)
   */
  const scrollDown = useCallback(() => {
    // Reset acceleration if changing direction
    if (lastDirection !== "down") {
      resetVelocity();
      setLastDirection("down");
    }

    const delta = enableAcceleration ? onScrollInput() : 1;
    updateIndex(currentIndex + delta);
  }, [
    currentIndex,
    enableAcceleration,
    lastDirection,
    onScrollInput,
    resetVelocity,
    updateIndex,
  ]);

  /**
   * Scroll up by one (k in vim)
   */
  const scrollUp = useCallback(() => {
    // Reset acceleration if changing direction
    if (lastDirection !== "up") {
      resetVelocity();
      setLastDirection("up");
    }

    const delta = enableAcceleration ? onScrollInput() : 1;
    updateIndex(currentIndex - delta);
  }, [
    currentIndex,
    enableAcceleration,
    lastDirection,
    onScrollInput,
    resetVelocity,
    updateIndex,
  ]);

  /**
   * Scroll down by page (Page Down)
   */
  const pageDown = useCallback(() => {
    resetVelocity();
    setLastDirection(null);
    updateIndex(currentIndex + pageSize);
  }, [currentIndex, pageSize, resetVelocity, updateIndex]);

  /**
   * Scroll up by page (Page Up)
   */
  const pageUp = useCallback(() => {
    resetVelocity();
    setLastDirection(null);
    updateIndex(currentIndex - pageSize);
  }, [currentIndex, pageSize, resetVelocity, updateIndex]);

  /**
   * Scroll down by half page (Ctrl+d in vim)
   */
  const halfPageDown = useCallback(() => {
    resetVelocity();
    setLastDirection(null);
    const halfPage = Math.floor(pageSize / 2);
    updateIndex(currentIndex + halfPage);
  }, [currentIndex, pageSize, resetVelocity, updateIndex]);

  /**
   * Scroll up by half page (Ctrl+u in vim)
   */
  const halfPageUp = useCallback(() => {
    resetVelocity();
    setLastDirection(null);
    const halfPage = Math.floor(pageSize / 2);
    updateIndex(currentIndex - halfPage);
  }, [currentIndex, pageSize, resetVelocity, updateIndex]);

  /**
   * Reset scroll position
   */
  const reset = useCallback(() => {
    setCurrentIndex(0);
    resetVelocity();
    setLastDirection(null);
  }, [resetVelocity]);

  return {
    currentIndex,
    scrollToIndex,
    scrollBy,
    scrollToTop,
    scrollToBottom,
    scrollDown,
    scrollUp,
    pageDown,
    pageUp,
    halfPageDown,
    halfPageUp,
    reset,
  };
}
