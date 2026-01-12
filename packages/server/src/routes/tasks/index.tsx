/**
 * Tasks Index Route
 * Redirects to Today view on desktop, shows nothing on mobile
 */

import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useEffect } from 'react'

export const Route = createFileRoute('/tasks/')({
  component: TasksIndex,
})

function TasksIndex() {
  const navigate = useNavigate()

  useEffect(() => {
    // Always redirect to today on page load
    navigate({ to: '/tasks/today', replace: true })
  }, [navigate])

  return null
}
