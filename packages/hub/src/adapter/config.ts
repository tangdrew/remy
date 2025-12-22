/**
 * Configuration types for OpenCode adapter
 */

/**
 * OpenCode adapter configuration
 */
export interface OpencodeConfig {
  /** Base URL for OpenCode backend (e.g., http://localhost:3000) */
  baseUrl: string;

  /** Request timeout in milliseconds (default: 30000) */
  timeout?: number;

  /** Whether to enable verbose logging for debugging */
  verbose?: boolean;
}

/**
 * Default configuration values
 */
export const DEFAULT_CONFIG: Required<Omit<OpencodeConfig, "baseUrl">> = {
  timeout: 30000,
  verbose: false,
};

/**
 * Create a complete config with defaults
 */
export function createConfig(config: OpencodeConfig): Required<OpencodeConfig> {
  return {
    ...DEFAULT_CONFIG,
    ...config,
  };
}
