/**
 * useQuickCapture hook
 * Manages QuickCapture modal state
 */

import { create } from 'zustand'

interface QuickCaptureStore {
  open: boolean
  setOpen: (open: boolean) => void
}

/**
 * QuickCapture state store
 * Controls the visibility of the quick capture modal
 */
const useQuickCaptureStore = create<QuickCaptureStore>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}))

/**
 * useQuickCapture - Hook to access quick capture modal state
 *
 * @example
 * ```tsx
 * const { open, setOpen } = useQuickCapture()
 * setOpen(true) // Open quick capture modal
 * ```
 */
export function useQuickCapture() {
  return useQuickCaptureStore()
}
