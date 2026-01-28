/**
 * CLI database singleton
 *
 * Creates and caches a database instance via @remy/db.
 */

import { createDb, type AppDatabase } from "@remy/db/client";

let _db: AppDatabase | null = null;

export function getDb(): AppDatabase {
  if (!_db) {
    _db = createDb();
  }
  return _db;
}
