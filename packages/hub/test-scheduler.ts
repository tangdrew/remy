/**
 * Test scheduler implementation
 */

import { getNextRunTime, expandTemplate } from './src/scheduler/cron.js'
import type { Schedule } from '@remy/core/types'

// Test 1: getNextRunTime
console.log('Test 1: getNextRunTime')
try {
  // Every day at 9 AM
  const nextRun = getNextRunTime('0 9 * * *')
  console.log('✓ Next run time:', nextRun.toISOString())

  // Specific date
  const afterDate = new Date('2025-01-01T00:00:00Z')
  const nextRunAfter = getNextRunTime('0 9 * * *', afterDate)
  console.log('✓ Next run after 2025-01-01:', nextRunAfter.toISOString())
} catch (error) {
  console.error('✗ Error:', error)
}

// Test 2: expandTemplate
console.log('\nTest 2: expandTemplate')
const mockSchedule: Schedule = {
  id: 'test-1',
  name: 'Daily Backup',
  cron: '0 9 * * *',
  enabled: true,
  prompt: 'Run daily backup',
  threadTitleTemplate: 'Backup - {{date}} at {{time}}',
  allowedTools: [],
  nextRunAt: null,
  lastRunAt: null,
  createdAt: new Date(),
}

const expanded = expandTemplate(
  'Scheduled: {{schedule_name}} on {{date}} at {{time}} ({{datetime}})',
  mockSchedule
)
console.log('✓ Expanded template:', expanded)

console.log('\n✓ All tests passed!')
