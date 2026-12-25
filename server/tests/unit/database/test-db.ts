import { getDb } from "../../../database/client.js";

/**
 * The unit tests run against sqlite. This returns the sqlite drizzle instance so tests can query
 * the database directly.
 */
export function getTestDb() {
	const context = getDb();
	if (context.dialect !== "sqlite") {
		throw new Error(`Unit tests expect a sqlite database, but db.mode is ${context.dialect}`);
	}
	return context;
}
