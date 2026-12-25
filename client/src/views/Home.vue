<template>
	<div class="home">
		<!-- HERO -->
		<section class="hero ott-vignette">
			<HeroShaderLight v-if="showShader && isLightTheme" aria-hidden="true" />
			<HeroShader v-else-if="showShader" aria-hidden="true" />
			<div
				class="relative z-10 mx-auto flex min-h-[88vh] max-w-5xl flex-col justify-center px-6 py-24"
			>
				<span class="label-mono mb-6 flex items-center gap-3 text-primary">
					<span
						class="inline-block size-2 animate-pulse rounded-full bg-primary shadow-[0_0_10px_var(--primary)]"
					></span>
					<T>Now showing · No sign-up required</T>
				</span>
				<h1
					class="hero-title marquee-flicker ott-text-scanlines"
					:data-text="t`Enjoy Together.`"
				>
					<T>Enjoy Together.</T>
				</h1>
				<p class="mt-6 max-w-2xl text-lg text-muted-foreground md:text-xl">
					<T
						>Real-time synchronized playback. Optional voting system. Dark theme. No
						sign up required. All Open Source. It's never been easier to watch videos
						together.</T
					>
				</p>
				<div class="mt-10 flex flex-col gap-4 sm:flex-row">
					<Button variant="default" size="xl" @click="createTempRoom">
						<Icon :icon="mdiPlay" class="size-5" />
						<T>Create Room</T>
					</Button>
					<Button variant="marquee" size="xl" as-child>
						<router-link to="/rooms"><T>Browse Rooms</T></router-link>
					</Button>
					<Button variant="marquee" size="xl" as-child>
						<a href="https://github.com/dyc3/opentogethertube">
							<Icon :icon="mdiGithub" class="size-5" />
							<T>View Source</T>
						</a>
					</Button>
				</div>
			</div>
			<div class="hero-filmstrip" aria-hidden="true"></div>
		</section>

		<!-- CONTENT -->
		<div class="mx-auto max-w-6xl px-6 py-20">
			<!-- intro -->
			<section class="mb-24 max-w-3xl">
				<h2 class="section-title"><T>Remote Watch Parties Just Got a Lot Easier</T></h2>
				<div class="mt-6 flex flex-col gap-4 text-muted-foreground">
					<p>
						<T>
							<strong class="text-foreground">OpenTogetherTube</strong> is a real-time
							video synchronization platform. It's easy to use and has no sign up
							required. Just create a room, add videos and invite your friends. BOOM!
							You're ready to binge videos with your friends until 3AM.
						</T>
					</p>
					<p>
						<T
							>The original TogetherTube was loved for it's simple interface, and how
							easy it was to start watching videos right away. OpenTogetherTube aims
							to be just as easy, and then improve on top of that to make it even
							better.</T
						>
					</p>
					<p>
						<T>
							Currently, you can watch online videos with your friends from Youtube,
							Vimeo, direct links to .mp4 videos, and
							<a
								href="https://github.com/dyc3/opentogethertube/labels/service%20support%20request"
								>more are on the way</a
							>.
						</T>
					</p>
				</div>
			</section>

			<!-- features -->
			<section class="mb-24">
				<h2 class="section-title mb-10"><T>Core Features</T></h2>
				<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
					<article
						v-for="(feat, i) in features"
						:key="feat.key"
						class="feature-card"
						:style="{ animationDelay: `${i * 70}ms` }"
					>
						<Icon :icon="feat.icon" class="size-7 text-primary" />
						<h3 class="mt-4 text-2xl tracking-wide">
							{{ m(feat.title) }}
						</h3>
						<p class="mt-2 text-sm leading-relaxed text-muted-foreground">
							{{ m(feat.text) }}
						</p>
						<span class="feature-index label-mono">{{
							String(i + 1).padStart(2, "0")
						}}</span>
					</article>
				</div>
			</section>

			<!-- support -->
			<section class="mb-20 grid gap-10 md:grid-cols-2 md:items-center">
				<div>
					<h2 class="section-title"><T>Support Development</T></h2>
					<p class="mt-6 text-muted-foreground">
						<T>
							<strong class="text-foreground"
								>OpenTogetherTube would not be possible without the help of
								contributors and supporters like you.</strong
							>
							Get involved with development by contributing your ideas or code, or
							show your support by becoming a sponsor. All donations are used to pay
							for hosting costs, for the development of OpenTogetherTube, and to keep
							OpenTogetherTube ad-free.
						</T>
					</p>
				</div>
				<div class="flex flex-col gap-3">
					<h3 class="text-xl tracking-wide text-muted-foreground">
						<T>How Can I Help?</T>
					</h3>
					<Button variant="default" size="lg" class="w-full" as-child>
						<a href="https://github.com/sponsors/dyc3" target="_blank">
							<Icon :icon="mdiHeart" class="size-5" />
							<T>Become a Sponsor</T>
						</a>
					</Button>
					<Button variant="signal" size="lg" class="w-full" as-child>
						<a href="https://github.com/dyc3/opentogethertube" target="_blank">
							<Icon :icon="mdiXml" class="size-5" />
							<T>Contribute</T>
						</a>
					</Button>
				</div>
			</section>

			<p class="mb-10 text-sm italic text-dim">
				<T
					>Disclaimer: The OpenTogetherTube project is not associated with TogetherTube
					nor Watch2Gether.</T
				>
			</p>

			<AppFooter />
		</div>
	</div>
