import { describe, expect, it } from "vitest";
import { Role } from "ott-common";
import { Grants, PERMISSIONS } from "ott-common/permissions";
import PermissionsEditor from "@/components/PermissionsEditor.vue";
import { i18n } from "@/i18n";
import { mountComponent } from "./component-test-utils";

function permissionCheckbox(permission: string, role: Role) {
	return `[data-cy="perm-chk-${permission}-${role}"]`;
}

function isChecked(element: Element) {
	return element.attributes.getNamedItem("aria-checked")?.value === "true";
}

describe("PermissionsEditor component", () => {
	it.each(PERMISSIONS.map(p => p.name))("has an English label for %s", name => {
		expect(i18n.global.te(`permissions-editor.permissions.${name}`, "en")).toBe(true);
	});

	it("shows localized permission labels instead of permission names", () => {
		const { wrapper } = mountComponent(PermissionsEditor, {
			props: { modelValue: new Grants(), currentRole: 4 },
		});

		const labels = wrapper.findAll('th[scope="row"]').map(header => header.text());
		expect(labels[0]).toBe("Play and pause");
		expect(labels).toEqual(
			PERMISSIONS.map(p => i18n.global.t(`permissions-editor.permissions.${p.name}`)),
		);
	});

	it("renders grants correctly", async () => {
		const grants = new Grants();
		grants.setRoleGrants(Role.UnregisteredUser, (1 << 0) | (1 << 1));
		const { wrapper } = mountComponent(PermissionsEditor, {
			props: { modelValue: grants, currentRole: 4 },
		});

		expect(
			isChecked(
				wrapper.get(permissionCheckbox("playback.play-pause", Role.UnregisteredUser))
					.element,
			),
		).toBe(true);
		expect(
			isChecked(
				wrapper.get(permissionCheckbox("playback.skip", Role.UnregisteredUser)).element,
			),
		).toBe(true);
		expect(
			isChecked(
				wrapper.get(permissionCheckbox("playback.play-pause", Role.RegisteredUser)).element,
			),
		).toBe(true);
		expect(
			isChecked(
				wrapper.get(permissionCheckbox("playback.skip", Role.RegisteredUser)).element,
			),
		).toBe(true);
		expect(
			isChecked(
				wrapper.get(permissionCheckbox("playback.seek", Role.RegisteredUser)).element,
			),
		).toBe(true);

		grants.setRoleGrants(Role.UnregisteredUser, 1 << 0);
		grants.setRoleGrants(Role.RegisteredUser, 1 << 1);
		await wrapper.setProps({ modelValue: grants });

		expect(
			isChecked(
				wrapper.get(permissionCheckbox("playback.play-pause", Role.UnregisteredUser))
					.element,
			),
		).toBe(true);
		expect(
			isChecked(
				wrapper.get(permissionCheckbox("playback.skip", Role.UnregisteredUser)).element,
			),
		).toBe(true);
		expect(
			isChecked(
				wrapper.get(permissionCheckbox("playback.play-pause", Role.RegisteredUser)).element,
			),
		).toBe(true);
		expect(
			isChecked(
				wrapper.get(permissionCheckbox("playback.skip", Role.RegisteredUser)).element,
			),
		).toBe(true);
		expect(
			isChecked(
				wrapper.get(permissionCheckbox("playback.seek", Role.RegisteredUser)).element,
			),
		).toBe(true);
	});

	it("handles clicking checkboxes", async () => {
		const grants = new Grants();
		grants.setRoleGrants(Role.UnregisteredUser, (1 << 0) | (1 << 1));
		const { wrapper } = mountComponent(PermissionsEditor, {
			props: { modelValue: grants, currentRole: 4 },
		});

		await wrapper
			.get(permissionCheckbox("playback.play-pause", Role.UnregisteredUser))
			.trigger("click");
		expect(
			isChecked(
				wrapper.get(permissionCheckbox("playback.play-pause", Role.UnregisteredUser))
					.element,
			),
		).toBe(false);
		expect(
			isChecked(
				wrapper.get(permissionCheckbox("playback.play-pause", Role.RegisteredUser)).element,
			),
		).toBe(true);

		await wrapper
			.get(permissionCheckbox("playback.skip", Role.UnregisteredUser))
			.trigger("click");
		expect(
			isChecked(
				wrapper.get(permissionCheckbox("playback.skip", Role.UnregisteredUser)).element,
			),
		).toBe(false);
		expect(
			isChecked(
				wrapper.get(permissionCheckbox("playback.skip", Role.RegisteredUser)).element,
			),
		).toBe(true);
	});
});
