<template>
	<div>
		<Transition name="banner">
			<div
				v-if="(store.state.room.prevQueue?.length ?? 0) > 0"
				class="restore flex flex-col gap-3 rounded-lg border bg-card p-4 sm:flex-row sm:items-center"
				data-cy="restore-banner"
			>
				<span class="flex-1 text-foreground"
					><T>Would you like to restore the videos from the previous queue?</T></span
				>
				<div class="flex gap-2">
					<Button variant="default" @click="showDialog" data-cy="restore-show">
						<T>Show</T>
					</Button>
					<Button variant="ghost" @click="discard" data-cy="restore-banner-discard">
						<T>Discard</T>
					</Button>
				</div>
			</div>
		</Transition>
		<Dialog v-model:open="showRestorePreview">
			<DialogContent
				class="grid-cols-[minmax(0,1fr)] max-w-xl sm:max-w-xl"
				data-cy="restore-dialog"
			>
				<DialogHeader>
					<DialogTitle><T>Restore Queue?</T></DialogTitle>
				</DialogHeader>
				<div class="text-muted-foreground">
					<T
						>This is what was in the queue last time this room was active. Would you
						like to restore it?</T
					>
				</div>
				<div
					class="flex max-h-[50vh] flex-col gap-2 overflow-y-auto"
					data-cy="restore-list"
				>
					<div v-for="video in store.state.room.prevQueue" :key="video.id">
						<VideoQueueItem :item="video" :hide-all-buttons="true" />
					</div>
				</div>
				<DialogFooter>
					<Button variant="ghost" @click="discard" data-cy="restore-discard">
						<T>Discard</T>
					</Button>
					<Button variant="default" @click="restore" data-cy="restore-confirm">
						<T>Restore</T>
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	</div>
</template>

<script lang="ts" setup>
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { ref } from "vue";
import { useStore } from "../store";
import { useConnection } from "@/plugins/connection";
import { useRoomApi } from "@/util/roomapi";
import VideoQueueItem from "./VideoQueueItem.vue";
import { T } from "gt-vue";

const store = useStore();
const connection = useConnection();
const roomapi = useRoomApi(connection);

const showRestorePreview = ref(false);

function showDialog() {
	showRestorePreview.value = true;
}

function restore() {
	roomapi.restoreQueue();
	showRestorePreview.value = false;
}

function discard() {
	roomapi.restoreQueue({ discard: true });
	showRestorePreview.value = false;
}
</script>

<!-- biome-ignore lint/suspicious/useScopedStyles: biome migration -->
<style lang="scss">
@use "./banner-transitions.scss";

.restore {
	margin-top: 10px;
}
</style>
