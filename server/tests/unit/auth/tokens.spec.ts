import { describe, it, expect, beforeAll, vi } from "vitest";
import { buildClients, redisClient } from "../../../redisclient.js";
import { loadConfigFile } from "../../../ott-config.js";
import tokens, { EXPIRATION_TIME_LOGGED_IN } from "../../../auth/tokens.js";

describe("Auth tokens", () => {
	beforeAll(async () => {
		loadConfigFile();
		await buildClients();
	});

	it("should set logged-in token expiration to 120 days", async () => {
		expect(EXPIRATION_TIME_LOGGED_IN).toBe(120 * 24 * 60 * 60);

		const setExSpy = vi.spyOn(redisClient, "setEx");
		const token = await tokens.mint();
		await tokens.setSessionInfo(token, { isLoggedIn: true, user_id: 9001 });

		expect(setExSpy).toHaveBeenCalledWith(
			`auth:${token}`,
			120 * 24 * 60 * 60,
			expect.any(String),
		);
		setExSpy.mockRestore();
	});

	it("should invalidate existing logged-in sessions for a user", async () => {
		const userId = 9002;
		const otherUserId = 9003;
		const token1 = await tokens.mint();
		const token2 = await tokens.mint();
		const otherUserToken = await tokens.mint();
		const anonToken = await tokens.mint();

		await tokens.setSessionInfo(token1, { isLoggedIn: true, user_id: userId });
		await tokens.setSessionInfo(token2, { isLoggedIn: true, user_id: userId });
		await tokens.setSessionInfo(otherUserToken, { isLoggedIn: true, user_id: otherUserId });
		await tokens.setSessionInfo(anonToken, { isLoggedIn: false, username: "guest" });

		await tokens.invalidateUserSessions(userId);

		// Old tokens for the invalidated user fail both validate and getSessionInfo
		expect(await tokens.validate(token1)).toBe(false);
		await expect(tokens.getSessionInfo(token2)).rejects.toThrow("Session has been invalidated");

		// A fresh session for the same user succeeds
		const freshToken = await tokens.mint();
		await tokens.setSessionInfo(freshToken, { isLoggedIn: true, user_id: userId });
		expect(await tokens.validate(freshToken)).toBe(true);
		const freshSession = await tokens.getSessionInfo(freshToken);
		expect(freshSession.isLoggedIn).toBe(true);

		// Other users and anonymous sessions are unaffected
		expect(await tokens.validate(otherUserToken)).toBe(true);
		expect(await tokens.validate(anonToken)).toBe(true);
	});

	it("should invalidate legacy logged-in sessions without a sessionVersion field", async () => {
		const userId = 9004;
		const legacyToken = await tokens.mint();
		await redisClient.setEx(
			`auth:${legacyToken}`,
			EXPIRATION_TIME_LOGGED_IN,
			JSON.stringify({ isLoggedIn: true, user_id: userId }),
		);

		expect(await tokens.validate(legacyToken)).toBe(true);

		await tokens.invalidateUserSessions(userId);

		expect(await tokens.validate(legacyToken)).toBe(false);
		await expect(tokens.getSessionInfo(legacyToken)).rejects.toThrow();
	});
});
