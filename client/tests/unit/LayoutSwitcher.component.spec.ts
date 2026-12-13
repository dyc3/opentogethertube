import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LayoutSwitcher from "@/components/controls/LayoutSwitcher.vue";
import { mountComponent } from "./component-test-utils";

const FULLSCREEN_BUTTON = 'button[aria-label="Toggle fullscreen"]';

function stubFullscreenApi(requestFullscreen: () => Promise<void>) {
	Object.defineProperty(document, "fullscreenEnabled", { configurable: true, value: true });
	Object.defineProperty(document.documentElement, "requestFullscreen", {
		configurable: true,
		value: vi.fn(requestFullscreen),
	});
	return document.documentElement.requestFullscreen;
}

describe("LayoutSwitcher component", () => {
	beforeEach(() => {
		vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
	});

	afterEach(() => {
		vi.restoreAllMocks();
		// jsdom doesn't implement the Fullscreen API, so removing the stubs restores the default
		Reflect.deleteProperty(document, "fullscreenEnabled");
		Reflect.deleteProperty(document.documentElement, "requestFullscreen");
	});

	it("falls back to pseudo-fullscreen when the Fullscreen API is unavailable", async () => {
		const { wrapper, store } = mountComponent(LayoutSwitcher);

		await wrapper.get(FULLSCREEN_BUTTON).trigger("click");
		await vi.waitFor(() => expect(store.state.fullscreen).toBe(true));
		// the page must not scroll the player out of view
		expect(document.documentElement.classList).toContain("pseudo-fullscreen");

		await wrapper.get(FULLSCREEN_BUTTON).trigger("click");
		await vi.waitFor(() => expect(store.state.fullscreen).toBe(false));
		expect(document.documentElement.classList).not.toContain("pseudo-fullscreen");
	});

	it("uses the Fullscreen API when it is available", async () => {
		const requestFullscreen = stubFullscreenApi(() => Promise.resolve());
		const { wrapper, store } = mountComponent(LayoutSwitcher);

		await wrapper.get(FULLSCREEN_BUTTON).trigger("click");

		expect(requestFullscreen).toHaveBeenCalledOnce();
		// the store is updated by the `fullscreenchange` listener in App.vue, not directly
		expect(store.state.fullscreen).toBe(false);
	});

	it("falls back to pseudo-fullscreen when the fullscreen request is rejected", async () => {
		const requestFullscreen = stubFullscreenApi(() => Promise.reject(new Error("denied")));
		vi.spyOn(console, "warn").mockImplementation(() => undefined);
		const { wrapper, store } = mountComponent(LayoutSwitcher);

		await wrapper.get(FULLSCREEN_BUTTON).trigger("click");

		expect(requestFullscreen).toHaveBeenCalledOnce();
		await vi.waitFor(() => expect(store.state.fullscreen).toBe(true));
	});
});
