import {
	describe,
	it,
	expect,
	beforeAll,
	afterAll,
	beforeEach,
	afterEach,
	vi,
	type MockInstance,
} from "vitest";
import _ from "lodash";
import { type AuthToken, QueueMode, Visibility } from "ott-common/models/types.js";
import request from "supertest";
import tokens from "../../../../server/auth/tokens.js";
import roommanager from "../../../../server/roommanager.js";
import { RoomNotFoundException } from "../../../../server/exceptions.js";
import { main } from "../../../app.js";
import { Room as RoomModel } from "../../../models/index.js";
import usermanager from "../../../usermanager.js";
import type { OttApiRequestRoomCreate } from "ott-common/models/rest-api.js";
import { conf } from "../../../../server/ott-config.js";
import type { User } from "../../../models/user.js";
import { UnloadReason } from "../../../generated.js";

const JSON_CONTENT_TYPE_REGEX = /json/;

expect.extend({
	toBeRoomNotFound(error) {
		if (typeof error === "string") {
			return {
				message: () => `expected error to not be a string`,
				pass: false,
			};
		}
		const pass = this.equals(error, {
			name: "RoomNotFoundException",
			message: "Room not found",
		});
		if (pass) {
			return {
				message: () =>
					`expected error to not be RoomNotFoundException, but got ${error.name}`,
				pass,
			};
		} else {
			return {
				message: () => `expected error to be RoomNotFoundException, but got ${error.name}`,
				pass,
			};
		}
	},

	toBeUnknownError(error) {
		if (typeof error === "string") {
			return {
				message: () => `expected error to not be a string`,
				pass: false,
			};
		}
		const pass =
			this.equals(error, {
				name: "Unknown",
				message: "Failed to get room",
			}) ||
			this.equals(error, {
				name: "Unknown",
				message: "Failed to get video",
			});
		if (pass) {
			return {
				message: () => `expected error to not be Unknown`,
				pass,
			};
		} else {
			return {
				message: () => `expected error to be Unknown`,
				pass,
			};
		}
	},
});

