<template>
	<Tooltip>
		<TooltipTrigger as-child>
			<Button
				variant="ghost"
				size="icon"
				class="media-control"
				:aria-label="t`Subtitles/CC`"
				:disabled="!supported"
				@click="toggleCaptions()"
			>
				<Icon :icon="enabled ? mdiClosedCaption : mdiClosedCaptionOutline" class="size-5" />
			</Button>
		</TooltipTrigger>
		<TooltipContent side="bottom"><T>Subtitles/CC</T></TooltipContent>
	</Tooltip>
</template>

<script lang="ts" setup>
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { computed } from "vue";
import { mdiClosedCaption, mdiClosedCaptionOutline } from "@mdi/js";
import { useCanToggleCaptions, useCaptions } from "../composables";
import { T, useGT } from "gt-vue";

const t = useGT();

const captions = useCaptions();
const supported = useCanToggleCaptions();
const enabled = computed(() => captions.isCaptionsEnabled.value);

function toggleCaptions() {
	captions.isCaptionsEnabled.value = !captions.isCaptionsEnabled.value;
}
</script>

<style scoped>
.media-control {
	color: var(--foreground);
}
</style>
