<template>
	<Dialog v-model:open="show">
		<DialogTrigger as-child>
			<Button variant="ghost" class="mx-5">
				<T>Preferences</T>
			</Button>
		</DialogTrigger>
		<DialogContent class="flex max-h-[calc(100vh-2rem)] max-w-xl flex-col sm:max-w-xl">
			<DialogHeader>
				<DialogTitle class="font-display text-2xl tracking-wide">
					<T>Preferences</T>
				</DialogTitle>
				<DialogDescription>
					<T>These settings are saved in your browser, and only affect you.</T>
				</DialogDescription>
			</DialogHeader>

			<Separator />

			<div
				ref="settingsScroller"
				class="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-1 py-2"
			>
				<Field>
					<FieldLabel><T>Room Layout</T></FieldLabel>
					<Select v-model="settings.roomLayout">
						<SelectTrigger class="w-full">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem v-for="layout in layouts" :key="layout" :value="layout">
								{{ layout }}
							</SelectItem>
						</SelectContent>
					</Select>
				</Field>

				<Field>
					<FieldLabel><T>Theme</T></FieldLabel>
					<Select v-model="settings.theme">
						<SelectTrigger class="w-full">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem
								v-for="theme in themes"
								:key="theme"
								:value="theme"
								:data-theme="theme"
							>
								{{ theme }}
							</SelectItem>
						</SelectContent>
					</Select>
				</Field>

				<div class="flex items-center gap-2">
					<Checkbox id="cs-sfx-enable" v-model="settings.sfxEnabled" />
					<Label for="cs-sfx-enable" class="cursor-pointer">
						<T>Enable Sound Effects</T>
					</Label>
				</div>

				<Field v-if="settings.sfxEnabled">
					<div class="flex items-center justify-between">
						<FieldLabel><T>Sound Effect Volume</T></FieldLabel>
						<span class="font-mono text-sm"
							>{{ (settings.sfxVolume * 100).toFixed(0) }}%</span
						>
					</div>
					<Slider
						:model-value="[settings.sfxVolume]"
						:min="0"
						:max="1"
						:step="0.01"
						@update:model-value="v => v && (settings.sfxVolume = v[0])"
					/>
				</Field>

				<Field>
					<div class="flex items-center justify-between">
						<FieldLabel><T>Audio Boost</T></FieldLabel>
						<span class="font-mono text-sm">{{ settings.audioBoost }}%</span>
					</div>
					<Slider
						:model-value="[settings.audioBoost]"
						:min="100"
						:max="300"
						:step="1"
						:disabled="isAudioBoostUnsupported"
						@update:model-value="v => v && (settings.audioBoost = v[0])"
					/>
					<FieldDescription>{{ audioBoostHint }}</FieldDescription>
				</Field>

				<button
					type="button"
					class="flex w-full items-center justify-between rounded-md border bg-surface-2/40 px-3 py-2 font-mono text-sm uppercase tracking-wider text-muted-foreground transition-colors hover:border-primary/50 hover:text-primary"
					:aria-expanded="showRoomSettings"
					@click="toggleRoomSettings"
				>
					<span><T>Default Room Settings</T></span>
					<Icon
						:icon="mdiChevronDown"
						class="size-4 transition-transform duration-200"
						:class="{ 'rotate-180': showRoomSettings }"
					/>
				</button>

				<Transition name="ott-expand" @after-enter="scrollRoomSettingsIntoView">
					<div
						v-if="showRoomSettings"
						ref="roomSettingsSection"
						class="flex shrink-0 flex-col overflow-hidden"
					>
						<AutoSkipSegmentSettings v-model="autoSkipCategories" />
					</div>
				</Transition>

				<div class="flex items-center gap-2">
					<Checkbox id="cs-adapter-selector" v-model="settings.enableAdapterSelector" />
					<Label for="cs-adapter-selector" class="cursor-pointer">
						<T>Show adapter selector (advanced)</T>
					</Label>
				</div>

				<Field>
					<div class="flex items-center gap-2">
						<Checkbox
							id="cs-native-yt-controls"
							v-model="settings.nativeYoutubeControls"
						/>
						<Label for="cs-native-yt-controls" class="cursor-pointer">
							<T>Use YouTube's native control bar</T>
						</Label>
					</div>
					<FieldDescription>
						<T
							>Playback is still controlled by OpenTogetherTube. Use YouTube's control
							bar only to change quality, audio track, or subtitles.</T
						>
					</FieldDescription>
				</Field>
			</div>

			<Separator />

			<DialogFooter>
				<Button variant="ghost" type="button" @click="cancelSettings">
					<T>Cancel</T>
				</Button>
				<Button type="button" @click="applySettings">
					<T>Save</T>
				</Button>
			</DialogFooter>
		</DialogContent>
	</Dialog>
