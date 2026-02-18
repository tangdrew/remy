/**
 * Apple Health Plugin
 *
 * Reads health data synced by the "Health Auto Export - JSON & CSV" iPhone app
 * (com.ifunography.HealthExport) via iCloud Drive.
 *
 * Data is stored as LZFSE-compressed JSON (.hae) files at:
 *   ~/Library/Mobile Documents/iCloud~com~ifunography~HealthExport/Documents/AutoSync/
 *     HealthMetrics/{metric}/{YYYYMMDD}.hae
 *     Workouts/{type}_{YYYYMMDD}_{UUID}.hae
 *
 * A Swift decoder binary (~/.remy/health-hae-decoder) is compiled automatically
 * on first use to handle the LZFSE decompression.
 *
 * Tools:
 *   apple_health_summary  — full daily snapshot
 *   apple_health_query    — specific metric + date range
 */

import { spawnSync }                    from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, dirname, basename }      from 'node:path'
import { homedir }                      from 'node:os'
import type { ToolDefinition, ToolPlugin, ToolResult } from '@remy/core/types'
import {
  METRIC_FOLDERS,
  type AppleHealthConfig,
  type DailyExercise,
  type DailyHR,
  type DailySingle,
  type DailySleep,
  type DailySteps,
  type HaeRow,
  type WorkoutSummary,
} from './types.js'

// ─── Paths ──────────────────────────────────────────────────────────────────

const HAE_ICLOUD_BASE = join(
  homedir(),
  'Library/Mobile Documents/iCloud~com~ifunography~HealthExport/Documents/AutoSync',
)

const DECODER_BIN = join(homedir(), '.remy', 'health-hae-decoder')
const DECODER_SRC = join(homedir(), '.remy', 'health-hae-decoder.swift')

const APPLE_EPOCH_OFFSET = 978_307_200 // seconds: Unix - Apple epochs

// ─── LZFSE decoder ──────────────────────────────────────────────────────────

const SWIFT_SOURCE = [
  'import Foundation',
  'import Compression',
  'guard CommandLine.arguments.count > 1 else {',
  '    fputs("usage: health-hae-decoder <file.hae>\\n", stderr); exit(1)',
  '}',
  'let url = URL(fileURLWithPath: CommandLine.arguments[1])',
  'guard let raw = try? Data(contentsOf: url) else {',
  '    fputs("error: cannot read \\(CommandLine.arguments[1])\\n", stderr); exit(1)',
  '}',
  'let cap = max(raw.count * 32, 10 * 1024 * 1024)',
  'var buf = [UInt8](repeating: 0, count: cap)',
  'let n = raw.withUnsafeBytes { src in',
  '    compression_decode_buffer(&buf, cap,',
  '        src.bindMemory(to: UInt8.self).baseAddress!, raw.count,',
  '        nil, COMPRESSION_LZFSE)',
  '}',
  'guard n > 0 else { fputs("error: decompression failed\\n", stderr); exit(1) }',
  'print(String(bytes: buf[0..<n], encoding: .utf8) ?? "")',
].join('\n')

function ensureDecoder(): void {
  if (existsSync(DECODER_BIN)) return
  const dir = dirname(DECODER_BIN)
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  writeFileSync(DECODER_SRC, SWIFT_SOURCE)
  const r = spawnSync(
    'xcrun',
    ['swiftc', '-O', '-target', 'arm64-apple-macos13.0', DECODER_SRC, '-o', DECODER_BIN],
    { encoding: 'utf-8', timeout: 60_000 },
  )
  if (r.status !== 0) {
    throw new Error(`Failed to compile HAE decoder: ${r.stderr ?? r.error?.message}`)
  }
}

const decodeCache = new Map<string, { mtime: number; data: unknown }>()

