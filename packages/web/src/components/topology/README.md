# Topology Visualization

Real-time network topology visualization using D3.js force-directed graph.

## Components

### TopologyGraph
Main visualization component that renders the network graph.

**Props:**
- `topology: TopologyData | null` - Topology data from the hub
- `width?: number` - Canvas width (default: 1200)
- `height?: number` - Canvas height (default: 800)

**Features:**
- Force-directed layout with D3.js simulation
- Real-time updates via auto-refresh
- Interactive nodes (click, drag, hover)
- Zoom and pan support
- Animated connections with latency indicators
- Hub node at center (large blue circle)
- Worker nodes (medium green circles)
- Client nodes (medium purple circles)

### NodeDetailPanel
Detail panel showing selected node information.

**Props:**
- `node: D3TopologyNode | null` - Selected node
- `onClose: () => void` - Close handler

**Displays:**
- Node type and status
- Node ID
- Platform information
- Capabilities
- Connection timestamp
- Hub-specific stats (uptime, messages, threads, memory)

### TopologyLegend
Legend explaining node types, status, and latency colors.

**Features:**
- Toggle visibility
- Node type colors
- Status indicators
- Latency color coding
- Interaction help text

### useD3Graph
React hook that encapsulates D3.js graph logic.

**Returns:**
- `svgRef` - Ref for the SVG container
- `selectedNode` - Currently selected node
- `setSelectedNode` - Select node handler

**D3 Features:**
- Force simulation with center, charge, and collision forces
- Drag behavior for repositioning nodes
- Zoom/pan with mouse/touch
- Arrow markers for directed edges
- Tick-based animation updates

## Types

### D3TopologyNode
Extended topology node with D3 simulation properties (x, y, vx, vy, fx, fy).

### D3TopologyConnection
Connection with source/target references for D3 link rendering.

### Latency Severity
- `good` - < 100ms (green)
- `warning` - 100-500ms (yellow)
- `critical` - > 500ms (red)

## Usage

```tsx
import { TopologyGraph } from "@/components/topology";
import { useTopology } from "@/hooks/useTopology";

function TopologyPage() {
  const { topology } = useTopology({ refreshInterval: 5000 });
  return <TopologyGraph topology={topology} />;
}
```

## Route

Available at `/topology` with auto-refresh every 5 seconds.

## Dependencies

- `d3` - Force-directed graph simulation
- `@types/d3` - TypeScript definitions
- `@remy/core` - Topology data types
