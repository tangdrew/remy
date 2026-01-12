/**
 * WorkerEditModal component
 * Modal dialog for editing worker name
 */

import type { Worker } from '@remy/core'
import { useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'

interface WorkerEditModalProps {
  worker: Worker | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onSave: (name: string) => Promise<void>
}

export function WorkerEditModal({ worker, open, onOpenChange, onSave }: WorkerEditModalProps) {
  const [name, setName] = useState(worker?.name || '')
  const [saving, setSaving] = useState(false)

  // Update local state when worker changes
  if (worker && name !== (worker.name || '')) {
    setName(worker.name || '')
  }

  const handleSave = async () => {
    if (!worker) return

    setSaving(true)
    try {
      await onSave(name)
      onOpenChange(false)
    } catch (error) {
      console.error('Failed to save worker name:', error)
    } finally {
      setSaving(false)
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      handleSave()
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit Worker Name</DialogTitle>
          <DialogDescription>
            Change the display name for this worker. Leave empty to use the worker ID.
          </DialogDescription>
        </DialogHeader>

        <div className="py-4">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={worker?.id || 'Worker name'}
            disabled={saving}
            autoFocus
          />
        </div>

        <DialogFooter>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            disabled={saving}
            className="px-4 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="px-4 py-2 text-sm bg-primary text-primary-foreground rounded-md hover:bg-primary/90 transition-colors disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save'}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
