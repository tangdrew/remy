import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { TaskStatus } from '@remy/core'
import type { Task } from '@remy/core/types/task'
import { GripVertical } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { TaskItem } from './TaskItem'

interface TaskListProps {
  tasks: Task[]
  onTaskClick?: (task: Task) => void
  onTaskUpdate?: (taskId: string, updates: Partial<Task>) => Promise<void>
  onTaskReorder?: (
    taskId: string,
    afterTaskId?: string | null,
    beforeTaskId?: string | null
  ) => Promise<void>
  emptyMessage?: string
  groupBy?: 'none' | 'status' | 'quadrant'
  /** Show created date on each task item */
  showCreatedDate?: boolean
  /** Show completed date on each task item */
  showCompletedDate?: boolean
  /** Enable drag-and-drop reordering (for manual sort mode) */
  sortable?: boolean
}

interface SortableTaskItemProps {
  task: Task
  onTaskClick?: (task: Task) => void
  onToggle: (task: Task) => void
  showCreatedDate: boolean
  showCompletedDate: boolean
  isDragging: boolean
}

function SortableTaskItem({
  task,
  onTaskClick,
  onToggle,
  showCreatedDate,
  showCompletedDate,
  isDragging,
}: SortableTaskItemProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging: isCurrentlyDragging,
  } = useSortable({ id: task.id })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        'flex items-center gap-1 group/sortable',
        isCurrentlyDragging && 'opacity-50 z-50'
      )}
    >
      {/* Drag handle */}
      <button
        type="button"
        className={cn(
          'flex items-center justify-center w-6 h-6 rounded',
          'text-muted-foreground/30 hover:text-muted-foreground',
          'opacity-0 group-hover/sortable:opacity-100 focus:opacity-100',
          'transition-opacity cursor-grab active:cursor-grabbing',
          'touch-none select-none'
        )}
        {...attributes}
        {...listeners}
      >
        <GripVertical className="w-4 h-4" />
      </button>

      <div className="flex-1 min-w-0">
        <TaskItem
          task={task}
          onClick={onTaskClick}
          onToggle={onToggle}
          showCreatedDate={showCreatedDate}
          showCompletedDate={showCompletedDate}
        />
      </div>
    </div>
  )
}

export function TaskList({
  tasks,
  onTaskClick,
  onTaskUpdate,
  onTaskReorder,
  emptyMessage = 'No tasks to display',
  groupBy = 'none',
  showCreatedDate = false,
  showCompletedDate = false,
  sortable = false,
}: TaskListProps) {
  // Local state for optimistic updates during drag-and-drop
  const [localTasks, setLocalTasks] = useState<Task[]>(tasks)
  const pendingReorderRef = useRef<string | null>(null)

  // Sync local state with incoming props (but not during pending reorder)
  useEffect(() => {
    if (!pendingReorderRef.current) {
      setLocalTasks(tasks)
    }
  }, [tasks])

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8, // 8px movement required before drag starts
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  )

  const handleToggle = async (task: Task) => {
    const newStatus: TaskStatus = task.status === 'done' ? 'todo' : 'done'

    try {
      if (onTaskUpdate) {
        await onTaskUpdate(task.id, { status: newStatus })
      }
    } catch (err) {
      console.error('Failed to update task status:', err)
    }
  }

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event

    if (!over || active.id === over.id) {
      return
    }

    const activeIndex = localTasks.findIndex((t) => t.id === active.id)
    const overIndex = localTasks.findIndex((t) => t.id === over.id)

    if (activeIndex === -1 || overIndex === -1) {
      return
    }

    // Store original order for potential revert
    const originalTasks = [...localTasks]
    const taskId = String(active.id)

    // Optimistically update local state
    pendingReorderRef.current = taskId
    const newTasks = arrayMove(localTasks, activeIndex, overIndex)
    setLocalTasks(newTasks)

    // Determine the new position for API call
    // Use the original array to find the correct adjacent task IDs
    const isMovingDown = activeIndex < overIndex

    try {
      let afterTaskId: string | null = null
      let beforeTaskId: string | null = null

      if (isMovingDown) {
        // Moving down: place after the target task (which was at overIndex before move)
        afterTaskId = originalTasks[overIndex].id
        if (overIndex < originalTasks.length - 1) {
          beforeTaskId = originalTasks[overIndex + 1].id
        }
      } else {
        // Moving up: place before the target task
        beforeTaskId = originalTasks[overIndex].id
        if (overIndex > 0) {
          afterTaskId = originalTasks[overIndex - 1].id
        }
      }

      if (onTaskReorder) {
        await onTaskReorder(taskId, afterTaskId, beforeTaskId)
      }

      // Clear pending flag after a short delay to allow SSE update to arrive
      setTimeout(() => {
        pendingReorderRef.current = null
      }, 500)
    } catch (err) {
      console.error('Failed to reorder task:', err)
      // Revert to original order on error
      setLocalTasks(originalTasks)
      pendingReorderRef.current = null
    }
  }

  // Use localTasks for rendering in sortable mode
  const displayTasks = sortable ? localTasks : tasks

  if (displayTasks.length === 0) {
    return (
      <div className="flex items-center justify-center py-20 opacity-50 select-none">
        <p className="text-muted-foreground text-sm">{emptyMessage}</p>
      </div>
    )
  }

  // Non-sortable list (default)
  if (!sortable) {
    return (
      <div className="flex flex-col gap-0.5">
        {displayTasks.map((task) => (
          <TaskItem
            key={task.id}
            task={task}
            onClick={onTaskClick}
            onToggle={handleToggle}
            showCreatedDate={showCreatedDate}
            showCompletedDate={showCompletedDate}
          />
        ))}
      </div>
    )
  }

  // Sortable list with drag-and-drop
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={displayTasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
        <div className="flex flex-col gap-0.5">
          {displayTasks.map((task) => (
            <SortableTaskItem
              key={task.id}
              task={task}
              onTaskClick={onTaskClick}
              onToggle={handleToggle}
              showCreatedDate={showCreatedDate}
              showCompletedDate={showCompletedDate}
              isDragging={false}
            />
          ))}
        </div>
      </SortableContext>
    </DndContext>
  )
}
