import type { TaskStatus } from '@remy/core'
import type { Task } from '@remy/core/types/task'
import { Calendar, Flag, FolderOpen, Tag, Trash2 } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'

interface TaskDetailModalProps {
  task: Task | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onTaskUpdate?: (taskId: string, updates: Partial<Task>) => Promise<void>
  onTaskDelete?: (taskId: string) => Promise<void>
}

const STATUS_OPTIONS: { value: TaskStatus; label: string }[] = [
  { value: 'inbox', label: 'Inbox' },
  { value: 'todo', label: 'To Do' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'done', label: 'Done' },
  { value: 'cancelled', label: 'Cancelled' },
]

const PRIORITY_OPTIONS = [
  { value: '0', label: 'None' },
  { value: '1', label: 'Low' },
  { value: '2', label: 'Medium' },
  { value: '3', label: 'High' },
]

export function TaskDetailModal({
  task,
  open,
  onOpenChange,
  onTaskUpdate,
  onTaskDelete,
}: TaskDetailModalProps) {
  const id = useId()
  const titleId = `${id}-title`
  const descriptionId = `${id}-description`
  const dueAtId = `${id}-dueAt`
  const projectId = `${id}-project`
  const tagsId = `${id}-tags`

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [status, setStatus] = useState<TaskStatus>('inbox')
  const [priority, setPriority] = useState('0')
  const [dueAt, setDueAt] = useState('')
  const [project, setProject] = useState('')
  const [tags, setTags] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)

  // Reset form when task changes
  useEffect(() => {
    if (task) {
      setTitle(task.title)
      setDescription(task.description || '')
      setStatus(task.status as TaskStatus)
      setPriority(String(task.priority))
      setDueAt(
        task.dueAt
          ? task.dueAt instanceof Date
            ? task.dueAt.toISOString().split('T')[0]
            : String(task.dueAt).split('T')[0]
          : ''
      )
      setProject(task.project || '')
      // Parse tags - handle both string (JSON) and array formats
      const parsedTags = Array.isArray(task.tags)
        ? task.tags
        : task.tags
          ? JSON.parse(task.tags as string)
          : []
      setTags(Array.isArray(parsedTags) ? parsedTags.join(', ') : '')
    }
  }, [task])

  const handleSave = async () => {
    if (!task || !onTaskUpdate) return

    setIsLoading(true)
    try {
      // Parse tags back to array
      const tagsArray = tags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)

      await onTaskUpdate(task.id, {
        title,
        description: description || undefined,
        status,
        priority: Number(priority),
        dueAt: dueAt ? new Date(dueAt) : null,
        project: project || null,
        tags: tagsArray.length > 0 ? tagsArray : undefined,
      })
      onOpenChange(false)
    } catch (err) {
      console.error('Failed to update task:', err)
      toast.error('Failed to update task', {
        description: 'Please try again or check the console for details.',
      })
    } finally {
      setIsLoading(false)
    }
  }

  const handleDelete = async () => {
    if (!task || !onTaskDelete) return

    if (!confirm('Are you sure you want to delete this task?')) {
      return
    }

    setIsDeleting(true)
    try {
      await onTaskDelete(task.id)
      onOpenChange(false)
    } catch (err) {
      console.error('Failed to delete task:', err)
      toast.error('Failed to delete task', {
        description: 'Please try again or check the console for details.',
      })
    } finally {
      setIsDeleting(false)
    }
  }

  const handleMarkComplete = async () => {
    if (!task || !onTaskUpdate) return

    setIsLoading(true)
    try {
      const newStatus: TaskStatus = task.status === 'done' ? 'todo' : 'done'
      await onTaskUpdate(task.id, { status: newStatus })
      onOpenChange(false)
    } catch (err) {
      console.error('Failed to update task status:', err)
    } finally {
      setIsLoading(false)
    }
  }

  if (!task) return null

  const isDone = status === 'done'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px] max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="text-lg font-semibold">Edit Task</DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-4 py-4 overflow-y-auto min-h-0">
          {/* Title */}
          <div className="flex flex-col gap-2">
            <Label htmlFor={titleId}>Title</Label>
            <Input
              id={titleId}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Task title"
            />
          </div>

          {/* Description */}
          <div className="flex flex-col gap-2">
            <Label htmlFor={descriptionId}>Description</Label>
            <Textarea
              id={descriptionId}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Add a description..."
              rows={3}
              className="max-h-[200px] overflow-y-auto resize-none"
            />
          </div>

          {/* Status and Priority row */}
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label>Status</Label>
              <Select value={status} onValueChange={(v) => setStatus(v as TaskStatus)}>
                <SelectTrigger>
                  <SelectValue placeholder="Select status" />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-2">
              <Label className="flex items-center gap-1.5">
                <Flag className="w-3.5 h-3.5" />
                Priority
              </Label>
              <Select value={priority} onValueChange={setPriority}>
                <SelectTrigger>
                  <SelectValue placeholder="Select priority" />
                </SelectTrigger>
                <SelectContent>
                  {PRIORITY_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Due Date */}
          <div className="flex flex-col gap-2">
            <Label htmlFor={dueAtId} className="flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5" />
              Due Date
            </Label>
            <Input
              id={dueAtId}
              type="date"
              value={dueAt}
              onChange={(e) => setDueAt(e.target.value)}
            />
          </div>

          {/* Project */}
          <div className="flex flex-col gap-2">
            <Label htmlFor={projectId} className="flex items-center gap-1.5">
              <FolderOpen className="w-3.5 h-3.5" />
              Project
            </Label>
            <Input
              id={projectId}
              value={project}
              onChange={(e) => setProject(e.target.value)}
              placeholder="Project name"
            />
          </div>

          {/* Tags */}
          <div className="flex flex-col gap-2">
            <Label htmlFor={tagsId} className="flex items-center gap-1.5">
              <Tag className="w-3.5 h-3.5" />
              Tags
            </Label>
            <Input
              id={tagsId}
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="tag1, tag2, tag3"
            />
            <p className="text-xs text-muted-foreground">Separate tags with commas</p>
          </div>
        </div>

        <DialogFooter className="flex-row justify-between sm:justify-between">
          <div className="flex gap-2">
            <Button
              variant="destructive"
              size="sm"
              onClick={handleDelete}
              disabled={isDeleting || isLoading || !onTaskDelete}
            >
              <Trash2 className="w-4 h-4 mr-1" />
              Delete
            </Button>
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleMarkComplete}
              disabled={isLoading || !onTaskUpdate}
            >
              {isDone ? 'Mark Incomplete' : 'Mark Complete'}
            </Button>
            <Button
              size="sm"
              onClick={handleSave}
              disabled={isLoading || !title.trim() || !onTaskUpdate}
            >
              {isLoading ? 'Saving...' : 'Save'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
