<template>
	<div class="add-video-helper">
		<h1
			class="font-display text-3xl tracking-wide text-primary text-shadow-glow-primary light:text-shadow-none"
		>
			<T>What can I add?</T>
		</h1>
		<h3 class="label-mono mt-4 text-signal"><T>Single Videos</T></h3>
		<ul>
			<li>
				<ProcessedText
					:text="t`Youtube videos: ${{ url: 'https://youtube.com/watch?v=LP8GRjv6AIo' }}`"
					@link-click="setAddPreviewText"
				/>
			</li>
			<li>
				<ProcessedText
					:text="t`Vimeo videos: ${{ url: 'https://vimeo.com/94338566' }}`"
					@link-click="setAddPreviewText"
				/>
			</li>
			<li>
				<ProcessedText
					:text="
						t`Any public .mp4 videos: ${{ url: 'https://vjs.zencdn.net/v/oceans.mp4' }}`
					"
					@link-click="setAddPreviewText"
				/>
			</li>
		</ul>
		<h3 class="label-mono mt-4 text-signal"><T>Playlists</T></h3>
		<ul>
			<li>
				<ProcessedText
					:text="
						t`Youtube playlists: ${{
							url: 'https://youtube.com/playlist?list=PLv-kM7bcufALqOQvMsrVCQCEL1pIWScoQ',
						}}`
					"
					@link-click="setAddPreviewText"
				/>
			</li>
			<li>
				<ProcessedText
					:text="
						t`Youtube channels: ${{
							url: 'https://youtube.com/channel/UCI1XS_GkLGDOgf8YLaaXNRA',
						}}`
					"
					@link-click="setAddPreviewText"
				/>
			</li>
		</ul>
		<span class="text-sm text-muted-foreground"
			><T>Or just type text to search Youtube.</T></span
		>
	</div>
</template>

<script lang="ts" setup>
import ProcessedText from "./ProcessedText.vue";
import { T, useGT } from "gt-vue";

const t = useGT();

const emit = defineEmits<{
	"link-click": [url: string];
}>();

function setAddPreviewText(url: string) {
	emit("link-click", url);
}
</script>

<style lang="scss" scoped>
.add-video-helper {
	width: 400px;
	@media (max-width: 600px) {
		width: 80%;
	}

	h1 {
		width: 100%;
		text-align: center;
	}

	ul {
		margin: 8px 0 4px;
		padding-left: 1.1rem;
		list-style: none;
	}

	li {
		position: relative;
		padding: 3px 0;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		-webkit-line-clamp: 1;
		color: var(--muted-foreground);

		&::before {
			content: "›";
			position: absolute;
			left: -1rem;
			color: var(--primary);
		}
	}
}
</style>
