import { computed } from "vue";
import { useStore } from "@/store";

/**
 * iPhone Safari does not implement the Fullscreen API for anything other than `<video>` elements,
 * so `requestFullscreen` is missing there.
 */
function isNativeFullscreenSupported(): boolean {
	return (
		!!document.fullscreenEnabled &&
		typeof document.documentElement.requestFullscreen === "function"
	);
}

/**
 * Fullscreen for the room. Uses the Fullscreen API when it's available. If it's missing, or the
 * request is rejected, it falls back to "pseudo-fullscreen", where the room layout fills the
 * viewport but the browser chrome stays visible.
 */
export function useRoomFullscreen() {
	const store = useStore();
	const isFullscreen = computed(() => store.state.fullscreen);

	function setPseudoFullscreen(active: boolean): void {
		store.commit("SET_FULLSCREEN", active);
		// The rest of the room is still rendered below the player, so stop the page from scrolling
		// the player (and its exit button) out of view.
		document.documentElement.classList.toggle("pseudo-fullscreen", active);
	}

	async function enter(): Promise<void> {
		if (isNativeFullscreenSupported()) {
			try {
				// the `fullscreenchange` listener in App.vue updates the store
				await document.documentElement.requestFullscreen();
				window.scrollTo({ top: 0 });
				return;
			} catch (e) {
				// rejected when the request isn't triggered by a user gesture, or the user denies it
				console.warn("Fullscreen request failed, falling back to pseudo-fullscreen", e);
			}
		}
		setPseudoFullscreen(true);
		window.scrollTo({ top: 0 });
	}

	async function exit(): Promise<void> {
		if (document.fullscreenElement) {
			await document.exitFullscreen();
		} else {
			setPseudoFullscreen(false);
		}
	}

	async function toggle(): Promise<void> {
		if (isFullscreen.value) {
			await exit();
		} else {
			await enter();
		}
	}

	return { isFullscreen, enter, exit, toggle };
}
