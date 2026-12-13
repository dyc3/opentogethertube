import { afterEach, describe, expect, it } from "vitest";
import { RoomRequestType } from "ott-common/models/messages";
import VideoSettings from "@/components/controls/VideoSettings.vue";
import { useCaptions, usePlaybackRate } from "@/components/composables";
import { mountComponent } from "./component-test-utils";

function findMenuItem(text: string): HTMLButtonElement | undefined {
	return [...document.body.querySelectorAll<HTMLButtonElement>("button.menu-item")].find(b =>
		b.textContent?.includes(text),
	);
}

describe("VideoSettings component", () => {
	afterEach(() => {
		usePlaybackRate().availablePlaybackRates.value = [1];
		usePlaybackRate().playbackRate.value = 1;
		useCaptions().isCaptionsEnabled.value = false;
	});

	it("only shows the volume, captions and playback speed items when compact", async () => {
		const { wrapper } = mountComponent(VideoSettings);
		await wrapper.get('button[aria-label="Player settings"]').trigger("click");

		expect(findMenuItem("Quality")).toBeDefined();
		expect(document.body.querySelector('[data-cy="settings-volume"]')).toBeNull();
		expect(findMenuItem("Show captions")).toBeUndefined();
		expect(findMenuItem("Playback speed")).toBeUndefined();
	});

	it("shows a volume slider in the compact menu", async () => {
		const { wrapper } = mountComponent(VideoSettings, { props: { compact: true } });
		await wrapper.get('button[aria-label="Player settings"]').trigger("click");

		const slider = document.body.querySelector('[data-cy="settings-volume"] [role="slider"]');
		expect(slider?.getAttribute("aria-valuenow")).toBe("100");
	});

	it("toggles captions from the compact menu", async () => {
		const { wrapper, store } = mountComponent(VideoSettings, { props: { compact: true } });
		// YouTube doesn't list its caption tracks, but captions can still be toggled
		store.state.room.currentSource = { service: "youtube", id: "abc" } as never;
		await wrapper.get('button[aria-label="Player settings"]').trigger("click");

		const item = findMenuItem("Show captions");
		expect(item?.disabled).toBe(false);
		expect(item?.textContent).toContain("Off");

		item?.click();
		await wrapper.vm.$nextTick();

		expect(useCaptions().isCaptionsEnabled.value).toBe(true);
		expect(findMenuItem("Show captions")?.textContent).toContain("On");
	});

	it("changes the playback speed from the compact menu", async () => {
		const playbackRate = usePlaybackRate();
		playbackRate.availablePlaybackRates.value = [0.5, 1, 1.5, 2];
		const { wrapper, connection } = mountComponent(VideoSettings, {
			props: { compact: true },
		});
		await wrapper.get('button[aria-label="Player settings"]').trigger("click");

		expect(findMenuItem("Playback speed")?.textContent).toContain("1x");
		findMenuItem("Playback speed")?.click();
		await wrapper.vm.$nextTick();
		findMenuItem("1.5x")?.click();

		expect(connection.sent).toEqual([
			{
				action: "req",
				request: { type: RoomRequestType.PlaybackSpeedRequest, speed: 1.5 },
			},
		]);
	});
});
