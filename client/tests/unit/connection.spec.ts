import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "vue";
import { OttRoomConnectionPlugin, useConnection } from "@/plugins/connection";

describe("room connection", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it("drops malformed frames before dispatch and handles the next valid message", () => {
		const socket = new EventTarget();
		vi.stubGlobal(
			"WebSocket",
			vi.fn(() => socket),
		);
		vi.spyOn(console, "error").mockReturnValue(undefined);
		const app = createApp({}).use(OttRoomConnectionPlugin);
		const connection = app.runWithContext(useConnection);
		const handler = vi.fn();
		connection.addMessageHandler("sync", handler);
		connection.connect("room");

		for (const data of [
			"{",
			'{"action":"sync","isPlaying":1}',
			'{"action":"sync","isPlaying":true}',
		]) {
			socket.dispatchEvent(new MessageEvent("message", { data }));
		}

		expect(handler).toHaveBeenCalledTimes(1);
		expect(handler).toHaveBeenCalledWith({ action: "sync", isPlaying: true });
	});
});
