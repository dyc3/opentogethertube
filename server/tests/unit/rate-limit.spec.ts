import { describe, expect, it } from "vitest";
import { buildRateLimiter, setRateLimitHeaders } from "../../rate-limit.js";

describe("rate limit headers", () => {
	it("emits an ASCII HTTP-date for X-RateLimit-Reset regardless of system locale", () => {
		buildRateLimiter();
		const headers = new Map<string, string | number | string[]>();
		const res = {
			set(key: string, value: string | number | string[]) {
				headers.set(key, value);
				return this;
			},
		};

		setRateLimitHeaders(
			res,
			{
				remainingPoints: 42,
				msBeforeNext: 60_000,
			} as never,
		);

		const reset = String(headers.get("X-RateLimit-Reset"));
		expect(reset).toMatch(/^[A-Z][a-z]{2}, \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT$/);
		expect(reset).toMatch(/^[\x20-\x7e]+$/);
	});
});
