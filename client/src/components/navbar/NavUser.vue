<template>
	<DropdownMenu v-if="store.state.user">
		<DropdownMenuTrigger as-child>
			<Button
				variant="ghost"
				size="sm"
				:key="store.state.user.username"
				data-cy="user-logged-in"
			>
				<Icon :icon="mdiAccountCircle" class="size-4 text-signal" />
				{{ store.state.user.username }}
			</Button>
		</DropdownMenuTrigger>
		<DropdownMenuContent align="end" class="w-52">
			<DropdownMenuItem as-child>
				<router-link to="/account"><T>Account</T></router-link>
			</DropdownMenuItem>
			<DropdownMenuItem v-if="!store.state.user.discordLinked" @click="goLoginDiscord">
				<T>Link Discord</T>
			</DropdownMenuItem>
			<DropdownMenuSeparator />
			<DropdownMenuItem class="text-destructive" @click="$emit('logout')">
				<T>Log Out</T>
			</DropdownMenuItem>
		</DropdownMenuContent>
	</DropdownMenu>
	<Button v-else variant="outline" size="sm" data-cy="user-logged-out" @click="$emit('login')">
		<T>Log In</T>
	</Button>
</template>

<script lang="ts" setup>
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Icon } from "@/components/ui/icon";
import { mdiAccountCircle } from "@mdi/js";
import { goLoginDiscord } from "@/util/discord";
import { useStore } from "@/store";
import { T } from "gt-vue";

defineEmits(["login", "logout"]);
const store = useStore();
</script>
