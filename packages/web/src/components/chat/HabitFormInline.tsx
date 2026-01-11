import { useState, useId } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card } from "@/components/ui/card";

export interface HabitFormData {
  name: string;
  description?: string;
  frequency: { type: "daily" } | { type: "times_per_period"; count: number; period: string };
  trackingType: "boolean" | "numeric";
  targetValue?: number;
  unit?: string;
  startDate?: string;
}

interface HabitFormInlineProps {
  onSubmit?: (data: HabitFormData) => Promise<void> | void;
  onCancel?: () => void;
}

export function HabitFormInline({ onSubmit, onCancel }: HabitFormInlineProps) {
  const [name, setName] = useState("");
  const [frequencyType, setFrequencyType] = useState<"daily" | "times_per_period">("daily");
  const [frequencyCount, setFrequencyCount] = useState(1);
  const [frequencyPeriod, setFrequencyPeriod] = useState("week");
  const [trackingType, setTrackingType] = useState<"boolean" | "numeric">("boolean");
  const [targetValue, setTargetValue] = useState<number | undefined>(undefined);
  const [unit, setUnit] = useState("");
  const [startDate, setStartDate] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const nameId = useId();
  const frequencyId = useId();
  const countId = useId();
  const periodId = useId();
  const trackingId = useId();
  const targetId = useId();
  const unitId = useId();
  const startDateId = useId();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!name.trim()) {
      return;
    }

    const frequency: HabitFormData["frequency"] =
      frequencyType === "daily"
        ? { type: "daily" }
        : { type: "times_per_period", count: frequencyCount, period: frequencyPeriod };

    const data: HabitFormData = {
      name: name.trim(),
      frequency,
      trackingType,
      targetValue: trackingType === "numeric" ? targetValue : undefined,
      unit: trackingType === "numeric" ? unit.trim() || undefined : undefined,
      startDate: startDate || undefined,
    };

    setIsSubmitting(true);
    try {
      await onSubmit?.(data);
    } catch (error) {
      console.error("Failed to create habit:", error);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <Card className="p-4 bg-card/50">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={nameId}>Name *</Label>
            <Input
              id={nameId}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Morning exercise"
              required
              disabled={isSubmitting}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={frequencyId}>Frequency</Label>
            <Select
              value={frequencyType}
              onValueChange={(value) => setFrequencyType(value as "daily" | "times_per_period")}
              disabled={isSubmitting}
            >
              <SelectTrigger id={frequencyId}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="daily">Daily</SelectItem>
                <SelectItem value="times_per_period">Times per period</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {frequencyType === "times_per_period" && (
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={countId}>Count</Label>
                <Input
                  id={countId}
                  type="number"
                  min="1"
                  value={frequencyCount}
                  onChange={(e) => setFrequencyCount(Number.parseInt(e.target.value, 10))}
                  disabled={isSubmitting}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={periodId}>Period</Label>
                <Select
                  value={frequencyPeriod}
                  onValueChange={setFrequencyPeriod}
                  disabled={isSubmitting}
                >
                  <SelectTrigger id={periodId}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="day">Day</SelectItem>
                    <SelectItem value="week">Week</SelectItem>
                    <SelectItem value="month">Month</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={trackingId}>Tracking Type</Label>
            <Select
              value={trackingType}
              onValueChange={(value) => setTrackingType(value as "boolean" | "numeric")}
              disabled={isSubmitting}
            >
              <SelectTrigger id={trackingId}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="boolean">Yes/No (Boolean)</SelectItem>
                <SelectItem value="numeric">Numeric Value</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {trackingType === "numeric" && (
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={targetId}>Target Value</Label>
                <Input
                  id={targetId}
                  type="number"
                  min="0"
                  step="0.1"
                  value={targetValue ?? ""}
                  onChange={(e) =>
                    setTargetValue(e.target.value ? Number.parseFloat(e.target.value) : undefined)
                  }
                  placeholder="e.g. 10000"
                  disabled={isSubmitting}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={unitId}>Unit</Label>
                <Input
                  id={unitId}
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  placeholder="e.g. steps, ml"
                  disabled={isSubmitting}
                />
              </div>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={startDateId}>Start Date</Label>
            <Input
              id={startDateId}
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              disabled={isSubmitting}
            />
          </div>

          <div className="flex gap-2 justify-end pt-2 border-t">
            {onCancel && (
              <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>
                Cancel
              </Button>
            )}
            <Button type="submit" disabled={isSubmitting || !name.trim()}>
              {isSubmitting ? "Creating..." : "Create Habit"}
            </Button>
          </div>
        </div>
      </Card>
    </form>
  );
}
