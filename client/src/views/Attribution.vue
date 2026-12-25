<template>
	<div class="mx-auto max-w-3xl px-6 py-16">
		<span class="label-mono text-signal"><T>Credits</T></span>
		<h1 class="font-display mt-2 text-4xl tracking-wide"><T>Attribution</T></h1>
		<Separator class="my-6" />
		<p class="text-muted-foreground">
			<T>
				Uses SponsorBlock data from
				<a href="https://sponsor.ajay.app" class="text-signal hover:text-primary"
					>https://sponsor.ajay.app</a
				>
			</T>
		</p>
	</div>
</template>

<script setup lang="ts">
import { Separator } from "@/components/ui/separator";
import { T } from "gt-vue";
</script>
