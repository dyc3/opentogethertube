import crypto from "node:crypto";
import { redisClient } from "../redisclient.js";
import type { AuthToken } from "ott-common/models/types.js";

const PREFIX = "auth";
const USER_SESSION_VERSION_PREFIX = "auth:user_session_version";
const EXPIRATION_TIME = 14 * 24 * 60 * 60; // 14 days in seconds
export const EXPIRATION_TIME_LOGGED_IN = 120 * 24 * 60 * 60; // 120 days in seconds

export type SessionInfo =
	| { isLoggedIn: false; username: string }
	| { isLoggedIn: true; user_id: number; sessionVersion?: number };

async function getUserSessionVersion(userId: number): Promise<number> {
	const value = await redisClient.get(`${USER_SESSION_VERSION_PREFIX}:${userId}`);
	if (value === null || value === undefined) {
		return 0;
	}
	const parsed = Number.parseInt(String(value), 10);
	return Number.isNaN(parsed) ? 0 : parsed;
}

async function isSessionValid(session: SessionInfo): Promise<boolean> {
	if (!session.isLoggedIn) {
		return true;
	}
	const currentVersion = await getUserSessionVersion(session.user_id);
	return (session.sessionVersion ?? 0) >= currentVersion;
}

export async function invalidateUserSessions(userId: number): Promise<number> {
	const key = `${USER_SESSION_VERSION_PREFIX}:${userId}`;
	const newVersion = await redisClient.incr(key);
	await redisClient.expire(key, EXPIRATION_TIME_LOGGED_IN);
	return Number(newVersion);
}

export async function validate(token: AuthToken): Promise<boolean> {
	const text = await redisClient.get(`${PREFIX}:${token}`);
	if (!text) {
		return false;
	}
	const info = JSON.parse(text) as SessionInfo;
	if (!(await isSessionValid(info))) {
		await redisClient.del(`${PREFIX}:${token}`);
		return false;
	}
	return true;
}

/**
 * Mint a new crypto-random auth token so it can be assigned session information.
 */
export async function mint(): Promise<AuthToken> {
	const buffer = crypto.randomBytes(512);
	const token: AuthToken = buffer.toString("base64");
	return token;
}

export async function getSessionInfo(token: AuthToken): Promise<SessionInfo> {
	const text = await redisClient.get(`${PREFIX}:${token}`);
	if (!text) {
		throw new Error(`No session info found`);
	}
	const info = JSON.parse(text) as SessionInfo;
	if (!(await isSessionValid(info))) {
		await redisClient.del(`${PREFIX}:${token}`);
		throw new Error(`Session has been invalidated`);
	}
	return info;
}

export async function setSessionInfo(token: AuthToken, session: SessionInfo): Promise<void> {
	if (session.isLoggedIn) {
		const sessionVersion =
			session.sessionVersion ?? (await getUserSessionVersion(session.user_id));
		const stored: SessionInfo = {
			...session,
			sessionVersion,
		};
		await redisClient.setEx(
			`${PREFIX}:${token}`,
			EXPIRATION_TIME_LOGGED_IN,
			JSON.stringify(stored),
		);
		return;
	}
	await redisClient.setEx(`${PREFIX}:${token}`, EXPIRATION_TIME, JSON.stringify(session));
}

export default {
	validate,
	mint,
	getSessionInfo,
	setSessionInfo,
	invalidateUserSessions,
};
