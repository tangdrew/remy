/**
 * Apple Health Plugin Types
 *
 * Data shape produced by the "Health Auto Export - JSON & CSV" app (ifunography),
 * which syncs HealthKit data to iCloud in LZFSE-compressed .hae files at:
 *
 *   ~/Library/Mobile Documents/iCloud~com~ifunography~HealthExport/Documents/AutoSync/
 *     HealthMetrics/{metric_name}/{YYYYMMDD}.hae
 *     Workouts/{type}_{YYYYMMDD}_{UUID}.hae
 */

/** Maps user-facing metric names to Health Auto Export folder names */
export const METRIC_FOLDERS = {
  steps:              "step_count",
  sleep:              "sleep_analysis",
  exercise:           "apple_exercise_time",
  heart_rate:         "heart_rate",
  resting_heart_rate: "resting_heart_rate",
  hrv:                "heart_rate_variability",
  active_energy:      "active_energy",
  flights_climbed:    "flights_climbed",
  respiratory_rate:   "respiratory_rate",
  blood_oxygen:       "blood_oxygen_saturation",
  vo2_max:            "vo2_max",
  weight:             "weight_body_mass",
  cardio_recovery:    "cardio_recovery",
} as const

export type HealthMetric = keyof typeof METRIC_FOLDERS

/**
 * A single row inside a decoded .hae metric file's `data` array.
 * Timestamps are Apple reference-date seconds (seconds since Jan 1 2001).
 */
export interface HaeRow {
  /** Apple-epoch start timestamp */
  start: number
  /** Apple-epoch end timestamp */
  end:   number
  /** Single scalar value (steps, exercise min, resting HR, etc.) */
  qty?:  number
  /** Average (heart_rate) */
  avg?:  number
  /** Minimum (heart_rate) */
  min?:  number
  /** Maximum (heart_rate) */
  max?:  number
  /** Sleep stage hours (sleep_analysis only) */
  core?:       number
  deep?:       number
  rem?:        number
  awake?:      number
  totalSleep?: number
  /** Unit string, e.g. "count/min", "count", "hr", "ms", "kcal" */
  unit: string
  /** Source devices */
  sources: Array<{ identifier: string; name: string }>
  metric: string
  [key: string]: unknown
}

/** Top-level structure of a decoded .hae metric file */
export interface HaeMetricFile {
  /** Apple-epoch timestamp for the day (midnight local) */
  date: number
  metric: string
  data: HaeRow[]
}

/** A decoded workout .hae file (top-level, no data array) */
export interface HaeWorkout {
  start:         number
  end:           number
  duration:      number   // seconds
  name:          string   // e.g. "Running"
  location?:     string   // "indoor" | "outdoor"
  totalDistance?: number  // metres (note: not km!)
  id:            string
}

// ─── Aggregated output types ────────────────────────────────────────────────

export interface DailySleep {
  date:       string
  totalHours: number
  coreHours:  number
  deepHours:  number
  remHours:   number
  awakeHours: number
  bedtime:    string  // local time HH:MM
  wakeTime:   string
  segments:   number
}

export interface DailySteps {
  date:       string
  totalSteps: number
  samples:    number
}

export interface DailyExercise {
  date:         string
  totalMinutes: number
  samples:      number
}

export interface DailyHR {
  date:    string
  avg:     number
  min:     number
  max:     number
  unit:    string
  samples: number
}

export interface DailySingle {
  date:  string
  value: number
  unit:  string
}

export interface WorkoutSummary {
  date:            string
  type:            string
  durationMinutes: number
  distanceKm:      number | null
  location:        string
}

/** Configuration accepted by AppleHealthPlugin.init() */
export interface AppleHealthConfig {
  /**
   * Override the Health Auto Export AutoSync base directory.
   * Defaults to ~/Library/Mobile Documents/iCloud~com~ifunography~HealthExport/Documents/AutoSync
   */
  dataPath?: string
  /** IANA timezone for date calculations. Defaults to America/Los_Angeles. */
  timezone?: string
}
