import { describe, it, expect, beforeAll, afterEach, vi } from "vitest";
import roommanager, { redisStateToState } from "../../roommanager.js";
import { eq } from "drizzle-orm";
import { initDb } from "../../database/client.js";
import { getTestDb } from "./database/test-db.js";
import { Room, type RoomStateFromRedis } from "../../room.js";
import { BehaviorOption, QueueMode, Role, Visibility } from "ott-common/models/types.js";
import dayjs from "dayjs";
import { RoomNotFoundException } from "../../exceptions.js";
import storage from "../../storage.js";
import { VideoQueue } from "../../../server/videoqueue.js";
import { buildClients, redisClient } from "../../redisclient.js";
import { UnloadReason } from "../../generated.js";

async function findDbRoom(name: string) {
	const { db, schema } = getTestDb();
	return (await db.query.rooms.findFirst({ where: eq(schema.rooms.name, name) })) ?? null;
}

async function deleteDbRoom(name: string) {
	const { db, schema } = getTestDb();
	await db.delete(schema.rooms).where(eq(schema.rooms.name, name));
}

describe("Room manager", () => {
	beforeAll(async () => {
		initDb();
		await buildClients();
	});

	afterEach(async () => {
		for (const room of roommanager.rooms) {
			await roommanager.unloadRoom(room.name, UnloadReason.Admin);
		}
		roommanager.clearRooms();
	});

	describe("creating a room", () => {
		it(
			"should never save null to permissions or user role columns",
			async () => {
				const roomName = "foo-76kdf943";
				await roommanager.createRoom({
					name: roomName,
					isTemporary: false,
					title: "asdf1234",
				});
				const room = await findDbRoom(roomName);
				expect(room).not.toBeNull();
				expect(room?.permissions).not.toBeNull();
				expect(room?.permissions).toBeInstanceOf(Array);
				// eslint-disable-next-line vitest/no-conditional-in-test
				if (Array.isArray(room?.permissions)) {
					const roles = room?.permissions.map(p => p[0]);
					expect(roles).not.toContain(Role.Administrator);
					expect(roles).not.toContain(Role.Owner);
				}
				expect(room?.["role-admin"]).toBeInstanceOf(Array);
				expect(room?.["role-mod"]).toBeInstanceOf(Array);
				expect(room?.["role-trusted"]).toBeInstanceOf(Array);
				await deleteDbRoom(roomName);
			},
			{ retry: 2 },
		);

		it(
			"should be able to load saved settings from database",
			async () => {
				const roomName = "foo-a3b5e323";
				await roommanager.createRoom({
					name: roomName,
					isTemporary: false,
					title: "asdf1234",
					description: "0987asdf",
					visibility: Visibility.Unlisted,
					queueMode: QueueMode.Vote,
				});
				const room = await findDbRoom(roomName);
				expect(room).not.toBeNull();
				expect(room).toMatchObject({
					name: roomName,
					title: "asdf1234",
					description: "0987asdf",
					visibility: Visibility.Unlisted,
					queueMode: QueueMode.Vote,
				});
				await deleteDbRoom(roomName);
			},
			{ retry: 2 },
		);
	});

	describe("loading from redis", () => {
		it("should save and load all needed props from redis", async () => {
			await roommanager.createRoom({ name: "test", isTemporary: true });
			const room = (await roommanager.getRoom("test")).unwrap();
			room.userRoles.get(Role.TrustedUser)?.add(8).add(10).add(12);
			room.userRoles.get(Role.Moderator)?.add(87).add(23);
			room.userRoles.get(Role.Administrator)?.add(9);
			room.grants.setRoleGrants(Role.UnregisteredUser, 1234);
			room.currentSource = { service: "direct", id: "video" };
			room.queue = new VideoQueue([
				{ service: "direct", id: "video2" },
				{ service: "direct", id: "video3" },
				{ service: "direct", id: "video4" },
			]);
			room.isPlaying = true;
			room._playbackStart = dayjs().subtract(10, "second");
			room.playbackPosition = 10;

			const text = room.serializeState();
			const options = JSON.parse(text) as RoomStateFromRedis;
			const loadedRoom = new Room(redisStateToState(options));
			// HACK: room constructor sets the on dirty callback, so we manually remove it here
			loadedRoom.queue.onDirty(undefined);

			expect(loadedRoom.name).toEqual(room.name);
			expect(loadedRoom.owner).toEqual(room.owner);
			expect(loadedRoom.hasOwner).toEqual(room.hasOwner);
			expect(loadedRoom.userRoles).toEqual(room.userRoles);
			expect(loadedRoom.grants).toEqual(room.grants);
			expect(loadedRoom.currentSource).toEqual(room.currentSource);
			expect(loadedRoom.queue).toEqual(room.queue);
			expect(loadedRoom.isPlaying).toEqual(room.isPlaying);
			expect(loadedRoom.playbackPosition).toEqual(room.playbackPosition);
			expect(loadedRoom._playbackStart).toEqual(room._playbackStart);
			expect(loadedRoom.realPlaybackPosition).toBeCloseTo(20, 1);
		});

		it("should preserve empty prevQueue on unload and reload when current queue is empty", async () => {
			const roomName = "test-prevqueue-empty";
			try {
				await roommanager.createRoom({ name: roomName, isTemporary: false });
				const room = (await roommanager.getRoom(roomName)).unwrap();

				room.prevQueue = [{ service: "direct", id: "foo" }];
				room.queue = new VideoQueue([]);

				await room.sync();

				let dbRoom = await findDbRoom(roomName);
				expect(dbRoom).not.toBeNull();
				expect(dbRoom?.prevQueue).toEqual([{ service: "direct", id: "foo" }]);

				// prevQueue becomes null in "room.onBeforeUnload()" if prevQueue.length is 0
				await roommanager.unloadRoom(roomName, UnloadReason.Keepalive);

				dbRoom = await findDbRoom(roomName);
				expect(dbRoom).not.toBeNull();
				expect(dbRoom?.prevQueue).toBeNull();

				const loaded = (await roommanager.getRoom(roomName)).unwrap();
				expect(loaded.prevQueue).toBeNull();
			} finally {
				await deleteDbRoom(roomName);
			}
		});

		it("should preserve redis state when commanded to unload", async () => {
			const roomName = "test-commanded-unload-preserve-redis";
			await roommanager.createRoom({ name: roomName, isTemporary: true });
			const room = (await roommanager.getRoom(roomName)).unwrap();
			await room.queue.enqueue({ service: "direct", id: "video" });
			await room.sync();
			await room.saveStateToRedisDebounced.flush();

			expect(await redisClient.exists(`room:${roomName}`)).toEqual(1);

			await roommanager.unloadRoom(roomName, UnloadReason.Commanded);

			expect(await redisClient.exists(`room:${roomName}`)).toEqual(1);

			const loaded = (await roommanager.getRoom(roomName)).unwrap();
			expect(loaded.queue.items).toEqual([{ service: "direct", id: "video" }]);
		});

		it("should recover the current queue from the database after abrupt loss", async () => {
			const roomName = "test-abrupt-room-loss";
			try {
				await roommanager.createRoom({
					name: roomName,
					isTemporary: false,
					restoreQueueBehavior: BehaviorOption.Always,
				});
				const room = (await roommanager.getRoom(roomName)).unwrap();
				room.currentSource = { service: "direct", id: "video1" };
				room.queue = new VideoQueue([
					{ service: "direct", id: "video2" },
					{ service: "direct", id: "video3" },
				]);
				await room.sync();
				const saved = await findDbRoom(roomName);
				expect(saved?.prevQueue).toEqual([
					{ service: "direct", id: "video1", startAt: 0 },
					{ service: "direct", id: "video2" },
					{ service: "direct", id: "video3" },
				]);

				// Simulate an abrupt monolith loss after its Redis snapshot has expired.
				roommanager.clearRooms();
				await redisClient.del(`room:${roomName}`);
				const loaded = (await roommanager.getRoom(roomName)).unwrap();
				await loaded.update();
				expect(loaded.currentSource).toEqual({
					service: "direct",
					id: "video1",
					startAt: 0,
				});
				expect(loaded.queue.items).toEqual([
					{ service: "direct", id: "video2" },
					{ service: "direct", id: "video3" },
				]);
			} finally {
				await redisClient.del(`room:${roomName}`);
				await deleteDbRoom(roomName);
			}
		});

		it("should clear the database recovery queue when the current queue is emptied", async () => {
			const roomName = "test-empty-recovery-queue";
			try {
				await roommanager.createRoom({ name: roomName, isTemporary: false });
				const room = (await roommanager.getRoom(roomName)).unwrap();
				await room.queue.enqueue({ service: "direct", id: "video" });
				await room.sync();
				expect((await findDbRoom(roomName))?.prevQueue).toEqual([
					{ service: "direct", id: "video" },
				]);

				await room.queue.dequeue();
				await room.sync();
				expect((await findDbRoom(roomName))?.prevQueue).toBeNull();
			} finally {
				await redisClient.del(`room:${roomName}`);
				await deleteDbRoom(roomName);
			}
		});
	});

	it("should not load the room if it is not already loaded in memory", async () => {
		const getRoomByNameSpy = vi.spyOn(storage, "getRoomByName").mockResolvedValue(null);
		const result = await roommanager.getRoom("test", {
			mustAlreadyBeLoaded: true,
		});
		expect(result.ok).toEqual(false);
		expect(result.value).toBeInstanceOf(RoomNotFoundException);
		expect(getRoomByNameSpy).not.toHaveBeenCalled();
		await roommanager.createRoom({ name: "test", isTemporary: true });
		const result2 = await roommanager.getRoom("test", {
			mustAlreadyBeLoaded: true,
		});
		expect(result2.ok).toEqual(true);
		expect(getRoomByNameSpy).not.toHaveBeenCalled();
		getRoomByNameSpy.mockRestore();
	});

	it("should ignore a duplicate commanded unload", async () => {
		const roomName = "test-duplicate-commanded-unload";
		await roommanager.createRoom({ name: roomName, isTemporary: true });

		await roommanager.unloadRoom(roomName, UnloadReason.Commanded);

		await expect(
			roommanager.unloadRoom(roomName, UnloadReason.Commanded),
		).resolves.toBeUndefined();
	});
});
