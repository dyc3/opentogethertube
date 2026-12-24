import { nextTick } from "vue";
import messages from "@/locales/en";
import axios from "axios";
import { createI18n } from "vue-i18n";

export const i18n = createI18n({
	allowComposition: true,
	locale: import.meta.env.VUE_APP_I18N_LOCALE || "en",
	fallbackLocale: import.meta.env.VUE_APP_I18N_FALLBACK_LOCALE || "en",
});
i18n.global.setLocaleMessage("en", messages);

const loadedLanguages = ["en"]; // our default language that is preloaded

/** Loads fonts that are too big to include in the main stylesheet for every language. */
async function loadLanguageFonts(lang: string) {
	if (!lang.toLowerCase().startsWith("zh")) {
		return;
	}
	try {
		await import("@/styles/fonts-zh.css");
	} catch (e) {
		// Not fatal, headings fall back to system fonts.
		console.error("Failed to load Chinese fonts", e);
	}
}

function setI18nLanguage(lang: string) {
	if (i18n.mode === "legacy") {
		i18n.global.locale = lang;
	} else {
		i18n.global.locale.value = lang;
	}
	axios.defaults.headers.common["Accept-Language"] = lang;
	document.querySelector("html")?.setAttribute("lang", lang);
	// Not awaited, so that the fonts don't hold up switching the language.
	void loadLanguageFonts(lang);
	return lang;
}

export async function loadLanguageAsync(lang: string): Promise<string> {
	// If the same language
	if (i18n.global.locale === lang) {
		return setI18nLanguage(lang);
	}

	// If the language was already loaded
	if (loadedLanguages.includes(lang)) {
		return setI18nLanguage(lang);
	}

	// If the language hasn't been loaded yet
	const messages = await import(`@/locales/${lang}.ts`);
	i18n.global.setLocaleMessage(lang, messages.default);
	loadedLanguages.push(lang);
	setI18nLanguage(lang);
	await nextTick();
	return lang;
}
