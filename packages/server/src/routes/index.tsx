/**
 * Index route - Dashboard/Home page
 * Simple placeholder for now, will be built out in Phase 2
 */

import { createFileRoute } from '@tanstack/react-router'
import { CheckSquare, MessageSquare, Target, Users } from 'lucide-react'
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

export const Route = createFileRoute('/')({
  component: HomePage,
})

function HomePage() {
  return (
    <div className="flex-1 overflow-auto">
      <div className="max-w-4xl mx-auto p-6 md:p-8 space-y-8">
        {/* Header */}
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            Welcome to Remy v2 - Linear-inspired task management
          </p>
        </div>

        {/* Quick stats grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <StatCard
            icon={MessageSquare}
            title="Threads"
            description="Active conversations"
            count={0}
          />
          <StatCard icon={CheckSquare} title="Tasks" description="Items to complete" count={0} />
          <StatCard icon={Target} title="Habits" description="Daily routines" count={0} />
          <StatCard icon={Users} title="Workers" description="Background agents" count={0} />
        </div>

        {/* Welcome message */}
        <Card>
          <CardHeader>
            <CardTitle>Getting Started</CardTitle>
            <CardDescription>
              The UI foundation is ready. Next steps: implement data layer, thread views, and task
              management features.
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    </div>
  )
}

interface StatCardProps {
  icon: React.ComponentType<{ className?: string }>
  title: string
  description: string
  count: number
}

function StatCard({ icon: Icon, title, description, count }: StatCardProps) {
  return (
    <Card className="hover:bg-card/50 transition-colors">
      <CardHeader>
        <div className="flex items-center justify-between">
          <div className="p-2 rounded-md bg-primary/10">
            <Icon className="w-5 h-5 text-primary" />
          </div>
          <span className="text-3xl font-bold text-primary">{count}</span>
        </div>
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
    </Card>
  )
}
