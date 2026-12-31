<template>
	<Select :model-value="locale" @update:model-value="onLocaleChange">
		<SelectTrigger size="sm" class="w-[72px]" :aria-label="t`Language`">
			<SelectValue />
		</SelectTrigger>
		<SelectContent>
			<SelectItem v-for="l in locales" :key="l.value" :value="l.value">
				<span class="text-lg">{{ l.text }}</span>
			</SelectItem>
		</SelectContent>
	</Select>
</template>

<script lang="ts" setup>
import { SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import Select from "@/components/ui/select/Select.vue";
import { useStore } from "@/store";
import { useGT, useLocale, useSetLocale } from "gt-vue";

const t = useGT();

const locales = [
	{ text: "🇺🇸", value: "en" },
	{ text: "🇩🇪", value: "de" },
	{ text: "🇫🇷", value: "fr" },
	{ text: "🇷🇺", value: "ru" },
	{ text: "🇪🇸", value: "es" },
	{ text: "🇧🇷", value: "pt-BR" },
	{ text: "🇮🇹", value: "it" },
	{ text: "🇨🇳", value: "zh-CN" },
];

const store = useStore();
const locale = useLocale();
const setLocale = useSetLocale();

async function onLocaleChange(locale: string) {
	await setLocale(locale);
	store.commit("settings/UPDATE", { locale });
}
</script>
