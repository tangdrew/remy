/**
 * useCommand hook
 * Manages command palette state and recent commands
 */

import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface CommandStore {
  open: boolean
  setOpen: (open: boolean | ((prev: boolean) => boolean)) => void
  recentCommands: string[]
  addRecentCommand: (commandId: string) => void
  clearRecentCommands: () => void
}

/**
 * Command palette state store
 * Uses zustand with localStorage persistence for recent commands
 */
const useCommandStore = create<CommandStore>()(
  persist(
    (set) => ({
      open: false,
      setOpen: (open) =>
        set((state) => ({
          open: typeof open === 'function' ? open(state.open) : open,
        })),
      recentCommands: [],
      addRecentCommand: (commandId) =>
        set((state) => {
          // Remove if already exists to move to front
          const filtered = state.recentCommands.filter((id) => id !== commandId)
          // Add to front and keep max 5 recent commands
          return {
            recentCommands: [commandId, ...filtered].slice(0, 5),
          }
        }),
      clearRecentCommands: () => set({ recentCommands: [] }),
    }),
    {
      name: 'command-palette-storage',
      partialize: (state) => ({ recentCommands: state.recentCommands }),
    }
  )
)

/**
 * useCommand - Hook to access command palette state
 *
 * @example
 * ```tsx
 * const { open, setOpen, recentCommands } = useCommand()
 * setOpen(true) // Open command palette
 * ```
 */
export function useCommand() {
  return useCommandStore()
}
