import "./gt";
import { createApp } from "vue";
import { createGT } from "gt-vue";
import { QueryClient, VueQueryPlugin } from "@tanstack/vue-query";
import "./styles/fonts.css";
import "./styles/theme.css";
import App from "./App.vue";
import { store, key } from "./store";
import { router } from "./router";
import { OttRoomConnectionPlugin } from "./plugins/connection";
import { OttSfxPlugin } from "./plugins/sfx";

const queryClient = new QueryClient();

// default theme until settings load
if (!document.documentElement.dataset.theme) {
	document.documentElement.dataset.theme = "dark";
}

createApp(App)
	.use(store, key)
	.use(router)
	.use(VueQueryPlugin, { queryClient })
	.use(createGT({ locale: store.state.settings.locale }))
	.use(OttRoomConnectionPlugin)
	.use(OttSfxPlugin)
	.mount("#app");
