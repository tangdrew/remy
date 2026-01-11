# Habit Tracking UX Research

**Task:** Research current habit tracking UX patterns, data models, and UI surfaces  
**Agent:** CalmCloud  
**Date:** January 11, 2026  
**Scope:** UI view + habit chart only (chat form deferred)

---

## Executive Summary

This research analyzes the current state of Remy's habit tracking implementation and compares it to industry-leading patterns from popular open-source habit trackers. The goal is to identify gaps and provide actionable recommendations for improving the active habits view and contribution chart UX.

### Key Findings

1. **Current Implementation is Functional** - Remy has a solid foundation with boolean/numeric tracking, calendar view, and quick check-ins
2. **Missing Visual Impact** - Lacks the iconic "contribution chart" (GitHub-style heatmap) that provides at-a-glance progress visualization
3. **Mobile-First Gap** - Current UX is web-optimized but could benefit from mobile-friendly quick actions
4. **Opportunity for Gamification** - No streak tracking, habit strength scores, or motivational feedback

---

## Current Remy Implementation

### Data Model

**Location:** `packages/core/src/types/habit.ts`

```typescript
interface Habit {
  id: string
  name: string
  description: string | null
  frequency: HabitFrequency // daily | times_per_period
  trackingType: HabitTrackingType // boolean | numeric
  targetValue: number | null
  unit: string | null
  color: string | null
  icon: string | null
  enabled: boolean
  sortOrder: string // Fractional indexing
  createdAt: Date
  updatedAt: Date
}

interface HabitEntry {
  id: string
  habitId: string
  date: string // YYYY-MM-DD
  completed: boolean
  value: number | null // For numeric tracking
  notes: string | null
  createdAt: Date
}
```

**Strengths:**
- ✅ Supports both boolean and numeric tracking
- ✅ Flexible frequency (daily, X times per period)
- ✅ Target values for numeric habits
- ✅ Manual ordering with fractional indexing
- ✅ Backfill capability (user-selectable dates)

**Gaps:**
- ❌ No streak calculation stored
- ❌ No habit strength/score metric
- ❌ No color palette/theme system
- ❌ No archived/completed state tracking

### UI Components

**Location:** `packages/web/src/components/habits/`

#### 1. HabitList.tsx
- **Pattern:** Card-based list with inline check-in
- **Boolean habits:** Click to toggle (CheckCircle2 icon)
- **Numeric habits:** Input field + "Log" button
- **Navigation:** Click card to view details

**Strengths:**
- Quick check-in without navigation
- Clear visual completion status

**Gaps:**
- No today's summary (e.g., "3/5 habits completed")
- No streak indicator
- No progress visualization on list view

#### 2. HabitDetail.tsx
- **Pattern:** Three-section layout
  1. Habit info card (with edit/delete)
  2. Log Entry form (date picker, value/completion, notes)
  3. Calendar history view

**Strengths:**
- Comprehensive detail view
- Supports backfill (date picker)

**Gaps:**
- Calendar month-only view (no year overview)
- No streak statistics
- No habit strength visualization

#### 3. HabitCalendar.tsx
- **Pattern:** Month calendar grid with prev/next navigation
- **Visual:** Green background for completed, hollow circle for incomplete
- **Interaction:** Click to toggle (prompt for numeric values)

**Strengths:**
- Standard calendar pattern
- Month navigation
- Day-of-week headers

**Gaps:**
- **No contribution chart** (GitHub-style year heatmap)
- No legend for numeric value ranges
- No weekly/monthly aggregation view
- Limited visual differentiation (only completed vs not)

### Database Queries

**Location:** `packages/hub/src/db/queries/habits.ts`

- `getEnabledHabits()` - Get all active habits
- `getHabit(id)` - Get single habit
- `getHabitEntry(habitId, date)` - Get entry for specific date
- `upsertHabitEntry()` - Create or update entry (uses deterministic IDs)

**Strengths:**
- Deterministic IDs ensure one entry per habit per day
- Upsert pattern prevents duplicates

**Gaps:**
- No streak calculation queries
- No date range queries (e.g., "last 90 days")
- No aggregation queries (e.g., completion rate)

### Agent Tools

**Location:** `packages/hub/src/agent/tools/habit-checkin.ts`

- `habit_status` - Get all habits for a date
- `habit_checkin` - Create/update entry

**Strengths:**
- Hub-native (no worker routing needed)
- Returns completion summary (total, completed, pending)

**Gaps:**
- No streak retrieval
- No habit strength/score calculation
- No trend analysis

---

## Industry Research: Leading Habit Trackers

