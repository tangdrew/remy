import type { Habit } from '@remy/core/types/habit'
import { mutators } from '@remy/hub/db/zero-mutators'
import { Link, useNavigate } from '@tanstack/react-router'
import { Edit, Trash2 } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { zero } from '@/components/providers/zero-provider'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useHabitEntries, useHabitEntryByDate } from '@/hooks/use-habits'
import { HabitCalendar } from './HabitCalendar'
import { HabitContributionChart } from './HabitContributionChart'

interface HabitDetailProps {
  habit: Habit
}

export function HabitDetail({ habit }: HabitDetailProps) {
  const navigate = useNavigate()
  const [isDeleting, setIsDeleting] = useState(false)
  const [entryDate, setEntryDate] = useState(() => new Date().toISOString().split('T')[0])
  const entry = useHabitEntryByDate(habit.id, entryDate)
  const allEntries = useHabitEntries(habit.id)
  const [entryCompleted, setEntryCompleted] = useState(false)
  const [entryValue, setEntryValue] = useState<number | ''>('')
  const [entryNotes, setEntryNotes] = useState('')
  const [isSavingEntry, setIsSavingEntry] = useState(false)

  const entryDateId = useId()
  const entryValueId = useId()
  const entryCompletedId = useId()
  const entryNotesId = useId()

  useEffect(() => {
    if (habit.trackingType === 'numeric') {
      setEntryValue(entry?.value ?? '')
      setEntryCompleted(entry?.completed ?? false)
    } else {
      setEntryCompleted(entry?.completed ?? false)
      setEntryValue('')
    }
    setEntryNotes(entry?.notes ?? '')
  }, [entry, habit.trackingType])

  const handleDelete = async () => {
    if (!confirm(`Delete habit "${habit.name}"? This will also delete all entries.`)) {
      return
    }

    setIsDeleting(true)
    try {
      const mutateRequest = mutators.habits.delete({ id: habit.id })
      await zero.mutate(mutateRequest)
      navigate({ to: '/habits' })
    } catch (error) {
      console.error('Failed to delete habit:', error)
      setIsDeleting(false)
    }
  }

  const handleSaveEntry = async () => {
    if (habit.trackingType === 'numeric' && entryValue === '') {
      alert('Enter a value to log this habit.')
      return
    }

    setIsSavingEntry(true)
    try {
      const value = habit.trackingType === 'numeric' ? Number(entryValue) : undefined
      const completed =
        habit.trackingType === 'numeric'
          ? habit.targetValue && value !== undefined
            ? value >= habit.targetValue
            : value !== undefined && value > 0
          : entryCompleted

      // Generate deterministic entry ID
      const id = `entry_${habit.id}_${entryDate}`.replace(/-/g, '')
      const timestamp = Date.now()

      const mutateRequest = mutators.habitEntries.upsert({
        id,
        habit_id: habit.id,
        date: entryDate,
        completed,
        value,
        notes: entryNotes || undefined,
        timestamp,
      })

      await zero.mutate(mutateRequest)
    } catch (error) {
      console.error('Failed to save habit entry:', error)
    } finally {
      setIsSavingEntry(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <Card className="p-6 shadow-sm">
        <div className="flex items-start justify-between mb-4">
          <div className="flex-1">
            <h2 className="text-xl font-semibold mb-2">{habit.name}</h2>
            {habit.description && <p className="text-muted-foreground">{habit.description}</p>}
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link to="/habits/$id/edit" params={{ id: habit.id }}>
                <Edit className="w-4 h-4 mr-2" />
                Edit
              </Link>
            </Button>
            <Button variant="outline" size="sm" onClick={handleDelete} disabled={isDeleting}>
              <Trash2 className="w-4 h-4 mr-2" />
              Delete
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <span className="text-muted-foreground">Frequency:</span>
            <p className="font-medium">
              {habit.frequency.type === 'daily'
                ? 'Daily'
                : `${habit.frequency.count}x per ${habit.frequency.period}`}
            </p>
          </div>
          <div>
            <span className="text-muted-foreground">Tracking:</span>
            <p className="font-medium capitalize">{habit.trackingType}</p>
          </div>
          {habit.trackingType === 'numeric' && habit.targetValue && (
            <div>
              <span className="text-muted-foreground">Target:</span>
              <p className="font-medium">
                {habit.targetValue} {habit.unit || 'units'}
              </p>
            </div>
          )}
        </div>
      </Card>

      <Card className="p-6 shadow-sm">
        <h3 className="text-lg font-semibold mb-4">Log Entry</h3>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor={entryDateId}>Date</Label>
            <Input
              id={entryDateId}
              type="date"
              value={entryDate}
              onChange={(event) => setEntryDate(event.target.value)}
            />
          </div>
          {habit.trackingType === 'numeric' ? (
            <div className="flex flex-col gap-2">
              <Label htmlFor={entryValueId}>Value</Label>
              <Input
                id={entryValueId}
                type="number"
                step="0.1"
                value={entryValue}
                onChange={(event) =>
                  setEntryValue(event.target.value === '' ? '' : Number(event.target.value))
                }
                placeholder={habit.targetValue?.toString() ?? '0'}
              />
              {habit.unit && <p className="text-xs text-muted-foreground">Unit: {habit.unit}</p>}
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <Label htmlFor={entryCompletedId}>Completed</Label>
              <Button
                id={entryCompletedId}
                variant={entryCompleted ? 'default' : 'outline'}
                onClick={() => setEntryCompleted((prev) => !prev)}
                className="w-full justify-start"
              >
                {entryCompleted ? 'Completed' : 'Not completed'}
              </Button>
            </div>
          )}
          <div className="flex flex-col gap-2 md:col-span-2">
            <Label htmlFor={entryNotesId}>Notes</Label>
            <Textarea
              id={entryNotesId}
              rows={3}
              value={entryNotes}
              onChange={(event) => setEntryNotes(event.target.value)}
              placeholder="Optional notes"
            />
          </div>
        </div>
        <div className="flex justify-end mt-4">
          <Button onClick={handleSaveEntry} disabled={isSavingEntry}>
            {isSavingEntry ? 'Saving...' : 'Save Entry'}
          </Button>
        </div>
      </Card>

      <Card className="p-6 shadow-sm">
        <h3 className="text-lg font-semibold mb-4">Progress Over Time</h3>
        <HabitContributionChart
          habit={habit}
          entries={allEntries}
          onDateClick={(date) => setEntryDate(date)}
        />
      </Card>

      <Card className="p-6 shadow-sm">
        <h3 className="text-lg font-semibold mb-4">Monthly View</h3>
        <HabitCalendar habit={habit} />
      </Card>
    </div>
  )
}