function decodeHae(filePath: string): Record<string, unknown> {
  const mtime = statSync(filePath).mtimeMs
  const hit = decodeCache.get(filePath)
  if (hit && hit.mtime === mtime) return hit.data as Record<string, unknown>

  ensureDecoder()
  const r = spawnSync(DECODER_BIN, [filePath], {
    encoding: 'utf-8', timeout: 15_000, maxBuffer: 50 * 1024 * 1024,
  })
  if (r.status !== 0 || r.error) {
    throw new Error(`Decode failed: ${basename(filePath)}: ${r.stderr ?? r.error?.message}`)
  }
  const data = JSON.parse(r.stdout) as Record<string, unknown>
  decodeCache.set(filePath, { mtime, data })
  return data
}

// ─── Date helpers ────────────────────────────────────────────────────────────

function toFileDate(d: string): string { return d.replace(/-/g, '') }

function appleTs(t: number, tz: string): string {
  return new Date((t + APPLE_EPOCH_OFFSET) * 1000).toLocaleTimeString('en-US', {
    timeZone: tz, hour: '2-digit', minute: '2-digit',
  })
}

function addDays(date: string, n: number, tz: string): string {
  const d = new Date(date + 'T12:00:00')
  d.setDate(d.getDate() + n)
  return d.toLocaleDateString('en-CA', { timeZone: tz })
}

function dateRange(start: string, end: string, tz: string): string[] {
  const out: string[] = []
  let cur = start
  while (cur <= end) { out.push(cur); cur = addDays(cur, 1, tz) }
  return out
}

function todayLocal(tz: string): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: tz })
}

// ─── Metric aggregators ───────────────────────────────────────────────────────

function loadRows(baseDir: string, folder: string, date: string): HaeRow[] | null {
  const fp = join(baseDir, 'HealthMetrics', folder, `${toFileDate(date)}.hae`)
  if (!existsSync(fp)) return null
  return (decodeHae(fp).data as HaeRow[]) ?? []
}

function aggSleep(baseDir: string, date: string, tz: string): DailySleep | null {
  const rows = loadRows(baseDir, METRIC_FOLDERS.sleep, date)
  if (!rows?.length) return null
  let core = 0, deep = 0, rem = 0, awake = 0, minS = Infinity, maxE = -Infinity
  for (const s of rows) {
    core  += s.core  ?? 0
    deep  += s.deep  ?? 0
    rem   += s.rem   ?? 0
    awake += s.awake ?? 0
    if (s.start < minS) minS = s.start
    if (s.end   > maxE) maxE = s.end
  }
  const r2 = (v: number) => Math.round(v * 100) / 100
  return {
    date, segments: rows.length,
    totalHours: r2(core + deep + rem),
    coreHours: r2(core), deepHours: r2(deep), remHours: r2(rem), awakeHours: r2(awake),
    bedtime:  minS < Infinity  ? appleTs(minS, tz) : '—',
    wakeTime: maxE > -Infinity ? appleTs(maxE, tz) : '—',
  }
}

function aggSteps(baseDir: string, date: string): DailySteps | null {
  const rows = loadRows(baseDir, METRIC_FOLDERS.steps, date)
  if (!rows?.length) return null
  return {
    date, samples: rows.length,
    totalSteps: Math.round(rows.reduce((s, r) => s + (r.qty ?? 0), 0)),
  }
}

function aggExercise(baseDir: string, date: string): DailyExercise | null {
  const rows = loadRows(baseDir, METRIC_FOLDERS.exercise, date)
  if (!rows?.length) return null
  return {
    date, samples: rows.length,
    totalMinutes: Math.round(rows.reduce((s, r) => s + (r.qty ?? 0), 0)),
  }
}

function aggHR(baseDir: string, folder: string, date: string): DailyHR | null {
  const rows = loadRows(baseDir, folder, date)
  if (!rows?.length) return null
  const vals = rows.map(r => r.qty ?? r.avg).filter((v): v is number => v != null)
  if (!vals.length) return null
  return {
    date, samples: vals.length,
    avg: Math.round(vals.reduce((a, b) => a + b, 0) / vals.length),
    min: Math.round(Math.min(...vals)),
    max: Math.round(Math.max(...vals)),
    unit: (rows[0]?.unit as string) ?? 'count/min',
      }
      }
      
      function aggSingle(baseDir: string, folder: string, date: string): DailySingle | null {
      const rows = loadRows(baseDir, folder, date)
      if (!rows?.length) return null
        const vals = rows.map(r => r.qty ?? r.avg).filter((v): v is number => v != null && v > 0)
        if (!vals.length) return null
        return {
    date,
    value: Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10,
    unit:  (rows[0]?.unit as string) ?? '',
  }
}

