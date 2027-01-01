import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach } from "vitest";
import request from "supertest";
import { main } from "../../../app.js";
import usermanager from "../../../usermanager.js";
import type { User } from "../../../models/user.js";
import type { MockMailer } from "../../../mailer.js";
import { conf } from "../../../ott-config.js";
import { redisClient } from "../../../redisclient.js";
import type { OttApiRequestAccountRecoveryVerify } from "ott-common/models/rest-api.js";

describe("Account Recovery", () => {
	let token;
	let app;
	let emailUser: User;
	let noEmailUser: User;

	beforeAll(async () => {
		app = (await main()).app;

		emailUser = await usermanager.registerUser({
			email: "email@localhost.com",
			username: "email user",
			password: "test1234",
		});

		noEmailUser = await usermanager.registerUser({
			email: null,
			username: "no email user",
			password: "test1234",
		});

		const resp = await request(app).get("/api/auth/grant").expect(200);
		token = resp.body.token;

		conf.set("mail.enabled", true);
	});

	// biome-ignore lint/suspicious/noEmptyBlockStatements: biome migration
	beforeEach(async () => {});

	afterEach(() => {
		const mailer: MockMailer = usermanager.mailer as MockMailer;
		mailer.clearSent();
	});

	afterAll(async () => {
		await emailUser.destroy();
		await noEmailUser.destroy();
		conf.set("mail.enabled", false);
	});

	it.each([
		["email", "email@localhost.com"],
		["username", "email user"],
	])(
		"should send a recovery email when using %s field in request",
		async (field: string, value: string) => {
			const resp = await request(app)
				.post("/api/user/recover/start")
				.set("Authorization", `Bearer ${token}`)
				.send({ [field]: value });

			expect(resp.body).toMatchObject({
				success: true,
			});

			const mailer: MockMailer = usermanager.mailer as MockMailer;
			expect(mailer.sentEmails).toHaveLength(1);
			expect(mailer.sentEmails[0]).toMatchObject({
				to: "email@localhost.com",
			});
		},
	);

	it("should not send a recovery email when there is no email", async () => {
		const resp = await request(app)
			.post("/api/user/recover/start")
			.set("Authorization", `Bearer ${token}`)
			.send({ username: "no email user" })
			.expect(400);

		expect(resp.body.success).toBe(false);
		expect(resp.body.error).toMatchObject({
			name: "NoEmail",
		});

		const mailer: MockMailer = usermanager.mailer as MockMailer;
		expect(mailer.sentEmails).toHaveLength(0);
	});

	it.each([{}, { email: "doesnot@exi.st" }])(
		"should not send a recovery email when the request is bad: %s",
		async (body: any) => {
			const resp = await request(app)
				.post("/api/user/recover/start")
				.set("Authorization", `Bearer ${token}`)
				.send(body)
				.expect(400);

			expect(resp.body.success).toBe(false);

			const mailer: MockMailer = usermanager.mailer as MockMailer;
			expect(mailer.sentEmails).toHaveLength(0);
		},
	);

	it("should change the password when the verify key is valid", async () => {
		await redisClient.set("accountrecovery:foo", "email@localhost.com");

		const body: OttApiRequestAccountRecoveryVerify = {
			verifyKey: "foo",
			newPassword: "test5678",
		};

		const resp = await request(app)
			.post("/api/user/recover/verify")
			.set("Authorization", `Bearer ${token}`)
			.send(body);

		expect(resp.body).toMatchObject({
			success: true,
		});
	});

	it("should invalidate other logged-in sessions when recovering an account", async () => {
		const otherGrant = await request(app).get("/api/auth/grant").expect(200);
		const otherToken = otherGrant.body.token;
		await request(app)
			.post("/api/user/login")
			.set("Authorization", `Bearer ${otherToken}`)
			.send({ user: "email@localhost.com", password: "test5678" })
			.expect(200);

		await redisClient.set("accountrecovery:recover-sessions", "email@localhost.com");

		const resp = await request(app)
			.post("/api/user/recover/verify")
			.set("Authorization", `Bearer ${token}`)
			.send({
				verifyKey: "recover-sessions",
				newPassword: "Recovered123",
			} satisfies OttApiRequestAccountRecoveryVerify)
			.expect(200);

		expect(resp.body).toMatchObject({
			success: true,
		});

		// The recovering session is logged in
		await request(app)
			.get("/api/user")
			.set("Authorization", `Bearer ${token}`)
			.expect(200)
			.then(userResp => {
				expect(userResp.body.loggedIn).toBe(true);
				expect(userResp.body.username).toBe("email user");
			});

		// The pre-existing session on another device is invalidated
		await request(app)
			.get("/api/user/account")
			.set("Authorization", `Bearer ${otherToken}`)
			.expect(401);

		const reloadGrant = await request(app)
			.get("/api/auth/grant")
			.set("Authorization", `Bearer ${otherToken}`)
			.expect(200);
		expect(reloadGrant.body.token).not.toBe(otherToken);
	});

	it.each([
		{},
		{ verifyKey: "foo" },
		{ newPassword: "test5678" },
		{ verifyKey: "foo", newPassword: "asdf" },
		{ verifyKey: "bar", newPassword: "asdf1234" },
	])("should not change the password when the request is bad: %s", async (body: any) => {
		await redisClient.set("accountrecovery:foo", "email@localhost.com");

		const resp = await request(app)
			.post("/api/user/recover/verify")
			.set("Authorization", `Bearer ${token}`)
			.send(body)
			.expect(400);

		expect(resp.body.success).toBe(false);
	});
});
