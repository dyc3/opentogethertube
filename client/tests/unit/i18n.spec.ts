import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("loadLanguageAsync", () => {
	const loadChineseFonts = vi.fn();

	beforeEach(() => {
		// The module remembers which languages and fonts it already loaded.
		vi.resetModules();
		loadChineseFonts.mockReset().mockReturnValue({});
		vi.doMock("@/styles/fonts-zh.css", () => loadChineseFonts());
	});

	afterEach(() => {
		vi.doUnmock("@/styles/fonts-zh.css");
		vi.restoreAllMocks();
		document.documentElement.lang = "en";
	});

	it("loads the Chinese fonts when switching to Chinese", async () => {
		const { loadLanguageAsync } = await import("@/i18n");

		await loadLanguageAsync("zh-CN");

		expect(document.documentElement.lang).toBe("zh-CN");
		await vi.waitFor(() => expect(loadChineseFonts).toHaveBeenCalledOnce());
	});

	it.each(["en", "ru"])("does not load the Chinese fonts for %s", async lang => {
		const { loadLanguageAsync } = await import("@/i18n");

		await loadLanguageAsync(lang);
		// The fonts load in the background, so give a wrong import time to show up.
		await new Promise(resolve => setTimeout(resolve, 50));

		expect(document.documentElement.lang).toBe(lang);
		expect(loadChineseFonts).not.toHaveBeenCalled();
	});

	it("still switches the language when the Chinese fonts fail to load", async () => {
		const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
		loadChineseFonts.mockImplementation(() => {
			throw new Error("network error");
		});
		const { i18n, loadLanguageAsync } = await import("@/i18n");

		await expect(loadLanguageAsync("zh-CN")).resolves.toBe("zh-CN");

		await vi.waitFor(() => expect(consoleError).toHaveBeenCalledOnce());
		expect(i18n.global.t("landing.hero.title")).toBe("一起享受吧。");
	});
});
