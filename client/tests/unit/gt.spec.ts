import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("Chinese fonts", () => {
	const loadChineseFonts = vi.fn();
	const onLocaleChange = vi.fn();

	/** Imports the module, and returns the listener it registered for locale changes. */
	async function getLocaleListener(): Promise<(locale: string) => Promise<void>> {
		await import("@/gt");
		expect(onLocaleChange).toHaveBeenCalledOnce();
		return onLocaleChange.mock.calls[0][0];
	}

	beforeEach(() => {
		// The module remembers which fonts it already loaded.
		vi.resetModules();
		onLocaleChange.mockReset();
		loadChineseFonts.mockReset().mockReturnValue({});
		vi.doMock("gt-vue", () => ({ initializeGT: vi.fn(), onLocaleChange }));
		vi.doMock("@/styles/fonts-zh.css", () => loadChineseFonts());
	});

	afterEach(() => {
		vi.doUnmock("gt-vue");
		vi.doUnmock("@/styles/fonts-zh.css");
		vi.restoreAllMocks();
	});

	it("loads them when switching to Chinese", async () => {
		const listener = await getLocaleListener();
		await listener("zh-CN");
		expect(loadChineseFonts).toHaveBeenCalledOnce();
	});

	it.each(["en", "ru"])("does not load them for %s", async locale => {
		const listener = await getLocaleListener();
		await listener(locale);
		expect(loadChineseFonts).not.toHaveBeenCalled();
	});

	it("does not throw when they fail to load", async () => {
		const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
		loadChineseFonts.mockImplementation(() => {
			throw new Error("network error");
		});
		const listener = await getLocaleListener();
		await expect(listener("zh-CN")).resolves.toBeUndefined();
		expect(consoleError).toHaveBeenCalledOnce();
	});
});
