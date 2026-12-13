<template>
	<Popover v-model:open="isMenuOpen" @update:open="onOpenChange">
		<PopoverTrigger as-child>
			<Button
				variant="ghost"
				size="icon"
				class="media-control"
				:aria-label="$t('room.player-settings')"
			>
				<Icon :icon="mdiCog" class="size-5" />
			</Button>
		</PopoverTrigger>

		<PopoverContent
			side="top"
			align="center"
			class="max-h-(--reka-popover-content-available-height) w-auto min-w-[260px] overflow-y-auto p-1"
		>
			<Transition name="menu-resize" mode="out-in">
				<!-- HACK: For some reason, safari really doesn't like typescript enums. As a result, we are forced to not use the enums, and use their literal values instead. -->
				<!-- Main menu -->
				<div v-if="currentMenu === 'main'" key="main" class="menu-content">
					<!-- These replace the volume slider and the captions and playback speed buttons that are hidden in compact controls -->
					<template v-if="compact">
						<div class="menu-item cursor-default" data-cy="settings-volume">
							<Icon :icon="mdiVolumeHigh" class="size-5 shrink-0" />
							<span class="font-medium">{{ $t("room.volume") }}</span>
							<Slider
								class="ml-4 min-h-8 flex-1"
								:aria-label="$t('room.volume')"
								:model-value="[volume.volume.value]"
								:min="0"
								:max="100"
								:step="1"
								@update:model-value="v => setVolume(v?.[0] ?? 0)"
							/>
						</div>

						<button
							type="button"
							class="menu-item"
							:disabled="!canToggleCaptions"
							@click="toggleCaptions()"
						>
							<Icon
								:icon="
									captions.isCaptionsEnabled.value
										? mdiClosedCaption
										: mdiClosedCaptionOutline
								"
								class="size-5 shrink-0"
							/>
							<div class="menu-item-content">
								<span>{{ $t("room.show-captions") }}</span>
								<span class="menu-item-value">
									{{
										captions.isCaptionsEnabled.value
											? $t("room.toggle-on")
											: $t("room.toggle-off")
									}}
								</span>
							</div>
						</button>

						<button
							type="button"
							class="menu-item"
							:disabled="!playbackRate.isPlaybackRateSupported.value"
							@click="navigateToMenu('speed')"
						>
							<Icon :icon="mdiPlaySpeed" class="size-5 shrink-0" />
							<div class="menu-item-content">
								<span>{{ $t("room.playback-speed") }}</span>
								<span class="menu-item-value">
									{{ formatPlaybackRate(playbackRate.playbackRate.value) }}
								</span>
							</div>
							<Icon :icon="mdiChevronRight" class="size-5 shrink-0" />
						</button>
					</template>

					<button
						type="button"
						class="menu-item"
						:disabled="!isCaptionsSupported"
						@click="navigateToMenu('subtitle')"
					>
						<Icon :icon="mdiClosedCaptionOutline" class="size-5 shrink-0" />
						<div class="menu-item-content">
							<span>{{ $t("room.subtitles") }}</span>
							<span v-if="currentSubtitleDisplay" class="menu-item-value">
								{{ currentSubtitleDisplay }}
							</span>
						</div>
						<Icon :icon="mdiChevronRight" class="size-5 shrink-0" />
					</button>

					<button
						type="button"
						class="menu-item"
						:disabled="!isQualitySupported"
						@click="navigateToMenu('quality')"
					>
						<Icon :icon="mdiTune" class="size-5 shrink-0" />
						<div class="menu-item-content">
							<span>{{ $t("room.quality") }}</span>
							<span class="menu-item-value">
								{{ currentQualityDisplay }}
							</span>
						</div>
						<Icon :icon="mdiChevronRight" class="size-5 shrink-0" />
					</button>
				</div>

				<!-- Quality submenu -->
				<div v-else-if="currentMenu === 'quality'" key="quality" class="menu-content">
					<button
						type="button"
						class="menu-item menu-header"
						@click="navigateToMenu('main')"
					>
						<Icon :icon="mdiChevronLeft" class="size-5 shrink-0" />
						<span>{{ $t("room.quality") }}</span>
					</button>

					<button
						v-if="qualities.isAutoQualitySupported.value"
						type="button"
						class="menu-item"
						:class="{ 'menu-item-active': isAutoQualityActive }"
						@click="selectQuality(-1)"
					>
						{{ autoQualityDisplay }}
					</button>

					<button
						v-for="(quality, idx) in qualities.videoTracks.value"
						:key="idx"
						type="button"
						class="menu-item"
						:class="{ 'menu-item-active': idx === qualities.currentVideoTrack.value }"
						@click="selectQuality(idx)"
					>
						{{ formatQuality(quality) }}
					</button>
				</div>

				<!-- Playback speed submenu -->
				<div v-else-if="currentMenu === 'speed'" key="speed" class="menu-content">
					<button
						type="button"
						class="menu-item menu-header"
						@click="navigateToMenu('main')"
					>
						<Icon :icon="mdiChevronLeft" class="size-5 shrink-0" />
						<span>{{ $t("room.playback-speed") }}</span>
					</button>

					<button
						v-for="rate in playbackRate.availablePlaybackRates.value"
						:key="rate"
						type="button"
						class="menu-item font-mono"
						:class="{ 'menu-item-active': rate === playbackRate.playbackRate.value }"
						@click="selectPlaybackRate(rate)"
					>
						{{ formatPlaybackRate(rate) }}
					</button>
				</div>

				<!-- Subtitle submenu -->
				<div v-else-if="currentMenu === 'subtitle'" key="subtitle" class="menu-content">
					<button
						type="button"
						class="menu-item menu-header"
						@click="navigateToMenu('main')"
					>
						<Icon :icon="mdiChevronLeft" class="size-5 shrink-0" />
						<span>{{ $t("room.subtitles") }}</span>
					</button>

					<button
						v-for="(track, idx) in captions.captionsTracks.value"
						:key="idx"
						type="button"
						class="menu-item"
						:class="{ 'menu-item-active': isSubtitleTrackActive(idx) }"
						@click="selectSubtitleTrack(idx)"
					>
						<span class="menu-item-content">{{ formatCaption(track) }}</span>
						<Icon
							v-if="track.kind === 'captions'"
							:icon="mdiClosedCaption"
							class="size-5 shrink-0"
						/>
					</button>
				</div>
			</Transition>
		</PopoverContent>
	</Popover>
