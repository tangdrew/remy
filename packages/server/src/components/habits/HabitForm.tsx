/**
 * HabitForm Component
 * Form for creating or editing a habit
 */

import type { Habit, HabitPeriod } from '@remy/core/types/habit'
import { useEffect, useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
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

interface HabitFormProps {
  habit?: Habit
  onSubmit: (data: HabitFormData) => Promise<void>
  onCancel?: () => void
  submitLabel?: string
}

export interface HabitFormData {
  name: string
  description?: string
  frequency: { type: 'daily' } | { type: 'times_per_period'; count: number; period: HabitPeriod }
  trackingType: 'boolean' | 'numeric'
  targetValue?: number
  unit?: string
  color?: string
  icon?: string
}

export function HabitForm({ habit, onSubmit, onCancel, submitLabel = 'Save' }: HabitFormProps) {
  const [name, setName] = useState(habit?.name ?? '')
  const [description, setDescription] = useState(habit?.description ?? '')
  const [frequencyType, setFrequencyType] = useState<'daily' | 'times_per_period'>(
    habit?.frequency.type ?? 'daily'
  )
  const [frequencyCount, setFrequencyCount] = useState(
    habit?.frequency.type === 'times_per_period' ? habit.frequency.count : 1
  )
  const [frequencyPeriod, setFrequencyPeriod] = useState<HabitPeriod>(
    habit?.frequency.type === 'times_per_period' ? habit.frequency.period : 'week'
  )
  const [trackingType, setTrackingType] = useState<'boolean' | 'numeric'>(
    habit?.trackingType ?? 'boolean'
  )
  const [targetValue, setTargetValue] = useState(habit?.targetValue ?? undefined)
  const [unit, setUnit] = useState(habit?.unit ?? '')
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    if (!habit) return
    setName(habit.name ?? '')
    setDescription(habit.description ?? '')
    setFrequencyType(habit.frequency.type)
    setFrequencyCount(habit.frequency.type === 'times_per_period' ? habit.frequency.count : 1)
    setFrequencyPeriod(
      habit.frequency.type === 'times_per_period' ? habit.frequency.period : 'week'
    )
    setTrackingType(habit.trackingType ?? 'boolean')
    setTargetValue(habit.targetValue ?? undefined)
    setUnit(habit.unit ?? '')
  }, [habit])

  const nameId = useId()
  const descriptionId = useId()
  const frequencyTypeId = useId()
  const frequencyCountId = useId()
  const frequencyPeriodId = useId()
  const trackingTypeId = useId()
  const targetValueId = useId()
  const unitId = useId()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!name.trim()) {
      alert('Name is required')
      return
    }

    const frequency: HabitFormData['frequency'] =
      frequencyType === 'daily'
        ? { type: 'daily' }
        : { type: 'times_per_period', count: frequencyCount, period: frequencyPeriod }

    const data: HabitFormData = {
      name: name.trim(),
      description: description.trim() || undefined,
      frequency,
      trackingType,
      targetValue: trackingType === 'numeric' ? targetValue : undefined,
      unit: trackingType === 'numeric' ? unit.trim() || undefined : undefined,
    }

    setIsSubmitting(true)
    try {
      await onSubmit(data)
    } catch (error) {
      console.error('Failed to submit habit form:', error)
      alert('Failed to save habit. Please try again.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <Card className="p-6">
        <div className="flex flex-col gap-6">
          {/* Name */}
          <div className="flex flex-col gap-2">
            <Label htmlFor={nameId}>Name *</Label>
            <Input
              id={nameId}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Morning exercise"
              required
            />
          </div>

          {/* Description */}
          <div className="flex flex-col gap-2">
            <Label htmlFor={descriptionId}>Description</Label>
            <Textarea
              id={descriptionId}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional description"
              rows={3}
            />
          </div>

          {/* Frequency Type */}
          <div className="flex flex-col gap-2">
            <Label htmlFor={frequencyTypeId}>Frequency</Label>
            <Select
              value={frequencyType}
              onValueChange={(value) => setFrequencyType(value as 'daily' | 'times_per_period')}
            >
              <SelectTrigger id={frequencyTypeId}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="daily">Daily</SelectItem>
                <SelectItem value="times_per_period">Times per period</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Frequency Details (if times_per_period) */}
          {frequencyType === 'times_per_period' && (
            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-2">
                <Label htmlFor={frequencyCountId}>Count</Label>
                <Input
                  id={frequencyCountId}
                  type="number"
                  min="1"
                  value={frequencyCount}
                  onChange={(e) => setFrequencyCount(Number.parseInt(e.target.value))}
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor={frequencyPeriodId}>Period</Label>
                <Select
                  value={frequencyPeriod}
                  onValueChange={(value) => setFrequencyPeriod(value as HabitPeriod)}
                >
                  <SelectTrigger id={frequencyPeriodId}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="day">Day</SelectItem>
                    <SelectItem value="week">Week</SelectItem>
                    <SelectItem value="month">Month</SelectItem>
                    <SelectItem value="quarter">Quarter</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}

          {/* Tracking Type */}
          <div className="flex flex-col gap-2">
            <Label htmlFor={trackingTypeId}>Tracking Type</Label>
            <Select
              value={trackingType}
              onValueChange={(value) => setTrackingType(value as 'boolean' | 'numeric')}
            >
              <SelectTrigger id={trackingTypeId}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="boolean">Yes/No (Boolean)</SelectItem>
                <SelectItem value="numeric">Numeric Value</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Numeric Tracking Options */}
          {trackingType === 'numeric' && (
            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-2">
                <Label htmlFor={targetValueId}>Target Value</Label>
                <Input
                  id={targetValueId}
                  type="number"
                  min="0"
                  step="0.1"
                  value={targetValue ?? ''}
                  onChange={(e) =>
                    setTargetValue(e.target.value ? Number.parseFloat(e.target.value) : undefined)
                  }
                  placeholder="e.g. 10000"
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor={unitId}>Unit</Label>
                <Input
                  id={unitId}
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  placeholder="e.g. steps, ml"
                />
              </div>
            </div>
          )}

          {/* Actions */}
          <div className="flex gap-3 justify-end pt-4 border-t">
            {onCancel && (
              <Button type="button" variant="outline" onClick={onCancel}>
                Cancel
              </Button>
            )}
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Saving...' : submitLabel}
            </Button>
          </div>
        </div>
      </Card>
    </form>
  )
}
