<template>
	<Select v-model="locale">
		<SelectTrigger size="sm" class="w-[72px]" :aria-label="$t('common.language')">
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
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { ref, watch } from "vue";
import { loadLanguageAsync } from "@/i18n";
import { useStore } from "@/store";

const locales = [
	{ text: "🇺🇸", value: "en" },
	{ text: "🇩🇪", value: "de" },
	{ text: "🇫🇷", value: "fr" },
	{ text: "🇷🇺", value: "ru" },
	{ text: "🇪🇸", value: "es" },
	{ text: "🇧🇷", value: "pt-br" },
	{ text: "🇮🇹", value: "it" },
	{ text: "🇨🇳", value: "zh-CN" },
];

const store = useStore();
const locale = ref(store.state.settings.locale);

const setLocale = async (locale: string) => {
	await loadLanguageAsync(locale);
	store.commit("settings/UPDATE", { locale });
};

watch(locale, (newLocale: string) => {
	setLocale(newLocale);
});

// HACK: because for some reason, the locale ref is not updated when the store is updated
store.subscribe(mutation => {
	if (mutation.type === "settings/UPDATE") {
		locale.value = store.state.settings.locale;
	}
});
</script>
