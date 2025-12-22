/**
 * Theme System - Color Schemes
 *
 * Defines color themes for the TUI with terminal-compatible colors.
 * Supports ANSI colors and hex codes for terminals with truecolor support.
 */

export interface Theme {
  name: string;
  colors: {
    // Base colors
    background: string;
    foreground: string;

    // UI colors
    primary: string;
    secondary: string;
    muted: string;
    border: string;

    // Semantic colors
    success: string;
    error: string;
    warning: string;
    info: string;

    // Syntax highlighting
    syntax: {
      keyword: string;
      string: string;
      number: string;
      comment: string;
      function: string;
      variable: string;
      type: string;
      operator: string;
    };
  };
}

/**
 * OpenCode theme - default dark theme inspired by VS Code
 */
export const opencodeTheme: Theme = {
  name: "opencode",
  colors: {
    background: "black",
    foreground: "white",
    primary: "blue",
    secondary: "cyan",
    muted: "gray",
    border: "gray",
    success: "green",
    error: "red",
    warning: "yellow",
    info: "cyan",
    syntax: {
      keyword: "magenta",
      string: "green",
      number: "yellow",
      comment: "gray",
      function: "blue",
      variable: "cyan",
      type: "blue",
      operator: "white",
    },
  },
};

/**
 * Catppuccin Mocha - warm, pastel dark theme
 */
export const catppuccinMochaTheme: Theme = {
  name: "catppuccin-mocha",
  colors: {
    background: "black",
    foreground: "white",
    primary: "blue",
    secondary: "magenta",
    muted: "gray",
    border: "gray",
    success: "green",
    error: "red",
    warning: "yellow",
    info: "blue",
    syntax: {
      keyword: "magenta",
      string: "green",
      number: "yellow",
      comment: "gray",
      function: "blue",
      variable: "white",
      type: "yellow",
      operator: "cyan",
    },
  },
};

/**
 * Nord - Arctic, north-bluish color palette
 */
export const nordTheme: Theme = {
  name: "nord",
  colors: {
    background: "black",
    foreground: "white",
    primary: "cyan",
    secondary: "blue",
    muted: "gray",
    border: "gray",
    success: "green",
    error: "red",
    warning: "yellow",
    info: "cyan",
    syntax: {
      keyword: "blue",
      string: "green",
      number: "magenta",
      comment: "gray",
      function: "cyan",
      variable: "white",
      type: "cyan",
      operator: "blue",
    },
  },
};

/**
 * Gruvbox Dark - retro groove color scheme
 */
export const gruvboxDarkTheme: Theme = {
  name: "gruvbox-dark",
  colors: {
    background: "black",
    foreground: "white",
    primary: "yellow",
    secondary: "green",
    muted: "gray",
    border: "gray",
    success: "green",
    error: "red",
    warning: "yellow",
    info: "blue",
    syntax: {
      keyword: "red",
      string: "green",
      number: "magenta",
      comment: "gray",
      function: "yellow",
      variable: "blue",
      type: "yellow",
      operator: "white",
    },
  },
};

/**
 * Available themes
 */
export const themes: Record<string, Theme> = {
  opencode: opencodeTheme,
  "catppuccin-mocha": catppuccinMochaTheme,
  nord: nordTheme,
  "gruvbox-dark": gruvboxDarkTheme,
};

/**
 * Default theme
 */
export const defaultTheme = opencodeTheme;