### 1. Loop Habit Tracker (uhabits)

**Platform:** Android (9.5k GitHub stars)  
**Repository:** https://github.com/iSoron/uhabits  
**License:** GPL-3.0

#### Key Features

1. **Habit Score (Strength)**
   - Advanced formula: every repetition strengthens, every miss weakens
   - Long streaks are resilient to occasional misses
   - Visual strength indicator (color-coded)

2. **Flexible Schedules**
   - Daily, X times per week, every N days
   - Non-daily habits supported

3. **Widgets**
   - Home screen widgets for quick check-in
   - Colorful, minimal design

4. **Contribution Chart**
   - Year-long heatmap view
   - Color intensity = frequency/strength
   - At-a-glance progress visualization

5. **Streaks**
   - Current streak
   - Best streak
   - Don't-break-the-chain motivation

#### UI/UX Patterns

**Main Screen:**
```
┌─────────────────────────────────┐
│ Habit Name              [✓] 12  │ <- Checkmark + current streak
│ ▓▓▓▓▓▓▓░░░░░░░░░░░░░░░░░░░░░   │ <- Strength bar (90 days)
│ Mon Tue Wed Thu Fri Sat Sun     │
│  ✓   ✓   ✓   ✓   -   -   -     │ <- This week's status
└─────────────────────────────────┘
```

**Detail Screen:**
- Contribution chart (year heatmap)
- Frequency chart (bar chart by day of week)
- Streak history (line chart over time)
- Calendar view (monthly)

### 2. GitHub Contribution Chart (Reference Pattern)

Not a habit tracker, but the **canonical contribution chart pattern**:

```
┌─────────────────────────────────────────────────────┐
│ Jan   Feb   Mar   Apr   May   Jun   Jul   Aug   ... │
│ ░ ░ ▓ ░ ░ ░ ▓ ░ ░ ▓ ░ ░ ░ ░ ░ ▓ ░ ░ ░ ░ ░ ░ ░ ... │ Mon
│ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ... │ Tue
│ ▓ ▓ ▓ ░ ░ ░ ▓ ▓ ░ ▓ ░ ░ ░ ░ ░ ▓ ░ ░ ░ ░ ░ ░ ░ ... │ Wed
│ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ... │ Thu
│ ░ ░ ▓ ░ ░ ░ ▓ ░ ░ ▓ ░ ░ ░ ░ ░ ▓ ░ ░ ░ ░ ░ ░ ░ ... │ Fri
│ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ... │ Sat
│ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ░ ... │ Sun
└─────────────────────────────────────────────────────┘
  Less ░ ░ ▓ ▓ More                    <- Legend
```

**Why it works:**
- **At-a-glance pattern recognition** - Spot trends immediately
- **Motivational** - Visual gaps create urgency to maintain consistency
- **Dense information** - 365 days in ~500px
- **Universally recognized** - Users already understand the pattern

### 3. Common Patterns Across Habit Trackers

| Feature | Loop | Habitica | Streaks | BeaverHabits |
|---------|------|----------|---------|--------------|
| Contribution chart | ✓ | ✗ | ✓ | ✓ |
| Streak tracking | ✓ | ✓ | ✓ | ✓ |
| Habit strength | ✓ | ✗ | ✗ | ✗ |
| Widgets | ✓ | ✓ | ✓ | ✗ |
| Flexible frequency | ✓ | ✓ | ✓ | ✓ |
| Numeric tracking | ✓ | ✗ | ✗ | ✓ |
| Reminders | ✓ | ✓ | ✓ | ✓ |
| Data export | ✓ | ✓ | ✓ | ✓ |

**Universal patterns:**
1. **Quick check-in** - One tap/click to mark complete
2. **Visual feedback** - Color, icons, charts
3. **Streaks** - Current and best
4. **History view** - Calendar or contribution chart
5. **Progress summary** - "X of Y habits today"

---

## Gap Analysis

### Critical Gaps

1. **No Contribution Chart**
   - **Impact:** HIGH
   - **Current:** Month-only calendar view
   - **Missing:** Year-long heatmap (GitHub-style)
   - **Recommendation:** Add `HabitContributionChart.tsx` component

2. **No Streak Tracking**
   - **Impact:** HIGH
   - **Current:** No streak display anywhere
   - **Missing:** Current streak, best streak, streak history
   - **Recommendation:** Add streak calculation to data model + display in UI