</template>

<script lang="ts" setup>
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Slider } from "@/components/ui/slider";
import { ref, computed } from "vue";
import {
	useCanToggleCaptions,
	useCaptions,
	usePlaybackRate,
	useQualities,
	useVolume,
} from "../composables";
import {
	mdiCog,
	mdiClosedCaptionOutline,
	mdiClosedCaption,
	mdiTune,
	mdiChevronLeft,
	mdiChevronRight,
	mdiPlaySpeed,
	mdiVolumeHigh,
} from "@mdi/js";
import { formatPlaybackRate, getFriendlyResolutionLabel } from "@/util/misc";
import type { VideoTrack, CaptionTrack } from "@/models/media-tracks";
import { useConnection } from "@/plugins/connection";
import { useRoomApi } from "@/util/roomapi";

defineProps<{
	/** Adds the controls that are hidden from the control bar when it's compact. */
	compact?: boolean;
}>();

// Menu types - using literal string values instead of enum due to Safari compatibility issues
const currentMenu = ref<"main" | "quality" | "subtitle" | "speed">("main");
const isMenuOpen = ref<boolean>(false);

const roomApi = useRoomApi(useConnection());
const qualities = useQualities();
const captions = useCaptions();
const playbackRate = usePlaybackRate();
const canToggleCaptions = useCanToggleCaptions();
const volume = useVolume();

const isQualitySupported = computed(
	() => qualities.isQualitySupported.value && qualities.videoTracks.value.length > 0,
);

const isCaptionsSupported = computed(
	() => captions.isCaptionsSupported.value && captions.captionsTracks.value.length > 0,
);

const currentSubtitleDisplay = computed(() => {
	const isEnabled =
		isCaptionsSupported.value &&
		captions.isCaptionsEnabled.value &&
		captions.currentTrack.value !== null;
	const track = captions.captionsTracks.value[captions.currentTrack.value || 0];
	return isEnabled ? formatCaption(track) : "disabled";
});