</template>

<script lang="ts" setup>
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Label } from "@/components/ui/label";
import { SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import Select from "@/components/ui/select/Select.vue";
import { Separator } from "@/components/ui/separator";
import { Slider } from "@/components/ui/slider";
import { mdiChevronDown } from "@mdi/js";
import _ from "lodash";
import { ALL_SKIP_CATEGORIES } from "ott-common";
import { computed, nextTick, type Ref, ref, watch } from "vue";
import { T, useGT } from "gt-vue";
import type { MediaPlayer, MediaPlayerWithAudioBoost } from "@/components/composables";
import { useMediaPlayer } from "@/components/composables";
import { useSfx } from "@/plugins/sfx";
import { useStore } from "@/store";
import { RoomLayoutMode, type SettingsState, Theme } from "@/stores/settings";
import { enumKeys } from "@/util/misc";
import AutoSkipSegmentSettings from "./AutoSkipSegmentSettings.vue";

type ExcludedFields = "volume" | "locale";
type ExposedSettings = Omit<SettingsState, ExcludedFields>;
const EXCLUDED: ExcludedFields[] = ["volume", "locale"];

const show = ref(false);
const store = useStore();
const controls = useMediaPlayer();
const t = useGT();
const settings: Ref<ExposedSettings> = ref(loadSettings());
const sfx = useSfx();

const showRoomSettings = ref(false);
const settingsScroller = ref<HTMLElement>();
const roomSettingsSection = ref<HTMLElement>();
const autoSkipCategories = ref(
	settings.value.defaultRoomSettings?.autoSkipSegmentCategories ?? ALL_SKIP_CATEGORIES,
);

async function toggleRoomSettings() {
	showRoomSettings.value = !showRoomSettings.value;

	if (!showRoomSettings.value) {
		return;
	}

	await nextTick();
	scrollRoomSettingsIntoView();
}

function scrollRoomSettingsIntoView() {
	if (!settingsScroller.value || !roomSettingsSection.value) {
		return;
	}

	settingsScroller.value.scrollTo({
		top: roomSettingsSection.value.offsetTop - settingsScroller.value.offsetTop,
		behavior: "smooth",
	});
}

watch(autoSkipCategories, categories => {
	settings.value.defaultRoomSettings = {
		...settings.value.defaultRoomSettings,
		autoSkipSegmentCategories: categories,
	};
});

function loadSettings(): ExposedSettings {
	const copy = _.cloneDeep(store.state.settings);
	const filtered = _.omit(copy, EXCLUDED);
	return filtered;
}

function applySettings() {
	store.commit("settings/UPDATE", settings.value);
	show.value = false;
}

function implementsAudioBoost(player: MediaPlayer | null): player is MediaPlayerWithAudioBoost {
	return !!player && "setAudioBoost" in player;
}

function cancelSettings() {
	show.value = false;
}

function previewTheme(theme: Theme) {
	document.documentElement.dataset.theme = theme;
}

watch(show, isOpen => {
	if (isOpen) {
		settings.value = loadSettings();
		return;
	}

	previewTheme(store.state.settings.theme);
	settings.value = loadSettings();
});

watch(
	() => settings.value.theme,
	theme => show.value && previewTheme(theme),
);

store.subscribe(mutation => {
	if (mutation.type === "settings/UPDATE") {
		sfx.enabled = store.state.settings.sfxEnabled;
		sfx.volume.value = store.state.settings.sfxVolume;
	}
});

const layouts = enumKeys(RoomLayoutMode);
const themes = enumKeys(Theme);
const isAudioBoostUnsupported = computed(() => {
	if (!controls.checkForPlayer(controls.player.value)) {
		return false;
	}

	return !implementsAudioBoost(controls.player.value);
});
const audioBoostHint = computed(() => {
	if (isAudioBoostUnsupported.value) {
		return t`The current player does not support audio boost. Sound effects are unaffected.`;
	}

	return t`Boost audio from supported non-iframe players up to 300%. Sound effects are unaffected.`;
});
</script>

<style scoped>
.ott-expand-enter-active,
.ott-expand-leave-active {
	transition: max-height 0.25s ease, opacity 0.2s ease;
	max-height: 16rem;
}
.ott-expand-enter-from,
.ott-expand-leave-to {
	max-height: 0;
	opacity: 0;
}
</style>
