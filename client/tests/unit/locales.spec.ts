import { describe, expect, it } from "vitest";
import en from "@/locales/en";
import zhCN from "@/locales/zh-CN";

function flattenMessages(value: unknown, prefix = ""): Record<string, string> {
	const result: Record<string, string> = {};
	if (!value || typeof value !== "object") return result;

	for (const [key, child] of Object.entries(value)) {
		const path = prefix ? `${prefix}.${key}` : key;
		if (typeof child === "string") {
			result[path] = child;
		} else if (child && typeof child === "object") {
			Object.assign(result, flattenMessages(child, path));
		}
	}
	return result;
}

function placeholders(message: string): string[] {
	return [...message.matchAll(/\{[^}]+\}/g)].map(match => match[0]).sort();
}

describe("zh-CN locale", () => {
	const enMessages = flattenMessages(en);
	const zhMessages = flattenMessages(zhCN);

	it("contains every English message key", () => {
		expect(Object.keys(zhMessages).sort()).toEqual(Object.keys(enMessages).sort());
	});

	it("keeps interpolation placeholders in sync with English", () => {
		for (const [key, message] of Object.entries(enMessages)) {
			expect(placeholders(zhMessages[key]), key).toEqual(placeholders(message));
		}
	});
});
