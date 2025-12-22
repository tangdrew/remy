/**
 * Theme System - Context and Provider
 *
 * Provides theme context to components via React context.
 */

import { createContext, useContext } from "react";
import { defaultTheme, themes, type Theme } from "./themes";

/**
 * Theme context
 */
export interface ThemeContextValue {
  theme: Theme;
  themeName: string;
  setTheme: (themeName: string) => void;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

/**
 * Hook to access current theme
 *
 * @throws Error if used outside ThemeProvider
 */
export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return context;
}

/**
 * Theme provider component
 *
 * For now, this is a simple wrapper that provides the default theme.
 * Future enhancements could add theme switching, persistence, etc.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  // For now, always use default theme
  // Could be enhanced to read from env var or config
  const themeName = process.env.REMY_THEME || "opencode";
  const theme = themes[themeName] || defaultTheme;

  const value: ThemeContextValue = {
    theme,
    themeName,
    setTheme: () => {
      // Not implemented yet - would need state management
      console.warn("Theme switching not yet implemented");
    },
  };

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

// Re-export types and themes
export type { Theme } from "./themes";
export { themes, defaultTheme } from "./themes";
