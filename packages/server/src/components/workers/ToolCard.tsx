/**
 * ToolCard component
 * Displays individual tool information with name, description, and schema
 */

import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

interface ToolCardProps {
  tool: {
    name: string
    description?: string
    inputSchema?: {
      type?: string
      properties?: Record<string, unknown>
      required?: string[]
      [key: string]: unknown
    }
    [key: string]: unknown
  }
}

export function ToolCard({ tool }: ToolCardProps) {
  const { name, description, inputSchema } = tool

  // Extract required fields from schema
  const requiredFields = inputSchema?.required || []
  const propertyCount = inputSchema?.properties ? Object.keys(inputSchema.properties).length : 0

  return (
    <Card className="bg-card/50">
      <CardHeader>
        <CardTitle className="text-sm font-mono flex items-center justify-between">
          <span>{name}</span>
          {propertyCount > 0 && (
            <Badge variant="outline" className="text-xs">
              {propertyCount} params
            </Badge>
          )}
        </CardTitle>
      </CardHeader>
      {description && (
        <CardContent>
          <p className="text-sm text-muted-foreground">{description}</p>
          {requiredFields.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              <span className="text-xs text-muted-foreground">Required:</span>
              {requiredFields.map((field) => (
                <Badge key={field} variant="secondary" className="text-xs">
                  {field}
                </Badge>
              ))}
            </div>
          )}
        </CardContent>
      )}
    </Card>
  )
}
