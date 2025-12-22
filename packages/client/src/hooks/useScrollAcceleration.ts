/**
 * useScrollAcceleration Hook
 *
 * Provides momentum-based scrolling for smooth keyboard navigation (macOS-style).
 * Tracks scroll velocity based on repeated key presses with acceleration/deceleration.
 */

import { useCallback, useEffect, useRef, useState } from "react";

export interface ScrollAccelerationOptions {
  /**
   * Base scroll amount (lines) for a single key press
   * @default 1
   */
  baseAmount?: number;

  /**
   * Maximum scroll amount (lines) when fully accelerated
   * @default 10
   */
  maxAmount?: number;

  /**
   * Time window (ms) for detecting repeated presses
   * @default 500
   */
  repeatWindow?: number;

  /**
   * Acceleration factor per repeated press
   * @default 1.2
   */
  accelerationFactor?: number;
}

export interface ScrollAcceleration {
  /**
   * Current scroll delta (lines to scroll)
   */
  scrollDelta: number;

  /**
   * Call when a scroll key is pressed
   * Returns the scroll amount to use
   */
  onScrollInput: () => number;

  /**
   * Reset velocity to 0 (e.g., when switching directions)
   */
  resetVelocity: () => void;
}

/**
 * Hook for momentum-based scrolling with acceleration
 *
 * @example
 * const { scrollDelta, onScrollInput, resetVelocity } = useScrollAcceleration();
 *
 * // When user presses scroll key:
 * const scrollAmount = onScrollInput();
 * scrollBy(scrollAmount);
 */
export function useScrollAcceleration(
  options: ScrollAccelerationOptions = {},
): ScrollAcceleration {
  const {
    baseAmount = 1,
    maxAmount = 10,
    repeatWindow = 500,
    accelerationFactor = 1.2,
  } = options;

  const [scrollDelta, setScrollDelta] = useState(baseAmount);
  const lastPressTime = useRef<number>(0);
  const consecutivePresses = useRef<number>(0);
  const decayTimer = useRef<NodeJS.Timeout | null>(null);

  /**
   * Clear decay timer
   */
  const clearDecayTimer = useCallback(() => {
    if (decayTimer.current) {
      clearTimeout(decayTimer.current);
      decayTimer.current = null;
    }
  }, []);

  /**
   * Start deceleration after key release
   */
  const startDeceleration = useCallback(() => {
    clearDecayTimer();

    decayTimer.current = setTimeout(() => {
      // Reset after no input for repeatWindow
      consecutivePresses.current = 0;
      setScrollDelta(baseAmount);
    }, repeatWindow);
  }, [clearDecayTimer, repeatWindow, baseAmount]);

  /**
   * Handle scroll input (key press)
   */
  const onScrollInput = useCallback(() => {
    const now = Date.now();
    const timeSinceLastPress = now - lastPressTime.current;

    // Check if this is a repeated press within the window
    if (timeSinceLastPress < repeatWindow) {
      consecutivePresses.current += 1;
    } else {
      // Too long since last press, reset
      consecutivePresses.current = 1;
    }

    lastPressTime.current = now;

    // Calculate scroll amount with acceleration
    // Formula: baseAmount * (accelerationFactor ^ consecutivePresses)
    const acceleratedAmount =
      baseAmount * Math.pow(accelerationFactor, consecutivePresses.current - 1);

    // Clamp to maxAmount
    const clampedAmount = Math.min(acceleratedAmount, maxAmount);

    setScrollDelta(clampedAmount);

    // Start deceleration timer
    startDeceleration();

    return Math.round(clampedAmount);
  }, [
    baseAmount,
    maxAmount,
    repeatWindow,
    accelerationFactor,
    startDeceleration,
  ]);

  /**
   * Reset velocity (e.g., when changing direction)
   */
  const resetVelocity = useCallback(() => {
    clearDecayTimer();
    consecutivePresses.current = 0;
    lastPressTime.current = 0;
    setScrollDelta(baseAmount);
  }, [clearDecayTimer, baseAmount]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      clearDecayTimer();
    };
  }, [clearDecayTimer]);

  return {
    scrollDelta,
    onScrollInput,
    resetVelocity,
  };
}