</template>

<script lang="ts" setup>
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import {
	mdiHeart,
	mdiXml,
	mdiPlay,
	mdiGithub,
	mdiSync,
	mdiPin,
	mdiWeatherNight,
	mdiShieldLock,
	mdiVote,
	mdiContentCopy,
} from "@mdi/js";
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref } from "vue";
import { createRoomHelper } from "@/util/roomcreator";
import { useStore } from "@/store";
import AppFooter from "@/components/AppFooter.vue";
import { T, msg, useGT, useMessages } from "gt-vue";

const t = useGT();
const m = useMessages();

// Lazy-loaded: pulls in the shaders/three.js bundle as its own chunk so it
// doesn't bloat the landing page's initial JS. The .hero CSS gradient shows
// as a fallback until the shader chunk loads and the canvas mounts.
const HeroShader = defineAsyncComponent(() => import("@/components/HeroShader.vue"));
const HeroShaderLight = defineAsyncComponent(() => import("@/components/HeroShaderLight.vue"));

// Dark themes use the moody amber Plasma; light themes get the "Silk" liquid
// mesh, which reads far better on a pale page. Track the active theme so we can
// pick the right hero backdrop and re-pick when the user switches themes.
const LIGHT_THEMES = ["light", "strawberry"];
const currentTheme = ref(document.documentElement.getAttribute("data-theme") || "dark");
const isLightTheme = computed(() => LIGHT_THEMES.includes(currentTheme.value));
const reducedMotion = ref(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
const showShader = computed(() => !reducedMotion.value);
let themeObserver: MutationObserver | null = null;
let reducedMotionQuery: MediaQueryList | null = null;

function updateReducedMotion(event: MediaQueryList | MediaQueryListEvent) {
	reducedMotion.value = event.matches;
}

onMounted(() => {
	themeObserver = new MutationObserver(() => {
		currentTheme.value = document.documentElement.getAttribute("data-theme") || "dark";
	});
	themeObserver.observe(document.documentElement, {
		attributes: true,
		attributeFilter: ["data-theme"],
	});
	reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
	updateReducedMotion(reducedMotionQuery);
	reducedMotionQuery.addEventListener("change", updateReducedMotion);
});
onBeforeUnmount(() => {
	themeObserver?.disconnect();
	reducedMotionQuery?.removeEventListener("change", updateReducedMotion);
});
// ------------------------------------------------------------------------------

const store = useStore();

const features = [
	{
		key: "synchronized-playback",
		icon: mdiSync,
		title: msg`Synchronized Playback`,
		text: msg`You hit play, and the video plays for everybody in the room. Simple as that.`,
	},
	{
		key: "permanent-rooms",
		icon: mdiPin,
		title: msg`Permanent Rooms`,
		text: msg`You and the squad come here often? Avoid the hastle of sending out a new link every time. Permanent rooms get a custom url that doesn't change.`,
	},
	{
		key: "dark-theme",
		icon: mdiWeatherNight,
		title: msg`Dark Theme`,
		text: msg`Watching Vine compilations late at night? OpenTogetherTube has a dark theme by default so your eyes won't suffer.`,
	},
	{
		key: "room-permissions",
		icon: mdiShieldLock,
		title: msg`Room Permissions`,
		text: msg`Tired of random goofballs joining your room and adding lots of loud videos to your chill lofi hip-hop listening session? Just block them from adding videos.`,
	},
	{
		key: "voting-system",
		icon: mdiVote,
		title: msg`Voting System`,
		text: msg`Can't decide what to watch next? Switch the queue to the vote system and let democracy do what it does best.`,
	},
	{
		key: "playlist-copying",
		icon: mdiContentCopy,
		title: msg`Playlist Copying`,
		text: msg`Add entire playlists or channels to the video queue all at once so you don't have to sit there adding each video to the queue one by one. It's the best way to binge watch that new channel with your friends.`,
	},
];

async function createTempRoom() {
	await createRoomHelper(store);
}
</script>

<style scoped>
.home {
	width: 100%;
}

/* ── hero ── */
.hero {
	position: relative;
	overflow: hidden;
	background: radial-gradient(
			60% 50% at 50% 0%,
			color-mix(in srgb, var(--primary) 10%, transparent),
			transparent 70%
		),
		var(--ink);
	border-bottom: 1px solid var(--line-strong);
}
.hero-filmstrip {
	position: absolute;
	bottom: 0;
	left: 0;
	right: 0;
	height: 18px;
	background: repeating-linear-gradient(to right, var(--primary) 0 14px, transparent 14px 34px);
	opacity: 0.5;
	mask-image: linear-gradient(to right, transparent, black 10%, black 90%, transparent);
}
.hero-title {
	/* shrink-wrap to the text so the scoped scanline overlay hugs the
	   lettering instead of spanning the full hero width (the hero is a
	   flex column, so opt out of the default stretch) */
	align-self: flex-start;
	font-family: var(--font-display);
	font-size: var(--hero-size);
	line-height: var(--hero-leading);
	letter-spacing: 0.01em;
	color: var(--primary);
	text-shadow: var(--hero-text-glow);
}

/* ── sections ── */
.section-title {
	font-family: var(--font-display);
	font-size: clamp(2rem, 5vw, 3rem);
	letter-spacing: 0.02em;
	position: relative;
	padding-left: 1rem;
}
.section-title::before {
	content: "";
	position: absolute;
	left: 0;
	top: 0.1em;
	bottom: 0.1em;
	width: 4px;
	background: var(--primary);
	box-shadow: 0 0 12px var(--primary);
}

/* ── feature cards ── */
.feature-card {
	position: relative;
	overflow: hidden;
	border: 1px solid var(--line);
	border-radius: var(--radius-lg);
	background: linear-gradient(160deg, var(--card), var(--background));
	padding: 1.75rem;
	box-shadow: var(--shadow-panel);
	transition: border-color 0.2s ease, transform 0.2s ease, box-shadow 0.2s ease;
	animation: ott-fade-up 0.6s cubic-bezier(0.16, 1, 0.3, 1) both;
}
.feature-card:hover {
	border-color: color-mix(in srgb, var(--primary) 55%, transparent);
	transform: translateY(-4px);
	box-shadow: var(--shadow-panel), var(--glow-primary);
}
.feature-card h3 {
	font-family: var(--font-display);
	color: var(--foreground);
}
.feature-index {
	position: absolute;
	top: 1rem;
	right: 1.1rem;
	color: var(--text-dim, var(--muted-foreground));
	opacity: 0.5;
}
</style>
