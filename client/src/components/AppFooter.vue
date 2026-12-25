<template>
	<footer class="border-t pt-8 text-center">
		<p class="label-mono text-muted-foreground">
			{{ new Date().getFullYear() }} —
			<a href="https://carsonmcmanus.com/">Carson McManus</a> — <T>Made in America</T> —
			<T>Special Thanks to</T> <a href="https://softe.club">SEC</a> @ Stevens
		</p>
		<p class="mt-3 flex justify-center gap-4 label-mono">
			<router-link v-if="isOfficialSite()" to="/privacypolicy"
				><T>Privacy Policy</T></router-link
			>
			<router-link to="/attribution"><T>Attribution</T></router-link>
		</p>
		<p class="mt-3 font-mono text-xs text-dim">{{ gitCommit }}</p>
	</footer>
</template>

<script lang="ts" setup>
import { isOfficialSite } from "@/util/misc";
import { T } from "gt-vue";

const gitCommit = __COMMIT_HASH__;
</script>
