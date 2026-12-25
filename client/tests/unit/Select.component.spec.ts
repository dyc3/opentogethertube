import { describe, expect, it, vi } from "vitest";
import { defineComponent, h, nextTick, ref } from "vue";
import { SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import Select from "@/components/ui/select/Select.vue";
import { mountComponent } from "./component-test-utils";

const { locale } = vi.hoisted(() => ({ locale: { current: undefined as unknown } }));

// `setLocale()` is a no-op in `gt-vue/testing`, so drive the locale from here.
vi.mock("gt-vue", async importOriginal => ({
	...(await importOriginal<typeof import("gt-vue")>()),
	useLocale: () => locale.current,
}));

describe("Select component", () => {
	it("updates the selected label when the locale changes", async () => {
		const current = ref("en");
		locale.current = current;
		const labels = { en: "Unlisted", de: "Ungelistet" };
		const TranslatedSelect = defineComponent({
			setup: () => () =>
				h(Select, { modelValue: "unlisted" }, () => [
					h(SelectTrigger, null, () => h(SelectValue)),
					h(SelectContent, null, () =>
						h(SelectItem, { value: "unlisted" }, () => labels[current.value]),
					),
				]),
		});
		const { wrapper } = mountComponent(TranslatedSelect);
		await nextTick();
		await nextTick();
		expect(wrapper.get("[data-slot=select-value]").text()).toBe("Unlisted");

		current.value = "de";
		await nextTick();
		await nextTick();
		expect(wrapper.get("[data-slot=select-value]").text()).toBe("Ungelistet");
	});
});
