<template>
	<DropdownMenu>
		<DropdownMenuTrigger as-child>
			<Button
				variant="ghost"
				size="sm"
				class="media-control font-mono"
				:aria-label="t`Playback speed`"
				:disabled="!supported"
			>
				{{ formatPlaybackRate(playbackRate.playbackRate.value) }}
			</Button>
		</DropdownMenuTrigger>
		<DropdownMenuContent align="center" side="top">
			<DropdownMenuItem
				v-for="(rate, index) in playbackRate.availablePlaybackRates.value"
				:key="index"
				class="font-mono justify-center"
				@click="setRate(rate)"
			>
				{{ formatPlaybackRate(rate) }}
			</DropdownMenuItem>
		</DropdownMenuContent>
	</DropdownMenu>
</template>

<script lang="ts" setup>
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useConnection } from "@/plugins/connection";
import { useRoomApi } from "@/util/roomapi";
import { formatPlaybackRate } from "@/util/misc";
import { usePlaybackRate } from "../composables";
import { useGT } from "gt-vue";

const t = useGT();

const connection = useConnection();
const roomApi = useRoomApi(connection);
const playbackRate = usePlaybackRate();

function setRate(rate: number) {
	roomApi.setPlaybackRate(rate);
}

const supported = playbackRate.isPlaybackRateSupported;
</script>

<style scoped>
.media-control {
	color: var(--foreground);
}
</style>