function formatCaption(track: CaptionTrack): string {
	const localiedLabel =
		track.srclang &&
		new Intl.DisplayNames([track.srclang], { type: "language", fallback: "none" }).of(
			track.srclang,
		);
	const label = track.label ?? localiedLabel ?? track.srclang ?? "unknown";
	return label;
}

function formatQuality(videoTrack: VideoTrack): string {
	const resolution = videoTrack.label ?? getFriendlyResolutionLabel(videoTrack);
	return `${resolution}p`;
}

const autoQualityDisplay = computed(() => {
	const hasActiveQuality =
		qualities.currentVideoTrack.value === -1 &&
		qualities.videoTracks.value.length > 0 &&
		qualities.currentActiveQuality.value !== null;

	const currentQuality = qualities.videoTracks.value[qualities.currentActiveQuality.value!];
	return hasActiveQuality ? `Auto (${formatQuality(currentQuality)})` : "Auto";
});

const currentQualityDisplay = computed(() => {
	if (!isQualitySupported.value) {
		return "disabled";
	}

	const isAutoQualitySupported = qualities.isAutoQualitySupported.value;
	const currentTrack = qualities.currentVideoTrack.value;
	if (isAutoQualitySupported && currentTrack === -1) {
		return autoQualityDisplay.value;
	}

	const currentQuality = qualities.videoTracks.value[currentTrack];
	if (currentTrack >= 0 && currentQuality) {
		return formatQuality(currentQuality);
	}

	return "";
});

const isAutoQualityActive = computed(() => qualities.currentVideoTrack.value === -1);

function isSubtitleTrackActive(track: number): boolean {
	return captions.isCaptionsEnabled.value && track === captions.currentTrack.value;
}

function navigateToMenu(menu): void {
	currentMenu.value = menu;
}

function resetToMainMenu(): void {
	currentMenu.value = "main";
}

function onOpenChange(open: boolean): void {
	if (!open) {
		resetToMainMenu();
	}
}

function closeMenu(): void {
	isMenuOpen.value = false;
	resetToMainMenu();
}

function selectQuality(idx: number): void {
	qualities.currentVideoTrack.value = idx;
	closeMenu();
}

function setVolume(value: number): void {
	volume.volume.value = value;
}

function toggleCaptions(): void {
	captions.isCaptionsEnabled.value = !captions.isCaptionsEnabled.value;
}

function selectPlaybackRate(rate: number): void {
	roomApi.setPlaybackRate(rate);
	closeMenu();
}

function selectSubtitleTrack(track: number): void {
	if (!captions.isCaptionsEnabled.value) {
		captions.isCaptionsEnabled.value = true;
	}
	captions.currentTrack.value = track;
	closeMenu();
}
</script>

<style scoped>
.media-control {
	color: var(--foreground);
}

.menu-content {
	width: 100%;
	min-height: fit-content;
	display: flex;
	flex-direction: column;
}

.menu-item {
	display: flex;
	align-items: center;
	gap: 0.5rem;
	width: 100%;
	padding: 0.5rem 0.65rem;
	border-radius: var(--radius);
	color: var(--foreground);
	font-size: 0.875rem;
	cursor: pointer;
	text-align: left;
	transition: background-color 0.15s ease;
}

.menu-item:hover:not(:disabled) {
	background: var(--surface-2);
}

.menu-item:disabled {
	opacity: 0.5;
	cursor: default;
}

.menu-item-active {
	color: var(--primary);
}

.menu-item-content {
	display: flex;
	justify-content: space-between;
	align-items: center;
	flex: 1;
	font-weight: 500;
}

.menu-item-value {
	color: var(--muted-foreground);
	font-size: 0.875rem;
	margin-left: 1rem;
	font-weight: 400;
}

.menu-header {
	font-weight: 500;
}

.menu-resize-enter-active,
.menu-resize-leave-active {
	transition: all 0.2s cubic-bezier(0.25, 0.46, 0.45, 0.94);
	overflow: hidden;
	transform-origin: top center;
}

.menu-resize-enter-active {
	transition-delay: 0.05s;
}

.menu-resize-enter-from,
.menu-resize-leave-to {
	opacity: 0;
	max-height: 0;
}

.menu-resize-enter-to,
.menu-resize-leave-from {
	opacity: 1;
	max-height: 500px;
}
</style>
