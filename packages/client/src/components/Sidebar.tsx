/**
 * Sidebar Component
 *
 * Collapsible sidebar container with smooth transitions.
 * Integrates with keyboard shortcuts (Ctrl+b to toggle).
 */

import { TextAttributes } from "@opentui/core";
import type { ReactNode } from "react";

export interface SidebarProps {
  /**
   * Whether the sidebar is collapsed
   */
  collapsed: boolean;

  /**
   * Callback when toggle button is clicked
   */
  onToggle?: () => void;

  /**
   * Width of sidebar when expanded (in characters)
   * @default 35
   */
  width?: number;

  /**
   * Children to render inside sidebar
   */
  children?: ReactNode;

  /**
   * Show toggle indicator
   * @default true
   */
  showToggle?: boolean;
}

/**
 * Collapsible sidebar container
 *
 * @example
 * const [collapsed, setCollapsed] = useState(false);
 *
 * <Sidebar collapsed={collapsed} onToggle={() => setCollapsed(!collapsed)}>
 *   <ThreadList />
 * </Sidebar>
 */
export function Sidebar({
  collapsed,
  onToggle,
  width = 35,
  children,
  showToggle = true,
}: SidebarProps) {
  const effectiveWidth = collapsed ? 0 : width;

  return (
    <box
      flexDirection="column"
      width={effectiveWidth}
      borderStyle={collapsed ? undefined : "single"}
      overflow="hidden"
    >
      {/* Sidebar content */}
      {!collapsed && children}

      {/* Toggle indicator - shown when collapsed at left edge */}
      {collapsed && showToggle && (
        <box
          width={1}
          height="100%"
          alignItems="center"
          justifyContent="center"
          onMouseDown={onToggle}
        >
          <text
            fg="gray"
            attributes={TextAttributes.DIM}
            style={{ cursor: "pointer" }}
          >
            ›
          </text>
        </box>
      )}

      {/* Toggle button - shown when expanded in bottom corner */}
      {!collapsed && showToggle && onToggle && (
        <box
          position="absolute"
          bottom={0}
          right={0}
          padding={1}
          onMouseDown={onToggle}
        >
          <text
            fg="gray"
            attributes={TextAttributes.DIM}
            style={{ cursor: "pointer" }}
          >
            ‹
          </text>
        </box>
      )}
    </box>
  );
}
