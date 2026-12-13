<template>
	<Tooltip>
		<TooltipTrigger as-child>
			<Button
				variant="ghost"
				size="icon"
				class="media-control"
				:aria-label="$t('room.subtitles')"
				:disabled="!supported"
				@click="toggleCaptions()"
			>
				<Icon :icon="enabled ? mdiClosedCaption : mdiClosedCaptionOutline" class="size-5" />
			</Button>
		</TooltipTrigger>
		<TooltipContent side="bottom">{{ $t("room.subtitles") }}</TooltipContent>
	</Tooltip>
</template>

<script lang="ts" setup>
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { computed } from "vue";
import { mdiClosedCaption, mdiClosedCaptionOutline } from "@mdi/js";
import { useCanToggleCaptions, useCaptions } from "../composables";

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
