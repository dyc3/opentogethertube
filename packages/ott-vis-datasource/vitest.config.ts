/// <reference types="vitest" />
import { defineConfig } from "vitest/config";

process.env.TZ = "UTC";

export default defineConfig({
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
			all: false,
			reporter: ["text-summary", "text", "json", "html"],
		},
	},
});
