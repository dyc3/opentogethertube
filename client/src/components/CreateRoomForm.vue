<template>
	<Card>
		<form @submit.prevent="submit">
			<CardHeader>
				<CardTitle>
					<T>Create a Permanent Room</T>
				</CardTitle>
			</CardHeader>
			<CardContent>
				<FieldGroup>
					<Field :data-invalid="showNameError || undefined">
						<FieldLabel for="crf-name"><T>Name</T></FieldLabel>
						<Input
							id="crf-name"
							v-model="options.name"
							maxlength="32"
							:aria-invalid="showNameError || undefined"
							@keydown="() => (isRoomNameTaken = false)"
							@blur="touched.name = true"
						/>
						<div class="flex justify-between gap-2">
							<FieldDescription
								><T
									>Used in the room URL. Can't be changed later.</T
								></FieldDescription
							>
							<span class="text-xs text-dim font-mono"
								>{{ options.name.length }}/32</span
							>
						</div>
						<FieldError v-if="showNameError">{{ errors.name }}</FieldError>
					</Field>

					<button
						type="button"
						class="flex w-full items-center justify-between rounded-md border bg-surface-2/40 px-3 py-2 font-mono text-sm uppercase tracking-wider text-muted-foreground transition-colors hover:border-primary/50 hover:text-primary"
						:aria-expanded="showSettings"
						@click="showSettings = !showSettings"
					>
						<span><T>Settings</T></span>
						<Icon
							:icon="mdiChevronDown"
							class="size-4 transition-transform duration-200"
							:class="{ 'rotate-180': showSettings }"
						/>
					</button>

					<Transition name="ott-expand">
						<div v-if="showSettings" class="flex flex-col gap-5 overflow-hidden">
							<Field>
								<FieldLabel for="crf-title"><T>Title</T></FieldLabel>
								<Input id="crf-title" v-model="options.title" />
								<FieldDescription><T>Optional</T></FieldDescription>
							</Field>
							<Field>
								<FieldLabel for="crf-desc"><T>Description</T></FieldLabel>
								<Input id="crf-desc" v-model="options.description" />
								<FieldDescription>
									<T>Optional</T>
								</FieldDescription>
							</Field>
							<Field>
								<FieldLabel><T>Visibility</T></FieldLabel>
								<Select v-model="options.visibility">
									<SelectTrigger class="w-full">
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="public"><T>Public</T></SelectItem>
										<SelectItem value="unlisted">
											<T>Unlisted</T>
										</SelectItem>
									</SelectContent>
								</Select>
								<FieldDescription
									><T
										>Controls whether or not the room shows up in the room
										list.</T
									></FieldDescription
								>
							</Field>
							<Field>
								<FieldLabel><T>Queue Mode</T></FieldLabel>
								<Select v-model="options.queueMode">
									<SelectTrigger class="w-full">
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="manual"><T>Manual</T></SelectItem>
										<SelectItem value="vote"><T>Vote</T></SelectItem>
										<SelectItem value="loop"><T>Loop</T></SelectItem>
										<SelectItem value="dj"><T>DJ</T></SelectItem>
									</SelectContent>
								</Select>
							</Field>
						</div>
					</Transition>

					<p v-if="error" :key="error" class="text-sm text-destructive">{{ error }}</p>
				</FieldGroup>
			</CardContent>
			<CardFooter>
				<Button variant="ghost" type="button" @click="$emit('cancel')">
					<T>Cancel</T>
				</Button>
				<Button type="submit" role="Submit" :disabled="!isValid || isSubmitting">
					<Spinner v-if="isSubmitting" class="size-4" />
					<T>Create Room</T>
				</Button>
			</CardFooter>
		</form>
	</Card>
</template>

<script lang="ts" setup>
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import Select from "@/components/ui/select/Select.vue";
import { Spinner } from "@/components/ui/spinner";
import { mdiChevronDown } from "@mdi/js";
import { computed, reactive, ref, watch } from "vue";
import { createRoomHelper } from "@/util/roomcreator";
import { ROOM_NAME_REGEX } from "ott-common/constants";
import { Visibility, QueueMode } from "ott-common/models/types";
import { T, useGT } from "gt-vue";
import { useStore } from "@/store";

const emit = defineEmits(["roomCreated", "cancel"]);

const store = useStore();
const t = useGT();

const options = reactive({
	name: "",
	title: "",
	description: "",
	visibility: Visibility.Public,
	queueMode: QueueMode.Manual,
});

const isSubmitting = ref(false);
const isRoomNameTaken = ref(false);
const error = ref("");
const showSettings = ref(false);
const touched = reactive({ name: false });

const errors = computed(() => {
	const v = options.name;
	let name = "";
	if (!v) {
		name = t`Name is required`;
	} else if (v.includes(" ")) {
		name = t`Name must not contain spaces.`;
	} else if (v.length < 3 || v.length > 32) {
		name = t`Name must be between 3 and 32 characters`;
	} else if (!ROOM_NAME_REGEX.test(v)) {
		name = t`Name must only contain alphanumeric characters, dashes, and underscores`;
	} else if (isRoomNameTaken.value) {
		name = t`Name is already taken`;
	}
	return { name };
});

const isValid = computed(() => !errors.value.name);
const showNameError = computed(() => touched.name && !!errors.value.name);

async function submit(): Promise<void> {
	touched.name = true;
	if (!isValid.value) {
		return;
	}
	isSubmitting.value = true;
	try {
		const opts = {
			...options,
			isTemporary: false,
		};
		await createRoomHelper(store, opts);
		console.info("Room created");
		emit("roomCreated", options.name);
		options.name = "";
		options.title = "";
		options.description = "";
		options.visibility = Visibility.Public;
		options.queueMode = QueueMode.Manual;
	} catch (err) {
		if (err.response) {
			if (err.response.status === 400) {
				if (err.response.data.error.name === "RoomNameTakenException") {
					isRoomNameTaken.value = true;
				}
				error.value = err.response.data.error.message;
			} else {
				error.value = t`An unknown error occurred. Try again later.`;
			}
		} else {
			error.value = err.message;
		}
	} finally {
		isSubmitting.value = false;
	}
}

watch(options, () => {
	isRoomNameTaken.value = false;
	error.value = "";
});
</script>

<style scoped>
.ott-expand-enter-active,
.ott-expand-leave-active {
	transition: all 0.25s ease;
	max-height: 600px;
}
.ott-expand-enter-from,
.ott-expand-leave-to {
	max-height: 0;
	opacity: 0;
}
</style>
