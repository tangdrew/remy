/**
 * Habit Detail Route - View/Edit/Create a habit
 * Shows habit form for creating new or editing existing habits
 */

import { mutators } from '@remy/hub/db/zero-mutators'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { ArrowLeft } from 'lucide-react'
import { HabitForm, type HabitFormData } from '@/components/habits/HabitForm'
import { zero } from '@/components/providers/zero-provider'
import { Button } from '@/components/ui/button'
import { useHabit } from '@/hooks/use-habits'

export const Route = createFileRoute('/habits/$id')({
  component: HabitDetailPage,
})

function HabitDetailPage() {
  const { id } = Route.useParams()
  const navigate = useNavigate()
  const habit = useHabit(id)

  const isNew = id === 'new'

  const handleSubmit = async (data: HabitFormData) => {
    try {
      if (isNew) {
        // Create new habit
        const habitId = `habit_${crypto.randomUUID().replace(/-/g, '').slice(0, 21)}`
        const timestamp = Date.now()

        const frequencyType = data.frequency.type
        const frequencyCount =
          data.frequency.type === 'times_per_period' ? data.frequency.count : undefined
        const frequencyPeriod =
          data.frequency.type === 'times_per_period' ? data.frequency.period : undefined

        const mutateRequest = mutators.habits.create({
          id: habitId,
          name: data.name,
          description: data.description,
          frequency_type: frequencyType,
          frequency_count: frequencyCount,
          frequency_period: frequencyPeriod,
          tracking_type: data.trackingType,
          target_value: data.targetValue,
          unit: data.unit,
          color: data.color,
          icon: data.icon,
          enabled: true,
          sort_order: undefined,
          timestamp,
        })

        await zero.mutate(mutateRequest)
      } else {
        // Update existing habit
        const timestamp = Date.now()

        const frequencyType = data.frequency.type
        const frequencyCount =
          data.frequency.type === 'times_per_period' ? data.frequency.count : undefined
        const frequencyPeriod =
          data.frequency.type === 'times_per_period' ? data.frequency.period : undefined

        const mutateRequest = mutators.habits.update({
          id,
          name: data.name,
          description: data.description,
          frequency_type: frequencyType,
          frequency_count: frequencyCount,
          frequency_period: frequencyPeriod,
          tracking_type: data.trackingType,
          target_value: data.targetValue,
          unit: data.unit,
          color: data.color,
          icon: data.icon,
          enabled: undefined,
          sort_order: undefined,
          timestamp,
        })

        await zero.mutate(mutateRequest)
      }

      // Navigate back to habit list
      navigate({ to: '/habits' })
    } catch (error) {
      console.error('Failed to save habit:', error)
      throw error
    }
  }

  const handleCancel = () => {
    navigate({ to: '/habits' })
  }

  return (
    <div className="flex-1 overflow-auto">
      <div className="max-w-2xl mx-auto p-6 md:p-8 space-y-6">
        {/* Header */}
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={handleCancel}>
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div className="space-y-1">
            <h1 className="text-2xl font-bold tracking-tight">
              {isNew ? 'Create Habit' : 'Edit Habit'}
            </h1>
            <p className="text-sm text-muted-foreground">
              {isNew ? 'Add a new habit to track' : 'Update habit details'}
            </p>
          </div>
        </div>

        {/* Form */}
        {(isNew || habit) && (
          <HabitForm
            habit={isNew ? undefined : habit || undefined}
            onSubmit={handleSubmit}
            onCancel={handleCancel}
            submitLabel={isNew ? 'Create' : 'Save'}
          />
        )}

        {!isNew && !habit && (
          <div className="text-center py-16">
            <p className="text-muted-foreground">Habit not found</p>
          </div>
        )}
      </div>
    </div>
  )
}
