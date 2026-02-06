/**
 * Database queries for extensions
 *
 * Uses Drizzle ORM for database operations.
 * Handles creating, querying, updating, and deleting extensions.
 */

import { eq } from "drizzle-orm";
import { getDb } from "@/db/instance";
import { extensions } from "@/db/schema";

export interface CreateExtensionInput {
	id?: string;
	name: string;
	description?: string;
	code: string;
	enabled?: boolean;
	createdBy: string;
}

export interface UpdateExtensionInput {
	name?: string;
	description?: string;
	code?: string;
	enabled?: boolean;
	version?: number;
}

/**
 * Create a new extension
 */
export async function createExtension(input: CreateExtensionInput) {
	const db = getDb();
	const id =
		input.id ||
		`ext_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
	const now = new Date().toISOString();

	const data = {
		id,
		name: input.name,
		description: input.description || null,
		code: input.code,
		enabled: input.enabled ?? true,
		created_by: input.createdBy,
		created_at: now,
		version: 1,
	};

	await db.insert(extensions).values(data);
	return data;
}

/**
 * Get an extension by ID
 */
export async function getExtension(id: string) {
	const db = getDb();
	const [row] = await db
		.select()
		.from(extensions)
		.where(eq(extensions.id, id))
		.limit(1);
	return row || null;
}

/**
 * Get an extension by name
 */
export async function getExtensionByName(name: string) {
	const db = getDb();
	const [row] = await db
		.select()
		.from(extensions)
		.where(eq(extensions.name, name))
		.limit(1);
	return row || null;
}

/**
 * List all extensions
 */
export async function listExtensions() {
	const db = getDb();
	return db.select().from(extensions);
}

/**
 * List enabled extensions
 */
export async function listEnabledExtensions() {
	const db = getDb();
	return db
		.select()
		.from(extensions)
		.where(eq(extensions.enabled, true));
}

/**
 * Update an extension
 */
export async function updateExtension(
	id: string,
	input: UpdateExtensionInput,
) {
	const db = getDb();

	const updates: Record<string, unknown> = {
		updated_at: new Date().toISOString(),
	};
	if (input.name !== undefined) updates.name = input.name;
	if (input.description !== undefined) updates.description = input.description;
	if (input.code !== undefined) updates.code = input.code;
	if (input.enabled !== undefined) updates.enabled = input.enabled;
	if (input.version !== undefined) updates.version = input.version;

	await db.update(extensions).set(updates).where(eq(extensions.id, id));
}

/**
 * Delete an extension
 */
export async function deleteExtension(id: string) {
	const db = getDb();
	await db.delete(extensions).where(eq(extensions.id, id));
}
