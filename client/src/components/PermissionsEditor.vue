<template>
	<div class="flex flex-col gap-4">
		<div class="flex flex-col gap-1 text-sm text-muted-foreground">
			<h3 class="font-display text-2xl tracking-wide text-foreground">
				<T>Permissions Editor</T>
			</h3>
			<p>
				<T
					>All permissions granted to less privileged users are automatically granted to
					more privileged users.</T
				>
			</p>
			<p>
				<T
					>Administrators are granted everything. Room owner is automatically
					Administrator, and can't be demoted.</T
				>
			</p>
			<p class="label-mono text-primary">
				<T>Viewing as</T>: {{ m(roleMessages[currentRole]) }}
			</p>
		</div>
		<div class="overflow-x-auto rounded-lg border">
			<Table>
				<TableHeader>
					<TableRow>
						<TableHead scope="col"><T>Permission</T></TableHead>
						<TableHead scope="col">{{
							m(roleMessages[Role.UnregisteredUser])
						}}</TableHead>
						<TableHead scope="col">{{
							m(roleMessages[Role.RegisteredUser])
						}}</TableHead>
						<TableHead scope="col">{{ m(roleMessages[Role.TrustedUser]) }}</TableHead>
						<TableHead scope="col">{{ m(roleMessages[Role.Moderator]) }}</TableHead>
						<TableHead scope="col">{{ m(roleMessages[Role.Administrator]) }}</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					<TableRow v-for="item in permissions" :key="item.name">
						<TableHead scope="row" class="font-mono text-xs whitespace-nowrap">
							{{ m(permissionMessages[item.name]) }}
						</TableHead>
						<TableCell v-for="r in 5" :key="r">
							<Checkbox
								v-if="
									r - 1 >= item.minRole &&
									(currentRole > r - 1 || currentRole < 0) &&
									r - 1 < 4 &&
									granted(rolePerms[r - 1])
								"
								v-model="item[r - 1]"
								:disabled="getLowestGranted(item) < r - 1"
								:data-cy="`perm-chk-${item.name}-${r - 1}`"
								@update:model-value="onCheckboxModified"
							/>
							<Checkbox
								v-else
								v-model="item[r - 1]"
								:disabled="true"
								:data-cy="`perm-chk-${item.name}-${r - 1}`"
							/>
						</TableCell>
					</TableRow>
				</TableBody>
			</Table>
		</div>
	</div>
</template>

<script lang="ts" setup>
import { Checkbox } from "@/components/ui/checkbox";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { ref, type Ref, toRefs, watch } from "vue";
import _ from "lodash";
import { PERMISSIONS, type Permission, Grants } from "ott-common/permissions";
import { Role } from "ott-common/models/types";
import { permissionMessages, roleMessages } from "@/messages";
import { useGrants } from "./composables/grants";
import { T, useMessages } from "gt-vue";

const m = useMessages();

const model = defineModel<Grants>({ required: true, validator: val => val instanceof Grants });
const props = withDefaults(
	defineProps<{
		modelValue: Grants;
		currentRole?: number;
	}>(),
	{
		currentRole: 4,
	},
);
const { currentRole } = toRefs(props);

const permissions: Ref<Permission[]> = ref(extractFromGrants(props.modelValue));
const granted = useGrants();

const rolePerms = {
	[Role.Moderator]: "configure-room.set-permissions.for-moderator",
	[Role.TrustedUser]: "configure-room.set-permissions.for-trusted-users",
	[Role.RegisteredUser]: "configure-room.set-permissions.for-all-registered-users",
	[Role.UnregisteredUser]: "configure-room.set-permissions.for-all-unregistered-users",
};

/**
 * Gets the id of the lowest role with this permission granted.
 */
function getLowestGranted(permission): Role {
	const value = _.min(_.keys(_.pickBy(permission, v => v === true)));
	if (value !== undefined) {
		return parseInt(value);
	} else {
		return 4;
	}
}

function extractFromGrants(grants: Grants): Permission[] {
	const extracted: Permission[] = [];
	for (const perm of PERMISSIONS) {
		for (let role = 4; role >= 0; role--) {
			let fullmask = grants.getMask(role);
			for (let r = role - 1; r >= 0; r--) {
				fullmask |= grants[r];
			}
			perm[role] = (fullmask & perm.mask) > 0;
		}
		extracted.push(perm);
	}
	return extracted;
}

function rebuildMasks(): Grants {
	const grants = {};
	for (let role = 4; role >= 0; role--) {
		grants[role] = 0;
	}
	for (let i = 0; i < PERMISSIONS.length; i++) {
		const lowest = getLowestGranted(permissions.value[i]);
		grants[lowest] |= PERMISSIONS[i].mask;
	}
	return new Grants(grants);
}

watch(model, value => {
	console.log("model changed", value);
	permissions.value = extractFromGrants(value);
});

function onCheckboxModified() {
	const masks = rebuildMasks();
	permissions.value = extractFromGrants(masks);
	model.value = masks;
}
</script>
