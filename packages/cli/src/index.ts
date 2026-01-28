#!/usr/bin/env bun

/**
 * Remy CLI - Main entry point
 *
 * Provides commands for managing Remy:
 * - auth: Manage OAuth authentication
 * - migrate: Database migration instructions
 */

import { Command } from 'commander'
import { authCommand } from './commands/auth'
import { migrateCommand } from './commands/migrate'

const program = new Command()

program.name('remy').description('Remy PACS - Personal Agent Coordination System').version('0.1.0')

// Register commands
program.addCommand(authCommand)
program.addCommand(migrateCommand)

// Parse arguments
program.parse(process.argv)