function aggGeneric(baseDir: string, folder: string, metric: string, date: string): Record<string, unknown> | null {
  const rows = loadRows(baseDir, folder, date)
  if (!rows?.length) return null
  const filtered = metric === 'active_energy'
    ? rows.filter(r => r.unit === 'kcal') : rows
  const vals = filtered.map(r => r.qty ?? r.avg).filter((v): v is number => v != null)
  if (!vals.length) return null
  const total = vals.reduce((a, b) => a + b, 0)
  const r1 = (v: number) => Math.round(v * 10) / 10
  return {
    date, samples: vals.length,
    total: r1(total), avg: r1(total / vals.length),
    min: r1(Math.min(...vals)), max: r1(Math.max(...vals)),
    unit: ((filtered[0] ?? rows[0])?.unit as string) ?? '',
  }
}

function getWorkouts(baseDir: string, date: string): WorkoutSummary[] {
  const dir = join(baseDir, 'Workouts')
  if (!existsSync(dir)) return []
  const fd = toFileDate(date)
  return readdirSync(dir)
    .filter(f => f.includes(`_${fd}_`) && f.endsWith('.hae'))
    .flatMap(f => {
      try {
        const w = decodeHae(join(dir, f)) as Record<string, unknown>
        return [{
          date,
          type: (w.name as string) ?? f.split('_')[0],
          durationMinutes: Math.round(((w.duration as number) ?? 0) / 60),
          distanceKm: w.totalDistance != null
            ? Math.round(((w.totalDistance as number) / 1000) * 100) / 100 : null,
          location: (w.location as string) ?? 'unknown',
        }] as WorkoutSummary[]
      } catch { return [] }
    })
}

function queryDate(baseDir: string, metric: string, date: string, tz: string): unknown {
  switch (metric) {
    case 'sleep':              return aggSleep(baseDir, date, tz)
    case 'steps':              return aggSteps(baseDir, date)
    case 'exercise':           return aggExercise(baseDir, date)
    case 'heart_rate':         return aggHR(baseDir, METRIC_FOLDERS.heart_rate, date)
    case 'resting_heart_rate': return aggHR(baseDir, METRIC_FOLDERS.resting_heart_rate, date)
    case 'hrv':                return aggSingle(baseDir, METRIC_FOLDERS.hrv, date)
    case 'flights_climbed':    return aggSingle(baseDir, METRIC_FOLDERS.flights_climbed, date)
    case 'blood_oxygen':       return aggSingle(baseDir, METRIC_FOLDERS.blood_oxygen, date)
    case 'weight':             return aggSingle(baseDir, METRIC_FOLDERS.weight, date)
    case 'vo2_max':            return aggSingle(baseDir, METRIC_FOLDERS.vo2_max, date)
    case 'cardio_recovery':    return aggSingle(baseDir, METRIC_FOLDERS.cardio_recovery, date)
    case 'active_energy':      return aggGeneric(baseDir, METRIC_FOLDERS.active_energy, 'active_energy', date)
    case 'respiratory_rate':   return aggSingle(baseDir, METRIC_FOLDERS.respiratory_rate, date)
    case 'workouts':           return getWorkouts(baseDir, date)
    default:
      return METRIC_FOLDERS[metric as keyof typeof METRIC_FOLDERS]
        ? aggGeneric(baseDir, METRIC_FOLDERS[metric as keyof typeof METRIC_FOLDERS], metric, date)
        : null
  }
}

// ─── Plugin ──────────────────────────────────────────────────────────────────

export class AppleHealthPlugin implements ToolPlugin {
  namespace = 'apple-health'

  private baseDir: string = HAE_ICLOUD_BASE
  private tz:      string = 'America/Los_Angeles'