3. **No Habit Strength Metric**
   - **Impact:** MEDIUM
   - **Current:** Binary completed/not-completed
   - **Missing:** Strength score (Loop's formula)
   - **Recommendation:** Add `strength` field to Habit, calculate based on consistency

### Minor Gaps

4. **Limited Summary View**
   - **Impact:** MEDIUM
   - **Current:** List view shows individual habits only
   - **Missing:** "3/5 habits completed today" summary
   - **Recommendation:** Add summary card to HabitList

5. **No Color Intensity Mapping**
   - **Impact:** LOW
   - **Current:** Boolean green/gray only
   - **Missing:** Gradient for numeric values (e.g., GitHub's 4-level green)
   - **Recommendation:** Add color scale based on target percentage

6. **No Mobile Quick Actions**
   - **Impact:** LOW
   - **Current:** Web-optimized layout
   - **Missing:** Swipe actions, haptic feedback
   - **Recommendation:** Mobile-specific UX improvements (future)

---

## Recommendations

### Phase 1: Contribution Chart (MVP)

**Component:** `HabitContributionChart.tsx`

```tsx
interface HabitContributionChartProps {
  habit: Habit
  entries: HabitEntry[] // Last 365 days
  onDateClick?: (date: string) => void
}

// Visual layout:
// - 53 columns (weeks)
// - 7 rows (days of week)
// - Color intensity: 0-4 levels based on completion/value
// - Month labels at top
// - Tooltip on hover: "Jan 15: 8500 steps (85%)"
```

**Technical approach:**
1. Query last 365 days of entries
2. Build week grid (Sun-Sat columns)
3. Color scale:
   - Boolean: 0 (not completed), 4 (completed)
   - Numeric: 0-4 based on percentage of target (0%, 25%, 50%, 75%, 100%)
4. CSS grid layout (7 rows × 53 cols)
5. Tailwind color classes: `bg-green-100`, `bg-green-300`, `bg-green-500`, `bg-green-700`

**Where to display:**
1. Add to `HabitDetail.tsx` (replace or supplement current calendar)
2. Optional: Add mini version to `HabitList` item (last 90 days)

### Phase 2: Streak Tracking

**Data model changes:**

```typescript
interface HabitStreak {
  habitId: string
  currentStreak: number // Days
  bestStreak: number
  lastCompletedDate: string | null
}

// Calculate on-the-fly or cache in DB?
// Recommendation: Calculate on-the-fly for now
```

**Query additions:**

```typescript
// packages/hub/src/db/queries/habits.ts

export async function getHabitStreak(habitId: string): Promise<HabitStreak> {
  // 1. Get all entries sorted by date DESC
  // 2. Walk backward from today, count consecutive completions
  // 3. Find longest streak in history
  // 4. Return { currentStreak, bestStreak, lastCompletedDate }
}
```

**UI changes:**
1. Add streak badge to `HabitList` items: `🔥 12 days`
2. Add streak section to `HabitDetail`: Current, Best, visual indicator
3. Optional: Celebrate milestones (7, 30, 100, 365 days)

### Phase 3: Habit Strength (Optional)

**Algorithm (Loop-inspired):**

```typescript
function calculateHabitStrength(entries: HabitEntry[]): number {
  // Simplified version of Loop's algorithm
  let strength = 0
  const decayRate = 0.05 // 5% daily decay
  const growthRate = 0.1 // 10% boost per completion

  for (const entry of entries.sort((a, b) => a.date.localeCompare(b.date))) {
    strength *= (1 - decayRate) // Daily decay
    if (entry.completed) {
      strength = Math.min(1, strength + growthRate)
    }
  }

  return Math.round(strength * 100) // 0-100
}
```

**UI display:**
- Progress bar (0-100) with color gradient
- Label: "Weak", "Building", "Strong", "Unbreakable"
- Show in HabitList and HabitDetail

### Phase 4: Summary View

**Component:** Add to top of `HabitList.tsx`

```tsx
<Card className="mb-4 p-4">
  <div className="flex items-center justify-between">
    <div>
      <h3 className="text-lg font-semibold">Today's Progress</h3>
      <p className="text-muted-foreground">
        {completedCount} of {totalCount} habits completed
      </p>
    </div>
    <div className="text-4xl font-bold text-green-500">
      {Math.round((completedCount / totalCount) * 100)}%
    </div>
  </div>
  <Progress value={(completedCount / totalCount) * 100} className="mt-2" />
</Card>
```

---

## Design Principles (System Design Lens)

Applying principles from the `system-design` skill:

### 1. Deep Modules
**Current:** `HabitCalendar` is shallow - complex interface (props) for simple output (month grid)  
**Recommendation:** Make `HabitContributionChart` deep - simple interface (`habit`, `entries`), rich functionality (year grid, tooltips, color mapping, interaction)

### 2. Define Errors Out of Existence
**Current:** Missing entries treated as errors (null checks everywhere)  
**Recommendation:** Treat missing entries as "not completed" by default - no special handling needed

### 3. Information Hiding
**Current:** Habit strength calculation exposed to UI  
**Recommendation:** Encapsulate in `calculateHabitStreak()` and `calculateHabitStrength()` functions - UI just displays the result

### 4. General-Purpose Modules
**Current:** `HabitCalendar` is habit-specific  
**Recommendation:** Create `ContributionChart` component that works with any date-based data (habits, tasks, events)

---

## Implementation Priority

| Priority | Feature | Effort | Impact | Reasoning |
|----------|---------|--------|--------|-----------|
| **P0** | Contribution Chart | Medium | HIGH | Iconic pattern, massive visual improvement |
| **P0** | Streak Tracking | Small | HIGH | Low effort, high motivation value |
| **P1** | Summary View | Small | MEDIUM | Quick win, improves list view |
| **P2** | Color Intensity Mapping | Small | MEDIUM | Enhances contribution chart |
| **P3** | Habit Strength | Medium | LOW | Nice-to-have, but complex algorithm |

---

## Technical Considerations

### Performance

**Contribution Chart:**
- Load 365 days of data: ~365 rows per habit
- Acceptable for web, but consider pagination for mobile
- Cache entries in component state

**Streak Calculation:**
- O(n) where n = days since habit creation
- Consider memoization if performance becomes issue
- Could pre-calculate and cache in DB (future optimization)

### Accessibility

**Contribution Chart:**
- Add ARIA labels for screen readers
- Keyboard navigation (arrow keys to move between days)
- Tooltip should be accessible (not hover-only)
- High contrast mode support

**Color Blindness:**
- Don't rely on color alone (use patterns or labels)
- Test with color blindness simulators

### Mobile Considerations

**Contribution Chart:**
- Responsive grid: full year on desktop, scrollable on mobile
- Touch-friendly tap targets (min 44×44px)
- Swipe to navigate months/weeks

---

## Next Steps

1. **Create `HabitContributionChart.tsx`**
   - [ ] Build week grid layout
   - [ ] Implement color scale logic
   - [ ] Add tooltips and interaction
   - [ ] Integrate into `HabitDetail.tsx`

2. **Add Streak Tracking**
   - [ ] Write `getHabitStreak()` query
   - [ ] Add streak badge to `HabitList`
   - [ ] Add streak section to `HabitDetail`

3. **Enhance HabitList**
   - [ ] Add summary card (today's progress)
   - [ ] Add mini contribution chart (optional)

4. **Documentation**
   - [ ] Update user documentation
   - [ ] Add component stories (Storybook)
   - [ ] Create design spec for contribution chart

---

## References

1. **Loop Habit Tracker** - https://github.com/iSoron/uhabits
2. **GitHub Contribution Chart** - https://github.com (any profile page)
3. **BeaverHabits** - https://github.com/daya0576/beaverhabits
4. **Habo** - https://github.com/xpavle00/Habo
5. **Don't Break the Chain** - Jerry Seinfeld's productivity method

---

## Appendix: Data Structure Examples

### Contribution Chart Data

```typescript
interface ContributionDay {
  date: string // "2026-01-11"
  level: 0 | 1 | 2 | 3 | 4 // Intensity (0 = none, 4 = max)
  value?: number // For numeric habits
  completed: boolean
}

interface ContributionWeek {
  days: (ContributionDay | null)[] // 7 elements (Sun-Sat)
}

interface ContributionYear {
  weeks: ContributionWeek[] // ~53 weeks
  months: string[] // ["Jan", "Feb", ...]
}
```

### Streak Calculation Logic

```typescript
function calculateStreak(entries: HabitEntry[], frequency: HabitFrequency): number {
  // Sort entries by date descending
  const sorted = [...entries].sort((a, b) => b.date.localeCompare(a.date))
  
  let streak = 0
  let currentDate = new Date()
  
  for (const entry of sorted) {
    const entryDate = new Date(entry.date)
    const daysDiff = Math.floor((currentDate - entryDate) / (1000 * 60 * 60 * 24))
    
    // For daily habits: must be consecutive
    if (frequency.type === 'daily') {
      if (daysDiff > streak + 1) break // Streak broken
      if (entry.completed) streak++
    }
    
    // For X times per period: more complex logic needed
    // (count completions in rolling window)
  }
  
  return streak
}
```

---

**End of Research Document**
