import { describe, it, expect, vi } from "vitest";
import { KeyboardShortcuts } from "../../src/util/keyboard-shortcuts";
import { mount } from "@vue/test-utils";
import { defineComponent, h } from "vue";

describe("KeyboardShortcuts", () => {
	it("should bind and unbind", () => {
		const shortcuts = new KeyboardShortcuts();
		const binding = { code: "KeyA" };
		const action = vi.fn();

		shortcuts.bind(binding, action);
		shortcuts.handleKeyDown(new KeyboardEvent("keydown", binding));
		expect(action).toHaveBeenCalledTimes(1);

		shortcuts.unbind(binding);
		shortcuts.handleKeyDown(new KeyboardEvent("keydown", binding));
		expect(action).toHaveBeenCalledTimes(1);
	});

	it("should bind multiple bindings for the same action", () => {
		const shortcuts = new KeyboardShortcuts();
		const binding = [{ code: "KeyA" }, { code: "KeyB" }];
		const action = vi.fn();

		shortcuts.bind(binding, action);
		shortcuts.handleKeyDown(
			new KeyboardEvent("keydown", {
				code: "KeyA",
			}),
		);
		shortcuts.handleKeyDown(
			new KeyboardEvent("keydown", {
				code: "KeyB",
			}),
		);
		expect(action).toHaveBeenCalledTimes(2);
	});

	it("should not bind duplicate bindings", () => {
		const shortcuts = new KeyboardShortcuts();
		const binding = { code: "KeyA" };
		const action = vi.fn();

		shortcuts.bind(binding, action);
		shortcuts.bind(binding, action);
		expect(shortcuts.shortcuts.length).toBe(1);
	});

	it("should only match the key combo", () => {
		const shortcuts = new KeyboardShortcuts();
		const bindBad = { code: "KeyA" };
		const bindGood = { code: "KeyA", ctrlKey: true };
		const actionBad = vi.fn();
		const actionGood = vi.fn();

		shortcuts.bind(bindBad, actionBad);
		shortcuts.bind(bindGood, actionGood);
		shortcuts.handleKeyDown(
			new KeyboardEvent("keydown", {
				code: "KeyA",
				ctrlKey: true,
			}),
		);
		expect(actionBad).toHaveBeenCalledTimes(0);
		expect(actionGood).toHaveBeenCalledTimes(1);
	});

	it.each(["input", "textarea"])(
		"should not match any bindings when an element of type %s is focused",
		(nodeName: string) => {
			const shortcuts = new KeyboardShortcuts();
			const binding = { code: "KeyA" };
			const action = vi.fn();
			const onkeydownInvoke = vi.fn();

			function doOnKeyDown() {
				onkeydownInvoke();
				shortcuts.handleKeyDown(event);
			}
			document.onkeydown = doOnKeyDown;
			const element = document.createElement(nodeName);
			element.onkeydown = doOnKeyDown;
			document.body.appendChild(element);
			shortcuts.bind(binding, action);
			const event = new KeyboardEvent("keydown", {
				code: "KeyA",
			});
			document.dispatchEvent(event);
			element.dispatchEvent(event);
			expect(action).toHaveBeenCalledTimes(1);
			expect(onkeydownInvoke).toHaveBeenCalledTimes(2);
		},
	);

	it("should ignore shortcuts while an IME is composing", () => {
		const shortcuts = new KeyboardShortcuts();
		const binding = { code: "KeyM" };
		const action = vi.fn();

		shortcuts.bind(binding, action);
		shortcuts.handleKeyDown(new KeyboardEvent("keydown", { code: "KeyM", isComposing: true }));
		shortcuts.handleKeyDown(
			new KeyboardEvent("keydown", { code: "KeyM", keyCode: 229 } as KeyboardEventInit),
		);
		expect(action).not.toHaveBeenCalled();

		shortcuts.handleKeyDown(new KeyboardEvent("keydown", { code: "KeyM" }));
		expect(action).toHaveBeenCalledTimes(1);
	});

	it("should ignore shortcuts from contenteditable elements", () => {
		const shortcuts = new KeyboardShortcuts();
		const binding = { code: "KeyM" };
		const action = vi.fn();
		shortcuts.bind(binding, action);

		const editable = document.createElement("div");
		editable.setAttribute("contenteditable", "true");
		document.body.appendChild(editable);
		const event = new KeyboardEvent("keydown", { code: "KeyM", bubbles: true });
		editable.dispatchEvent(event);
		shortcuts.handleKeyDown(event);
		expect(action).not.toHaveBeenCalled();
		editable.remove();
	});

	it("should automatically unbind keys when the calling component is unmounted", () => {
		const shortcuts = new KeyboardShortcuts();
		const binding = { code: "KeyA" };
		const action = vi.fn();

		const component = defineComponent({
			setup() {
				shortcuts.bind(binding, action);
				return h("div");
			},
		});
		const wrapper = mount(component);

		shortcuts.handleKeyDown(new KeyboardEvent("keydown", binding));
		expect(action).toHaveBeenCalledTimes(1);

		wrapper.unmount();
		shortcuts.handleKeyDown(new KeyboardEvent("keydown", binding));
		expect(action).toHaveBeenCalledTimes(1);
	});
});
