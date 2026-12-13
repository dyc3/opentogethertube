<template>
	<div class="video-controls-wrapper">
		<div
			ref="controls"
			:class="{
				'video-controls': true,
				'in-video': mode === 'in-video',
				'outside-video relative rounded-b-md': mode === 'outside-video',
				'hide': !controlsVisible,
			}"
		>
			<VideoProgressSlider :current-position="sliderPosition" />
			<div class="controls-row2">
				<BasicControls :current-position="truePosition" :compact="compact" />
				<VolumeControl :compact="compact" />
				<TimestampDisplay :current-position="truePosition" data-cy="timestamp-display" />
				<div class="grow"><!-- Spacer --></div>
				<ClosedCaptionsSwitcher v-if="!compact" />
				<PlaybackRateSwitcher v-if="!compact" />
				<VideoSettings :compact="compact" />
				<PictureInPictureButton />
				<LayoutSwitcher />
			</div>
		</div>
	</div>
</template>

<script lang="ts" setup>
import { computed, useTemplateRef } from "vue";
import { useElementSize } from "@vueuse/core";
import BasicControls from "./BasicControls.vue";
import ClosedCaptionsSwitcher from "./ClosedCaptionsSwitcher.vue";
import LayoutSwitcher from "./LayoutSwitcher.vue";
import TimestampDisplay from "./TimestampDisplay.vue";
import VideoProgressSlider from "./VideoProgressSlider.vue";
import VolumeControl from "./VolumeControl.vue";
import PlaybackRateSwitcher from "./PlaybackRateSwitcher.vue";
import VideoSettings from "./VideoSettings.vue";
import PictureInPictureButton from "./PictureInPictureButton.vue";

withDefaults(
	defineProps<{
		sliderPosition: number;
		truePosition: number;
		controlsVisible?: boolean;
		mode?: "in-video" | "outside-video";
	}>(),
	{
		mode: "in-video",
	},
);

/** Below this width (in px), the full set of controls doesn't fit on one row. */
const COMPACT_CONTROLS_WIDTH = 680;

// Measure the controls instead of the viewport, because the chat panel can make the player narrow on desktop too.
const controls = useTemplateRef("controls");
const { width: controlsWidth } = useElementSize(controls);
const compact = computed(() => controlsWidth.value < COMPACT_CONTROLS_WIDTH);
</script>

<!-- biome-ignore lint/suspicious/useScopedStyles: biome migration -->
<style lang="scss">
@use "./media-controls.scss";

.grow {
	flex-grow: 1;
}

.video-controls {
	min-height: media-controls.$video-controls-height;
	transition: all 0.2s;
	z-index: 100;
	padding: 12px;
	width: 100%;

	&.in-video {
		position: absolute;
		bottom: 0;

		background: linear-gradient(
			to top,
			color-mix(in srgb, var(--ink) 78%, transparent),
			color-mix(in srgb, var(--ink) 0%, transparent)
		);
		transition: all 0.2s;

		&.hide {
			opacity: 0;
			transition: all 0.5s;
			bottom: 0;
		}
	}

	&.outside-video {
		background: var(--ink);

		&.hide {
			opacity: 0;
			transform: scaleY(0) translateY(-50%);
			transition: all 0.5s;
			height: 0;
		}
	}

	.controls-row2 {
		display: flex;
		align-items: center;
		min-width: 0;
		// never let the controls widen the page, which makes mobile browsers zoom out
		overflow-x: clip;
	}
}
</style>
