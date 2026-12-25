<template>
	<div class="disconnected">
		<h1
			class="font-display text-4xl text-primary text-shadow-glow-primary light:text-shadow-none"
		>
			<T>Disconnected</T>
		</h1>
		<span class="dc-reason label-mono text-muted-foreground">{{ reasonText() }}</span>
		<Button variant="marquee" as-child>
			<router-link to="/rooms"><T>Find Another Room</T></router-link>
		</Button>
	</div>
</template>

<script lang="ts" setup>
import { Button } from "@/components/ui/button";
import { T, useMessages } from "gt-vue";
import { disconnectReasonMessages, unknownDisconnectReasonMessage } from "@/messages";
import { useConnection } from "@/plugins/connection";

const m = useMessages();
const connection = useConnection();

function reasonText() {
	const reason = connection.kickReason.value;
	return m((reason && disconnectReasonMessages[reason]) || unknownDisconnectReasonMessage);
}
</script>

<style scoped>
.disconnected {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	height: 100%;
	width: 100%;
	gap: 1rem;
}
</style>
