<template>
	<div class="mx-auto max-w-md px-6 py-16">
		<Card>
			<form @submit.prevent="submitPasswordReset">
				<CardHeader>
					<span class="label-mono text-signal"><T>Reset</T></span>
					<CardTitle class="text-2xl tracking-wide">
						<T>Change Password</T>
					</CardTitle>
				</CardHeader>
				<CardContent>
					<FieldGroup>
						<Field :data-invalid="showPasswordError || undefined">
							<FieldLabel for="pwr-password"><T>Password</T></FieldLabel>
							<Input
								id="pwr-password"
								v-model="password"
								type="password"
								:aria-invalid="showPasswordError || undefined"
								@blur="touched.password = true"
							/>
							<FieldError v-if="showPasswordError">{{ errors.password }}</FieldError>
						</Field>
						<Field :data-invalid="showConfirmError || undefined">
							<FieldLabel for="pwr-confirm">
								<T>Retype Password</T>
							</FieldLabel>
							<Input
								id="pwr-confirm"
								v-model="passwordConfirm"
								type="password"
								:aria-invalid="showConfirmError || undefined"
								@blur="touched.confirm = true"
							/>
							<FieldError v-if="showConfirmError">{{ errors.confirm }}</FieldError>
						</Field>
					</FieldGroup>
				</CardContent>
				<CardFooter>
					<Button type="submit" class="w-full" :disabled="isLoading">
						<Spinner v-if="isLoading" class="size-4" />
						<T>Save</T>
					</Button>
				</CardFooter>
			</form>
		</Card>
	</div>
</template>

<script lang="ts" setup>
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { computed, onMounted, reactive, ref } from "vue";
import { API } from "@/common-http";
import { apiErrorMessages } from "@/messages";
import { useRoute, useRouter } from "vue-router";
import type { OttResponseBody } from "ott-common/models/rest-api";
import { T, useGT, useMessages } from "gt-vue";
import { useStore } from "@/store";
import toast from "@/util/toast";
import { ToastStyle } from "@/models/toast";

const router = useRouter();
const route = useRoute();
const t = useGT();
const m = useMessages();
const store = useStore();

const verifyKey = ref(route.query.verifyKey);
const password = ref("");
const passwordConfirm = ref("");
const touched = reactive({ password: false, confirm: false });

const errors = computed(() => {
	let pw = "";
	if (!password.value) {
		pw = t`Password is required`;
	}
	let confirm = "";
	if (!passwordConfirm.value) {
		confirm = t`Password is required`;
	} else if (passwordConfirm.value !== password.value) {
		confirm = t`Passwords must match`;
	}
	return { password: pw, confirm };
});

const showPasswordError = computed(() => touched.password && !!errors.value.password);
const showConfirmError = computed(() => touched.confirm && !!errors.value.confirm);

onMounted(async () => {
	if (!verifyKey.value) {
		console.error("No verify key provided");
		router.push("/");
	}
});

const isLoading = ref(false);

async function submitPasswordReset() {
	if (password.value !== passwordConfirm.value) {
		console.error("Passwords do not match");
		return;
	}

	isLoading.value = true;
	try {
		const resp = await API.post<OttResponseBody>("/user/recover/verify", {
			verifyKey: verifyKey.value,
			newPassword: password.value,
		});

		if (resp.data.success) {
			toast.add({
				style: ToastStyle.Success,
				content: t`Password change successful.`,
				duration: 4000,
			});
			const resp = await API.get("/user");
			if (resp.data.loggedIn) {
				const user = resp.data;
				delete user.loggedIn;
				store.commit("LOGIN", user);
			} else {
				console.warn("Didn't get logged in user after password reset.");
			}
			router.push("/");
		}
	} catch (error) {
		console.error(error);
		const apiError = apiErrorMessages[error.response?.data?.name];
		toast.add({
			style: ToastStyle.Error,
			content: apiError ? m(apiError) : t`Unable to reset password.`,
			duration: 4000,
		});
	} finally {
		isLoading.value = false;
	}
}
</script>
