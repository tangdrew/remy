#!/usr/bin/env bun

/**
 * Remy CLI - Main entry point
 *
 * Provides commands for running Remy components:
 * - dev: Start all components (hub + worker + client) in development mode
 * - hub: Start only the hub server
 * - worker: Start only a worker
 * - client: Start only the TUI client
 */

import { Command } from 'commander'
import { authCommand } from './commands/auth'
import { compactCommand } from './commands/compact'
import { devCommand } from './commands/dev'
import { migrateCommand } from './commands/migrate'
import { testCommand } from './commands/test'

const program = new Command()

program.name('remy').description('Remy PACS - Personal Agent Coordination System').version('0.1.0')

// Register commands
program.addCommand(authCommand)
program.addCommand(compactCommand)
program.addCommand(devCommand)
program.addCommand(migrateCommand)
program.addCommand(testCommand)

// Parse arguments
program.parse(process.argv)
