import { beforeEach, describe, expect, it, vi } from "vitest";
import RoomList from "@/views/RoomList.vue";
import { mountComponent } from "./component-test-utils";

const { API } = vi.hoisted(() => ({
	API: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

vi.mock("@/common-http", () => ({ API }));

const room = { name: "foo", description: "", isTemporary: false, users: 1, currentSource: null };
const user = { username: "foo", loggedIn: true, discordLinked: false };
const loadFailed = '[data-cy="room-list-load-failed"]';

describe("RoomList component", () => {
	beforeEach(() => {
		vi.resetAllMocks();
		vi.spyOn(console, "error").mockImplementation(() => undefined);
	});

	it("shows that the rooms failed to load instead of an empty list", async () => {
		API.get.mockRejectedValueOnce(new Error("Unauthorized"));
		const { wrapper } = mountComponent(RoomList);
		await vi.waitFor(() => expect(wrapper.find(loadFailed).exists()).toBe(true));

		expect(wrapper.text()).not.toContain("No rooms right now...");
		expect(wrapper.find("button").exists()).toBe(false);
	});

	it("loads the rooms after logging in if they failed to load", async () => {
		API.get.mockRejectedValueOnce(new Error("Unauthorized"));
		const { wrapper, store } = mountComponent(RoomList);
		await vi.waitFor(() => expect(wrapper.find(loadFailed).exists()).toBe(true));

		API.get.mockResolvedValueOnce({ data: [room] });
		store.commit("LOGIN", user);
		await vi.waitFor(() => expect(wrapper.find('a[href="/room/foo"]').exists()).toBe(true));

		expect(wrapper.find(loadFailed).exists()).toBe(false);
		expect(API.get).toHaveBeenCalledTimes(2);
	});

	it("does not load the rooms again after logging in if they already loaded", async () => {
		API.get.mockResolvedValue({ data: [] });
		const { wrapper, store } = mountComponent(RoomList);
		await vi.waitFor(() => expect(wrapper.text()).toContain("No rooms right now..."));

		store.commit("LOGIN", user);
		await wrapper.vm.$nextTick();
		expect(API.get).toHaveBeenCalledTimes(1);
	});
});
