import { inject, type InjectionKey, onUnmounted } from "vue";
import _ from "lodash";

const BINDING_DEFAULTS = {
	ctrlKey: false,
	shiftKey: false,
};

export class KeyboardShortcuts {
	shortcuts: [KeyBindingStrict, (event: KeyboardEvent) => void][] = [];

	bind(binding: KeyBinding | KeyBinding[], action: (event: KeyboardEvent) => void) {
		if (Array.isArray(binding)) {
			for (const b of binding) {
				this.bind(b, action);
			}
		} else {
			const bindStrict: KeyBindingStrict = _.defaults(binding, BINDING_DEFAULTS);

			// don't allow duplicate bindings
			for (const [b] of this.shortcuts) {
				if (_.isEqual(b, bindStrict)) {
					console.warn("duplicate keyboard shortcut binding", bindStrict);
					return;
				}
			}

			this.shortcuts.push([bindStrict, action]);

			try {
				onUnmounted(() => {
					this.unbind(binding);
				});
			} catch (e) {
				console.warn("could not set up onUnmounted hook for keybind", binding, e);
			}
		}
	}

	unbind(binding: KeyBinding) {
		const bindStrict: KeyBindingStrict = _.defaults(binding, BINDING_DEFAULTS);

		this.shortcuts = this.shortcuts.filter(s => {
			return !_.isEqual(s[0], bindStrict);
		});
	}

	handleKeyDown(event: KeyboardEvent) {
		// Never steal keys while an IME is composing (e.g. typing pinyin to pick a Chinese
		// candidate), or when a shortcut was already handled by the focused widget.
		if (event.defaultPrevented || event.isComposing || event.keyCode === 229) {
			return;
		}
		if (event.target instanceof Element) {
			const target = event.target;
			const isContentEditable =
				target instanceof HTMLElement &&
				(target.isContentEditable ||
					(target.hasAttribute("contenteditable") &&
						target.getAttribute("contenteditable") !== "false"));
			if (
				target.nodeName === "INPUT" ||
				target.nodeName === "TEXTAREA" ||
				target.nodeName === "SELECT" ||
				isContentEditable
			) {
				return;
			}
		}

		for (const [binding, action] of this.shortcuts) {
			if (this.eventMatches(event, binding)) {
				event.preventDefault();
				console.debug("found matching binding", binding);
				action(event);
				return;
			}
		}
	}

	private eventMatches(event: KeyboardEvent, binding: KeyBindingStrict) {
		return (
			event.code === binding.code &&
			event.ctrlKey === binding.ctrlKey &&
			event.shiftKey === binding.shiftKey
		);
	}
}

export const RoomKeyboardShortcutsKey: InjectionKey<KeyboardShortcuts> = Symbol("room:keyboard");

interface KeyBinding {
	shiftKey?: boolean;
	ctrlKey?: boolean;
	code: string;
}

interface KeyBindingStrict {
	shiftKey: boolean;
	ctrlKey: boolean;
	code: string;
}

export function useRoomKeyboardShortcuts(): KeyboardShortcuts | undefined {
	return inject(RoomKeyboardShortcutsKey);
}
