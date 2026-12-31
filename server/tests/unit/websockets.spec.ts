import { describe, expect, it, vi } from "vitest";
import type WebSocket from "ws";
import { EventEmitter } from "node:events";
import { RoomRequestType, ServerMessageSchema } from "ott-common/models/messages.js";
import { OttWebsocketError } from "ott-common/models/types.js";
import { BalancerConnectionReal } from "../../balancer.js";
import { DirectClient } from "../../client.js";
import { Room } from "../../room.js";

const chat = { action: "req", request: { type: RoomRequestType.ChatRequest, text: "hello" } };
const invalid = { action: "req", request: { type: RoomRequestType.ChatRequest, text: false } };

describe("WebSocket messages", () => {
	it("dispatches only validated direct messages and handles authentication separately", () => {
		const socket = new EventEmitter() as WebSocket;
		const client = new DirectClient("room", socket);
		const handler = vi.fn();
		client.on("message", handler);
		const auth = vi.spyOn(client, "auth").mockResolvedValue();
		socket.emit("message", "{");
		socket.emit("message", JSON.stringify(invalid));
		socket.emit("message", JSON.stringify({ action: "auth", token: "token" }));
		socket.emit("message", Buffer.from(JSON.stringify({ ...chat, extra: true })));
		expect(auth).toHaveBeenCalledWith("token");
		expect(handler).toHaveBeenCalledTimes(1);
		expect(handler).toHaveBeenCalledWith(client, chat);
	});

	it("keeps the missing token close code for invalid authentication", () => {
		const client = new DirectClient("room", new EventEmitter() as WebSocket);
		const kick = vi.spyOn(client, "kick").mockReturnValue(undefined);
		client.onData(JSON.stringify({ action: "auth", token: null }));
		expect(kick).toHaveBeenCalledWith(OttWebsocketError.MISSING_TOKEN);
	});

	it("validates both the balancer envelope and the forwarded message", () => {
		const socket = new EventEmitter() as WebSocket;
		const connection = new BalancerConnectionReal(socket);
		const handler = vi.fn();
		connection.on("message", handler);
		const forward = (payload: unknown) => ({
			type: "client_msg",
			payload: { client_id: "client", payload },
		});
		socket.emit("message", "{");
		socket.emit("message", JSON.stringify({ type: "join", payload: null }));
		socket.emit(
			"message",
			JSON.stringify({ type: "join", payload: { room: "room", client: "client" } }),
		);
		socket.emit("message", JSON.stringify(forward(invalid)));
		socket.emit("message", JSON.stringify(forward(chat)));
		expect(handler).toHaveBeenCalledTimes(1);
		expect(handler).toHaveBeenCalledWith(forward(chat));
	});

	it("accepts a full serialized room sync without dropping fields", () => {
		const room = new Room({ name: "test" });
		const message = { action: "sync", ...JSON.parse(room.serializeSyncableState()) };
		expect(ServerMessageSchema.parse(message)).toEqual(message);
	});
});
