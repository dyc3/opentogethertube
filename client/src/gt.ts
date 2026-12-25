import { initializeGT, onLocaleChange } from "gt-vue";
import gtConfig from "../gt.config.json";

initializeGT({
	defaultLocale: gtConfig.defaultLocale,
	locales: gtConfig.locales,
	loadTranslations: async locale => (await import(`./_gt/${locale}.json`)).default,
});

/** Loads fonts that are too big to include in the main stylesheet for every language. */
async function loadLocaleFonts(locale: string) {
	if (!locale.toLowerCase().startsWith("zh")) {
		return;
	}
	try {
		await import("@/styles/fonts-zh.css");
	} catch (e) {
		// Not fatal, headings fall back to system fonts.
		console.error("Failed to load Chinese fonts", e);
	}
}

// Runs after the switch, so that the fonts don't hold up switching the language.
onLocaleChange(loadLocaleFonts);
