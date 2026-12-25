import { eq, sql } from "drizzle-orm";
import { getDb } from "../database/client.js";
import type { UserRow } from "../database/schema/types.js";
import { UserNotFound } from "../exceptions.js";

export type User = UserRow;

export async function createUser(values: {
	username: string;
	email?: string | null;
	salt?: Buffer | null;
	hash?: Buffer | null;
	discordId?: string | null;
}): Promise<User> {
	const context = getDb();
	const now = new Date();
	const insertValues = {
		username: values.username,
		email: values.email ?? null,
		salt: values.salt ?? null,
		hash: values.hash ?? null,
		discordId: values.discordId ?? null,
		createdAt: now,
		updatedAt: now,
	};

	const rows =
		context.dialect === "postgres"
			? await context.db.insert(context.schema.users).values(insertValues).returning()
			: await context.db.insert(context.schema.users).values(insertValues).returning();

	return rows[0];
}

export async function updateUser(id: number, values: Partial<Omit<User, "id">>): Promise<User> {
	const context = getDb();
	const updateValues = {
		...values,
		updatedAt: new Date(),
	};
	const rows =
		context.dialect === "postgres"
			? await context.db
					.update(context.schema.users)
					.set(updateValues)
					.where(eq(context.schema.users.id, id))
					.returning()
			: await context.db
					.update(context.schema.users)
					.set(updateValues)
					.where(eq(context.schema.users.id, id))
					.returning();
	if (!rows[0]) {
		throw new UserNotFound();
	}
	return rows[0];
}

export async function deleteUser(id: number) {
	const context = getDb();
	if (context.dialect === "postgres") {
		await context.db.delete(context.schema.users).where(eq(context.schema.users.id, id));
		return;
	}
	await context.db.delete(context.schema.users).where(eq(context.schema.users.id, id));
}

export async function transferOwnedRooms(fromUserId: number, toUserId: number) {
	const context = getDb();
	const values = { ownerId: toUserId, updatedAt: new Date() };
	if (context.dialect === "postgres") {
		await context.db
			.update(context.schema.rooms)
			.set(values)
			.where(eq(context.schema.rooms.ownerId, fromUserId));
		return;
	}
	await context.db
		.update(context.schema.rooms)
		.set(values)
		.where(eq(context.schema.rooms.ownerId, fromUserId));
}

export async function findUserById(id: number): Promise<User | null> {
	const context = getDb();
	const rows =
		context.dialect === "postgres"
			? await context.db
					.select()
					.from(context.schema.users)
					.where(eq(context.schema.users.id, id))
					.limit(1)
			: await context.db
					.select()
					.from(context.schema.users)
					.where(eq(context.schema.users.id, id))
					.limit(1);
	return rows[0] ?? null;
}

export async function findUserByDiscordId(discordId: string): Promise<User | null> {
	const context = getDb();
	const rows =
		context.dialect === "postgres"
			? await context.db
					.select()
					.from(context.schema.users)
					.where(eq(context.schema.users.discordId, discordId))
					.limit(1)
			: await context.db
					.select()
					.from(context.schema.users)
					.where(eq(context.schema.users.discordId, discordId))
					.limit(1);
	return rows[0] ?? null;
}

export async function findUserByEmail(email: string): Promise<User | null> {
	const context = getDb();
	const rows =
		context.dialect === "postgres"
			? await context.db
					.select()
					.from(context.schema.users)
					.where(eq(context.schema.users.email, email))
					.limit(1)
			: await context.db
					.select()
					.from(context.schema.users)
					.where(eq(context.schema.users.email, email))
					.limit(1);
	return rows[0] ?? null;
}

export async function findUserByUsername(username: string): Promise<User | null> {
	const context = getDb();
	const rows =
		context.dialect === "postgres"
			? await context.db
					.select()
					.from(context.schema.users)
					.where(eq(context.schema.users.username, username))
					.limit(1)
			: await context.db
					.select()
					.from(context.schema.users)
					.where(eq(context.schema.users.username, username))
					.limit(1);
	return rows[0] ?? null;
}

export async function findUserByEmailOrUsername(user: string): Promise<User | null> {
	const context = getDb();
	const whereClause = sql`${context.schema.users.email} = ${user} OR lower(${context.schema.users.username}) = lower(${user})`;
	const rows =
		context.dialect === "postgres"
			? await context.db.select().from(context.schema.users).where(whereClause).limit(1)
			: await context.db.select().from(context.schema.users).where(whereClause).limit(1);
	return rows[0] ?? null;
}
