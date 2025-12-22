/**
 * Cron parser utilities for schedule management
 */

import { CronExpressionParser } from 'cron-parser'
import type { Schedule } from '@remy/core/types'

/**
 * Get the next run time for a cron expression
 * @param cronExpr - Cron expression (e.g., "0 9 * * *")
 * @param after - Calculate next run after this date (defaults to now)
 * @returns Next scheduled run time
 * @throws Error if cron expression is invalid
 */
export function getNextRunTime(cronExpr: string, after?: Date): Date {
  try {
    const interval = CronExpressionParser.parse(cronExpr, {
      currentDate: after || new Date(),
      tz: 'UTC',
    })
    return interval.next().toDate()
  } catch (error) {
    throw new Error(
      `Invalid cron expression "${cronExpr}": ${error instanceof Error ? error.message : String(error)}`
    )
  }
}

/**
 * Expand template variables in a string
 * Supported variables:
 * - {{date}} - Current date in YYYY-MM-DD format
 * - {{datetime}} - Current datetime in ISO 8601 format
 * - {{time}} - Current time in HH:MM:SS format
 * - {{schedule_name}} - Name of the schedule
 *
 * @param template - Template string with variables
 * @param schedule - Schedule object for context
 * @returns Expanded string with variables replaced
 */
export function expandTemplate(template: string, schedule: Schedule): string {
  const now = new Date()
  const isoString = now.toISOString()

  // Format date as YYYY-MM-DD
  const date = isoString.split('T')[0] || ''

  // Format time as HH:MM:SS
  const timePart = isoString.split('T')[1]
  const time = timePart?.split('.')[0] || ''

  // ISO 8601 datetime
  const datetime = isoString

  // Replace all template variables
  return template
    .replace(/\{\{date\}\}/g, date)
    .replace(/\{\{datetime\}\}/g, datetime)
    .replace(/\{\{time\}\}/g, time)
    .replace(/\{\{schedule_name\}\}/g, schedule.name)
}
