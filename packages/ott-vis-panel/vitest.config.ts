/// <reference types="vitest" />
import path from "node:path";
import { defineConfig } from "vitest/config";

process.env.TZ = "UTC";

export default defineConfig({
	resolve: {
		alias: {
			aggregate: path.resolve(__dirname, "src/aggregate.ts"),
			chartutils: path.resolve(__dirname, "src/chartutils.ts"),
			colors: path.resolve(__dirname, "src/colors.ts"),
			components: path.resolve(__dirname, "src/components"),
			eventbus: path.resolve(__dirname, "src/eventbus.ts"),
			treeutils: path.resolve(__dirname, "src/treeutils.ts"),
			types: path.resolve(__dirname, "src/types.ts"),
		},
	},
	test: {
		globals: true,
		environment: "jsdom",
		setupFiles: ["./vitest.setup.ts"],
		include: ["src/**/__tests__/**/*.{js,jsx,ts,tsx}", "src/**/*.{spec,test}.{js,jsx,ts,tsx}"],
		passWithNoTests: true,
		// Keeps the --maxWorkers 4 limit from the previous Jest test scripts. Vitest 1 needs a
		// matching minWorkers, or it refuses to start on machines with more than 4 CPUs.
		minWorkers: 4,
		maxWorkers: 4,
		css: false,
		coverage: {
			provider: "v8",
			reporter: ["text-summary", "text", "json", "html"],
			include: ["src/**/*.{js,ts}"],
			exclude: [
				"**/node_modules/**",
				"**/dist/**",
				"**/.config/**",
				"**/coverage/**",
				"**/*.{spec,test}.{js,ts,tsx}",
			],
		},
	},
});