describe("Room API", () => {
	let app;
	let owner: User;
	let token: AuthToken;

	beforeAll(async () => {
		app = (await main()).app;

		const auth = await request(app).get("/api/auth/grant");
		token = auth.body.token;

		owner = await usermanager.registerUser({
			email: "owner@localhost",
			username: "owner",
			password: "password1234",
		});
	});

	afterAll(async () => {
		await owner?.destroy();
	});

	describe("admin API key", () => {
		let originalKey: string;

		beforeEach(async () => {
			originalKey = conf.get("api_key");
			conf.set("api_key", "");
			await roommanager.createRoom({
				name: "unlisted",
				isTemporary: true,
				visibility: Visibility.Unlisted,
			});
		});

		afterEach(async () => {
			conf.set("api_key", originalKey);
			for (const { name } of [...roommanager.rooms]) {
				await roommanager.unloadRoom(name, UnloadReason.Admin);
			}
		});

		it("lists only public rooms when the header and configured key are empty", async () => {
			await roommanager.createRoom({
				name: "public",
				isTemporary: true,
				visibility: Visibility.Public,
			});

			const resp = await request(app)
				.get("/api/room/list")
				.auth(token, { type: "bearer" })
				.set("apikey", "")
				.expect(200);

			expect(resp.body).toContainEqual(expect.objectContaining({ name: "public" }));
			expect(resp.body).not.toContainEqual(expect.objectContaining({ name: "unlisted" }));
		});

		it("denies unloading when the header and configured key are empty", async () => {
			const resp = await request(app)
				.delete("/api/room/unlisted")
				.auth(token, { type: "bearer" })
				.set("apikey", "")
				.expect(400);

			expect(resp.body.error.name).toBe("Unauthorized");
		});

		it("allows listing and unloading unlisted rooms with a valid key", async () => {
			conf.set("api_key", "test-key");
			const resp = await request(app)
				.get("/api/room/list")
				.set("apikey", "test-key")
				.expect(200);

			expect(resp.body).toContainEqual(expect.objectContaining({ name: "unlisted" }));
			await request(app).delete("/api/room/unlisted").set("apikey", "test-key").expect(200);
		});
	});

	describe("when anonymous users are not allowed", () => {
		let ownerToken: AuthToken;
		let originalKey: string;

		beforeAll(async () => {
			ownerToken = await tokens.mint();
			await tokens.setSessionInfo(ownerToken, { isLoggedIn: true, user_id: owner.id });
		});

		beforeEach(async () => {
			originalKey = conf.get("api_key");
			conf.set("api_key", "test-key");
			conf.set("users.allow_anonymous", false);
			await roommanager.createRoom({
				name: "private",
				isTemporary: true,
				visibility: Visibility.Public,
			});
		});

		afterEach(async () => {
			conf.set("api_key", originalKey);
			conf.set("users.allow_anonymous", true);
			for (const { name } of [...roommanager.rooms]) {
				await roommanager.unloadRoom(name, UnloadReason.Admin);
			}
		});

		it.each([
			["get", "/api/room/list"],
			["post", "/api/room/generate"],
			["post", "/api/room/create"],
			["get", "/api/room/private"],
			["patch", "/api/room/private"],
			["delete", "/api/room/private"],
			["post", "/api/room/private/undo"],
			["post", "/api/room/private/vote"],
			["delete", "/api/room/private/vote"],
			["post", "/api/room/private/queue"],
			["patch", "/api/room/private/queue"],
			["delete", "/api/room/private/queue"],
		] as const)("should refuse signed out users: %s %s", async (method, path) => {
			const agent = request(app);
			const resp = await agent[method](path)
				.auth(token, { type: "bearer" })
				.expect("Content-Type", JSON_CONTENT_TYPE_REGEX)
				.expect(401);
			expect(resp.body).toMatchObject({
				success: false,
				error: { name: "Unauthorized" },
			});
			expect(roommanager.rooms.map(room => room.name)).toEqual(["private"]);
		});

		it("should allow logged in users", async () => {
			const resp = await request(app)
				.get("/api/room/list")
				.auth(ownerToken, { type: "bearer" })
				.expect(200);
			expect(resp.body).toHaveLength(1);
			await request(app)
				.get("/api/room/private")
				.auth(ownerToken, { type: "bearer" })
				.expect(200);
			await request(app)
				.post("/api/room/generate")
				.auth(ownerToken, { type: "bearer" })
				.send({})
				.expect(201);
		});

		it("should allow requests with a valid api key", async () => {
			await request(app).get("/api/room/list").set("apikey", "test-key").expect(200);
			await request(app).delete("/api/room/private").set("apikey", "test-key").expect(200);
		});

		it("should let signed out users register and log in, and then use rooms", async () => {
			const userToken = (await request(app).get("/api/auth/grant").expect(200)).body.token;
			const credentials = { username: "newcomer", password: "password1234" };
			try {
				await request(app)
					.post("/api/user/register")
					.auth(userToken, { type: "bearer" })
					.send({ ...credentials, email: "newcomer@localhost" })
					.expect(201);
				await request(app)
					.post("/api/user/logout")
					.auth(userToken, { type: "bearer" })
					.expect(200);
				await request(app)
					.get("/api/room/private")
					.auth(userToken, { type: "bearer" })
					.expect(401);
				await request(app)
					.post("/api/user/login")
					.auth(userToken, { type: "bearer" })
					.send(credentials)
					.expect(200);
				await request(app)
					.get("/api/room/private")
					.auth(userToken, { type: "bearer" })
					.expect(200);
			} finally {
				await (await usermanager.getUser({ user: credentials.username })).destroy();
			}
		});
	});

	describe("GET /room/:name", () => {
		let getSessionInfoSpy: MockInstance;
		let validateSpy: MockInstance;
		beforeAll(async () => {
			getSessionInfoSpy = vi.spyOn(tokens, "getSessionInfo").mockResolvedValue({
				isLoggedIn: false,
				username: "test",
			});
			validateSpy = vi.spyOn(tokens, "validate").mockResolvedValue(true);
		});

		afterAll(() => {
			getSessionInfoSpy.mockRestore();
			validateSpy.mockRestore();
		});

		afterEach(async () => {
			try {
				await roommanager.unloadRoom("test1", UnloadReason.Admin);
			} catch (e) {
				if (!(e instanceof RoomNotFoundException)) {
					throw e;
				}
			}
		});

		it.each([Visibility.Public, Visibility.Unlisted])(
			"should get %s room metadata",
			async (visibility: Visibility) => {
				await roommanager.createRoom({
					name: "test1",
					isTemporary: true,
					visibility: visibility,
				});

				const resp = await request(app)
					.get("/api/room/test1")
					.auth(token, { type: "bearer" })
					.set({ Authorization: "Bearer foobar" })
					.expect("Content-Type", JSON_CONTENT_TYPE_REGEX)
					.expect(200);

				// TODO: This is currently not type-checked. Ideally, we would be able to type-check the response using a definition from `common`.
				expect(resp.body).toMatchObject({
					name: "test1",
					title: "",
					description: "",
					queueMode: QueueMode.Manual,
					visibility: visibility,
				});
			},
		);

		it("should fail if the room does not exist", async () => {
			const resp = await request(app)
				.get("/api/room/test1")
				.auth(token, { type: "bearer" })
				.expect("Content-Type", JSON_CONTENT_TYPE_REGEX)
				.expect(404);
			expect(resp.body.success).toEqual(false);
			expect(resp.body.error).toBeRoomNotFound();
		});
	});

	describe("POST /room/create", () => {
		let getSessionInfoSpy: MockInstance;
		let validateSpy: MockInstance;

		beforeAll(async () => {
			getSessionInfoSpy = vi.spyOn(tokens, "getSessionInfo").mockResolvedValue({
				isLoggedIn: false,
				username: "test",
			});
			validateSpy = vi.spyOn(tokens, "validate").mockResolvedValue(true);
		});

		afterAll(async () => {
			getSessionInfoSpy.mockRestore();
			validateSpy.mockRestore();

			await RoomModel.destroy({ where: { name: "testnoowner" } });
			await RoomModel.destroy({ where: { name: "testowner" } });
			await RoomModel.destroy({ where: { name: "testpermdisabled" } });
		});

		afterEach(async () => {
			try {
				await roommanager.unloadAllRooms();
			} catch (e) {
				if (!(e instanceof RoomNotFoundException)) {
					throw e;
				}
			}
		});

		it.each([Visibility.Public, Visibility.Unlisted])(
			"should create %s room",
			async (visibility: Visibility) => {
				const resp = await request(app)
					.post("/api/room/create")
					.auth(token, { type: "bearer" })
					.send({ name: "test1", isTemporary: true, visibility: visibility })
					.expect("Content-Type", JSON_CONTENT_TYPE_REGEX)
					.expect(201);
				expect(resp.body.success).toBe(true);
				expect(roommanager.rooms[0]).toMatchObject({
					name: "test1",
					isTemporary: true,
					visibility: visibility,
				});
			},
		);

		it.each([
			[{ isTemporary: true }],
			[{ name: "list", isTemporary: true }],
			[{ name: "create", isTemporary: true }],
			[{ name: "generate", isTemporary: true }],
			[{ name: "abc<", isTemporary: true }],
			[{ name: "abc[", isTemporary: true }],
			[{ name: "abc]", isTemporary: true }],
			[{ name: "abc!", isTemporary: true }],
			[{ name: "abc!", isTemporary: true }],
			[{ name: "ab", isTemporary: true }],
			[
				{
					name: "abababababababababababababababababababababababababababababababababab",
					isTemporary: true,
				},
			],
			[
				{
					name: "foo",
					title: "abababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababab",
					isTemporary: true,
				},
			],
			[
				{
					name: "test2",
					title: "Title with\nnewline",
					isTemporary: true,
				},
			],
			[
				{
					name: "test3",
					title: "Title with\r\ncarriage return",
					isTemporary: true,
				},
			],
			[{ name: "test1", isTemporary: true, visibility: "invalid" }],
		])("should fail to create room for validation errors: %s", async body => {
			const resp = await request(app)
				.post("/api/room/create")
				.auth(token, { type: "bearer" })
				.send(body)
				.expect("Content-Type", JSON_CONTENT_TYPE_REGEX)
				.expect(400);
			expect(resp.body.success).toEqual(false);
			expect(resp.body.error).toMatchObject({
				name: "ZodValidationError",
			});
		});

		it("should create permanent room without owner", async () => {
			const resp = await request(app)
				.post("/api/room/create")
				.auth(token, { type: "bearer" })
				.send({ name: "testnoowner", isTemporary: false })
				.expect("Content-Type", JSON_CONTENT_TYPE_REGEX)
				.expect(201);
			expect(resp.body.success).toEqual(true);
			expect(roommanager.rooms[0]).toMatchObject({
				name: "testnoowner",
				owner: null,
			});
			await roommanager.unloadRoom("testnoowner", UnloadReason.Admin);
			await RoomModel.destroy({ where: { name: "testnoowner" } });
		});

		it("should create permanent room with owner", async () => {
			vi.spyOn(tokens, "getSessionInfo").mockResolvedValue({
				isLoggedIn: true,
				user_id: owner.id,
			});
			const resp = await request(app)
				.post("/api/room/create")
				.auth(token, { type: "bearer" })
				.send({ name: "testowner" })
				.expect("Content-Type", JSON_CONTENT_TYPE_REGEX)
				.expect(201);
			expect(resp.body.success).toEqual(true);
			expect(_.pick(roommanager.rooms[0], "name", "owner.id", "owner.email")).toMatchObject({
				name: "testowner",
				owner: {
					id: owner.id,
					email: owner.email,
				},
			});
			await roommanager.unloadRoom("testowner", UnloadReason.Admin);
			await RoomModel.destroy({ where: { name: "testowner" } });
		});

		const requests: [string, OttApiRequestRoomCreate | undefined][] = [
			["/api/room/create", { name: "testtempdisabled", isTemporary: true }],
			["/api/room/create", { name: "testpermdisabled", isTemporary: false }],
			["/api/room/generate", undefined],
		];

		for (const [path, body] of requests) {
			it(`should fail to create room if feature is disabled: Endpoint ${path} body ${JSON.stringify(
				body,
			)}`, async () => {
				conf.set("room.enable_create_temporary", false);
				conf.set("room.enable_create_permanent", false);

				const resp = await request(app)
					.post(path)
					.auth(token, { type: "bearer" })
					.send(body)
					.expect("Content-Type", JSON_CONTENT_TYPE_REGEX)
					.expect(403);
				expect(resp.body.success).toEqual(false);
				expect(resp.body.error).toMatchObject({
					name: "FeatureDisabledException",
				});
			});
		}
	});

	describe("PATCH /api/room/:name", () => {
		let getSessionInfoSpy: MockInstance;
		let validateSpy: MockInstance;

		beforeAll(async () => {
			getSessionInfoSpy = vi.spyOn(tokens, "getSessionInfo").mockResolvedValue({
				isLoggedIn: false,
				username: "test",
			});
			validateSpy = vi.spyOn(tokens, "validate").mockResolvedValue(true);

			await roommanager.createRoom({
				name: "foo",
				isTemporary: true,
			});
		});

		afterAll(async () => {
			getSessionInfoSpy.mockRestore();
			validateSpy.mockRestore();

			try {
				await roommanager.unloadRoom("foo", UnloadReason.Admin);
			} catch (e) {
				if (!(e instanceof RoomNotFoundException)) {
					throw e;
				}
			}
		});

		it.each([
			[
				{
					title: "abababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababab",
				},
			],
			[
				{
					title: "Title with\nnewline",
				},
			],
			[
				{
					title: "Title with\r\ncarriage return newline",
				},
			],
			[
				{
					autoSkipSegmentCategories: ["invalid", "intro"],
				},
			],
		])("should fail to modify room for validation errors: %s", async body => {
			const resp = await request(app)
				.patch("/api/room/foo")
				.auth(token, { type: "bearer" })
				.send(body)
				.expect("Content-Type", JSON_CONTENT_TYPE_REGEX)
				.expect(400);
			expect(resp.body.success).toEqual(false);
			expect(resp.body.error).toMatchObject({
				name: "ZodValidationError",
			});
		});

		it.each([
			[Array(100).fill("sponsor"), ["sponsor"]],
			[
				["intro", "intro", "outro"],
				["intro", "outro"],
			],
			[
				[
					"sponsor",
					"intro",
					"outro",
					"interaction",
					"selfpromo",
					"music_offtopic",
					"preview",
				],
				[
					"sponsor",
					"intro",
					"outro",
					"interaction",
					"selfpromo",
					"music_offtopic",
					"preview",
				],
			],
			[[], []],
		])(
			"should update autoSkipSegmentCategories with only unique valid auto-skip segment categories",
			async (requestAutoSkipSegmentCategories, savedAutoSkipSegmentCategories) => {
				const resp = await request(app)
					.patch("/api/room/foo")
					.auth(token, { type: "bearer" })
					.send({
						autoSkipSegmentCategories: requestAutoSkipSegmentCategories,
					})
					.expect("Content-Type", JSON_CONTENT_TYPE_REGEX)
					.expect(200);
				expect(resp.body.success).toEqual(true);
				const roomResult = await roommanager.getRoom("foo");
				expect(_.pick(roomResult.value, "autoSkipSegmentCategories")).toMatchObject({
					autoSkipSegmentCategories: savedAutoSkipSegmentCategories,
				});
			},
		);
	});

	describe("PATCH /api/room/:name/queue", () => {
		let getSessionInfoSpy: MockInstance;
		let validateSpy: MockInstance;

		beforeAll(async () => {
			getSessionInfoSpy = vi.spyOn(tokens, "getSessionInfo").mockResolvedValue({
				isLoggedIn: false,
				username: "test",
			});
			validateSpy = vi.spyOn(tokens, "validate").mockResolvedValue(true);
		});

		afterAll(() => {
			getSessionInfoSpy.mockRestore();
			validateSpy.mockRestore();
		});

		afterEach(async () => {
			try {
				await roommanager.unloadRoom("testqueue", UnloadReason.Admin);
			} catch (e) {
				if (!(e instanceof RoomNotFoundException)) {
					throw e;
				}
			}
		});

		it("should update a queue item's subtitleUrl", async () => {
			await roommanager.createRoom({
				name: "testqueue",
				isTemporary: true,
			});
			const room = (await roommanager.getRoom("testqueue")).unwrap();
			await room.queue.enqueue({ service: "direct", id: "foo" });

			const resp = await request(app)
				.patch("/api/room/testqueue/queue")
				.auth(token, { type: "bearer" })
				.set({ Authorization: "Bearer foobar" })
				.send({
					service: "direct",
					id: "foo",
					subtitleUrl: "https://example.com/subtitles.vtt",
				})
				.expect("Content-Type", JSON_CONTENT_TYPE_REGEX)
				.expect(200);

			expect(resp.body.success).toEqual(true);

			const updatedRoom = (await roommanager.getRoom("testqueue")).unwrap();
			expect(updatedRoom.queue.items).toEqual(
				expect.arrayContaining([
					expect.objectContaining({
						service: "direct",
						id: "foo",
						subtitleUrl: "https://example.com/subtitles.vtt",
					}),
				]),
			);
		});

		it("should update a queue item's subtitleUrl to an .ass file", async () => {
			await roommanager.createRoom({
				name: "testqueue",
				isTemporary: true,
			});
			const room = (await roommanager.getRoom("testqueue")).unwrap();
			await room.queue.enqueue({ service: "direct", id: "foo" });

			const resp = await request(app)
				.patch("/api/room/testqueue/queue")
				.auth(token, { type: "bearer" })
				.set({ Authorization: "Bearer foobar" })
				.send({
					service: "direct",
					id: "foo",
					subtitleUrl: "https://example.com/subtitles.ass",
				})
				.expect("Content-Type", JSON_CONTENT_TYPE_REGEX)
				.expect(200);

			expect(resp.body.success).toEqual(true);

			const updatedRoom = (await roommanager.getRoom("testqueue")).unwrap();
			expect(updatedRoom.queue.items).toEqual(
				expect.arrayContaining([
					expect.objectContaining({
						service: "direct",
						id: "foo",
						subtitleUrl: "https://example.com/subtitles.ass",
					}),
				]),
			);
		});

		it("should fail if the subtitleUrl has an unsupported extension", async () => {
			await roommanager.createRoom({
				name: "testqueue",
				isTemporary: true,
			});
			const room = (await roommanager.getRoom("testqueue")).unwrap();
			await room.queue.enqueue({ service: "direct", id: "foo" });

			const resp = await request(app)
				.patch("/api/room/testqueue/queue")
				.auth(token, { type: "bearer" })
				.set({ Authorization: "Bearer foobar" })
				.send({
					service: "direct",
					id: "foo",
					subtitleUrl: "https://example.com/subtitles.srt",
				})
				.expect("Content-Type", JSON_CONTENT_TYPE_REGEX)
				.expect(400);

			expect(resp.body.success).toEqual(false);
			expect(resp.body.error).toMatchObject({
				name: "UnsupportedSubtitleType",
			});
		});

		it("should fail if the request body is invalid", async () => {
			await roommanager.createRoom({
				name: "testqueue",
				isTemporary: true,
			});

			const resp = await request(app)
				.patch("/api/room/testqueue/queue")
				.auth(token, { type: "bearer" })
				.set({ Authorization: "Bearer foobar" })
				.send({ service: "direct", id: "foo", subtitleUrl: 123 })
				.expect("Content-Type", JSON_CONTENT_TYPE_REGEX)
				.expect(400);

			expect(resp.body.success).toEqual(false);
			expect(resp.body.error).toMatchObject({
				name: "ZodValidationError",
			});
		});
	});
});