  tools: ToolDefinition[] = [
    {
      name: 'apple_health_summary',
      description:
        'Get a full Apple Health summary for a given day (defaults to today). ' +
        'Returns steps, sleep breakdown (core/deep/REM/awake), exercise minutes, ' +
        'resting heart rate, HRV, and any workouts. ' +
        'Sleep uses the WAKE date — pass today to get last night\'s sleep. ' +
        'Data syncs automatically from Apple Watch via the Health Auto Export app.',
      inputSchema: {
        type: 'object',
        properties: {
          date: { type: 'string', description: 'YYYY-MM-DD, defaults to today' },
        },
        required: [],
      },
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    {
      name: 'apple_health_query',
      description:
        'Query a specific Apple Health metric for a date or date range.\n' +
        'Metrics: ' + Object.keys(METRIC_FOLDERS).concat(['workouts']).join(', ') + '\n' +
        'sleep → totalHours, coreHours, deepHours, remHours, awakeHours, bedtime, wakeTime\n' +
        'steps → totalSteps\n' +
        'exercise → totalMinutes\n' +
        'heart_rate / resting_heart_rate → avg/min/max bpm\n' +
        'hrv → value ms\n' +
        'workouts → type, durationMinutes, distanceKm, location',
      inputSchema: {
        type: 'object',
        properties: {
          metric: {
            type: 'string',
            description: 'Metric name',
            enum: Object.keys(METRIC_FOLDERS).concat(['workouts']),
          },
          date:     { type: 'string', description: 'Start date YYYY-MM-DD' },
          end_date: { type: 'string', description: 'End date YYYY-MM-DD (inclusive, optional)' },
        },
        required: ['metric', 'date'],
      },
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
  ]

  async init(config: unknown): Promise<void> {
    const cfg = (config ?? {}) as AppleHealthConfig
    if (cfg.dataPath) this.baseDir = cfg.dataPath.replace(/^~/, homedir())
    if (cfg.timezone) this.tz = cfg.timezone
  }

  async execute(toolName: string, args: unknown): Promise<ToolResult> {
    if (!existsSync(this.baseDir)) {
      return {
        content: [{ type: 'text', text:
          `Health Auto Export data not found at:\n  ${this.baseDir}\n\n` +
          'Install the Health Auto Export app on your iPhone and enable AutoSync ' +
          'for Sleep Analysis, Step Count, Apple Exercise Time, Resting Heart Rate, ' +
          'Heart Rate Variability, and Heart Rate.',
        }],
        isError: true,
      }
    }

    const a = args as Record<string, string>

    if (toolName === 'apple_health_summary') {
      const date = a.date ?? todayLocal(this.tz)
      const sleep    = aggSleep(this.baseDir, date, this.tz)
      const steps    = aggSteps(this.baseDir, date)
      const exercise = aggExercise(this.baseDir, date)
      const restHR   = aggHR(this.baseDir, METRIC_FOLDERS.resting_heart_rate, date)
      const hrv      = aggSingle(this.baseDir, METRIC_FOLDERS.hrv, date)
      const workouts = getWorkouts(this.baseDir, date)

      return {
        content: [{ type: 'text', text: JSON.stringify(
          { date, sleep, steps, exercise, resting_heart_rate: restHR, hrv, workouts }, null, 2
        ) }],
      }
    }

    if (toolName === 'apple_health_query') {
      const metric  = a.metric  ?? ''
      const date    = a.date    ?? todayLocal(this.tz)
      const endDate = a.end_date ?? date
      const results: unknown[] = []
      for (const d of dateRange(date, endDate, this.tz)) {
        const r = queryDate(this.baseDir, metric, d, this.tz)
        if (r !== null && r !== undefined) {
          if (Array.isArray(r)) results.push(...r)
          else results.push(r)
        }
      }
      return { content: [{ type: 'text', text: JSON.stringify(results, null, 2) }] }
    }

    throw new Error(`Unknown tool: ${toolName}`)
  }
}

export type { AppleHealthConfig } from './types.js'
export default AppleHealthPlugin
