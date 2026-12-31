import { describe, expect, it } from "vitest";
import {
	ClientMessageSchema,
	RoomRequestType,
	ServerMessageSchema,
} from "../../models/messages.js";
import { PlayerStatus, Role } from "../../models/types.js";
import { Grants } from "../../permissions.js";

const user = {
	id: "client",
	name: "Sam",
	isLoggedIn: false,
	role: Role.UnregisteredUser,
	status: PlayerStatus.ready,
};
const video = { service: "youtube", id: "video", startAt: 10, endAt: 30 };
const event = {
	action: "event",
	user: { name: user.name, isLoggedIn: user.isLoggedIn },
	request: { type: RoomRequestType.SkipRequest },
	additional: { video, prevPosition: 15 },
};

describe("ClientMessageSchema", () => {
	it.each([
		{ type: RoomRequestType.JoinRequest, info: { id: user.id } },
		{ type: RoomRequestType.LeaveRequest },
		{ type: RoomRequestType.UpdateUser, info: { id: user.id, status: user.status } },
	])("allows internal request $type only in server events", request => {
		const message = { ...event, request };
		expect(ServerMessageSchema.parse(message)).toEqual(message);
		expect(ClientMessageSchema.safeParse({ action: "req", request }).success).toBe(false);
	});

	it.each([
		{ action: "auth", token: "token" },
		{ action: "status", status: PlayerStatus.buffering },
		{ action: "kickme", reason: 1000 },
		{ action: "notify", message: "usernameChanged" },
		{ action: "req", request: { type: RoomRequestType.PlaybackRequest, state: true } },
		{ action: "req", request: { type: RoomRequestType.PlayNowRequest, video } },
		{
			action: "req",
			request: {
				type: RoomRequestType.PlayNowRequest,
				video: { ...video, subtitleUrl: "https://example.com/captions.vtt" },
			},
		},
		{ action: "req", request: { type: RoomRequestType.AddRequest, video } },
		{ action: "req", request: { type: RoomRequestType.AddRequest, videos: [video] } },
		{
			action: "req",
			request: { type: RoomRequestType.AddRequest, url: "https://example.com/video" },
		},
		{ action: "req", request: { type: RoomRequestType.UndoRequest, event } },
	])("parses $action", message => {
		expect(ClientMessageSchema.parse(message)).toEqual(message);
	});

	it("restores serialized grants for the room settings handler", () => {
		const message = ClientMessageSchema.parse({
			action: "req",
			request: {
				type: RoomRequestType.ApplySettingsRequest,
				settings: { grants: [[Role.Moderator, 1]] },
			},
		});
		expect(message).toMatchObject({ request: { settings: { grants: expect.any(Grants) } } });
	});

	it.each([
		{ action: "unknown" },
		{ action: "auth", token: null },
		{ action: "status", status: "playing" },
		{ action: "notify", message: "unknown" },
		{ action: "kickme", reason: 1006 },
		{ action: "req", request: null },
		{ action: "req", request: { type: 999 } },
		{ action: "req", request: { type: RoomRequestType.SeekRequest, value: "12" } },
		{ action: "req", request: { type: RoomRequestType.SeekRequest, value: -1 } },
		{ action: "req", request: { type: RoomRequestType.AddRequest } },
		{ action: "req", request: { type: RoomRequestType.AddRequest, videos: [] } },
		{
			action: "req",
			request: { type: RoomRequestType.PlayNowRequest, video: { ...video, subtitleUrl: "" } },
		},
		{
			action: "req",
			request: {
				type: RoomRequestType.PlayNowRequest,
				video: { ...video, subtitleUrl: "invalid" },
			},
		},
		{
			action: "req",
			request: { type: RoomRequestType.PromoteRequest, targetClientId: "a", role: 9 },
		},
		{
			action: "req",
			request: { type: RoomRequestType.UndoRequest, event: { ...event, request: {} } },
		},
	])("rejects invalid client messages %#", message => {
		expect(ClientMessageSchema.safeParse(message).success).toBe(false);
	});
});

describe("ServerMessageSchema", () => {
	it("accepts an undo event but rejects an undo targeting it", () => {
		const undoEvent = { ...event, request: { type: RoomRequestType.UndoRequest, event } };
		expect(ServerMessageSchema.parse(undoEvent)).toEqual(undoEvent);
		const request = { type: RoomRequestType.UndoRequest, event: undoEvent };
		expect(ClientMessageSchema.safeParse({ action: "req", request }).success).toBe(false);
	});

	it.each([
		{ action: "sync", currentSource: null, prevQueue: null, queue: [video] },
		{ action: "sync", voteCounts: [["video", 3]], votesToSkip: ["client"] },
		{ action: "user", update: { kind: "init", value: [user] } },
		{ action: "user", update: { kind: "update", value: { id: user.id, status: user.status } } },
		{ action: "user", update: { kind: "remove", value: user.id } },
		{ action: "chat", from: user, text: "hello", sentAt: 123 },
		event,
		{ action: "eventcustom", text: "hello" },
		{ action: "announcement", text: "hello" },
		{ action: "you", info: { id: user.id } },
		{ action: "unload" },
	])("parses $action", message => {
		expect(ServerMessageSchema.parse(message)).toEqual(message);
	});

	it.each([
		{ action: "sync", queue: [{ ...video, service: "unknown" }] },
		{ action: "sync", queue: [{ ...video, description: null }] },
		{ action: "sync", grants: [[Role.Moderator, "invalid"]] },
		{ action: "sync", videoSegments: [{}] },
		{ action: "user", update: { kind: "update", value: { name: "Sam" } } },
		{ action: "chat", from: user, text: "hello" },
		{ ...event, request: { type: RoomRequestType.AddRequest } },
		{ ...event, additional: { prevPosition: "yesterday" } },
	])("rejects invalid server messages %#", message => {
		expect(ServerMessageSchema.safeParse(message).success).toBe(false);
	});
});
