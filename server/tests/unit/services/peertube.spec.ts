import { describe, it, expect, beforeAll, beforeEach, vi, type MockInstance } from "vitest";
import PeertubeAdapter from "../../../services/peertube.js";
import fs from "node:fs";
import { InvalidVideoIdException } from "../../../exceptions.js";
import type { AxiosRequestHeaders, AxiosResponse } from "axios";
import { conf } from "../../../ott-config.js";

const validVideoLinks = [
	[
		"tube.shanti.cafe:96kFpg7fs4LwYkFCMFv51E",
		"https://tube.shanti.cafe/w/96kFpg7fs4LwYkFCMFv51E",
	],
];

const invalidLinks = ["https://tube.shanti.cafe/", "https://tube.shanti.cafe/w/"];

const FIXTURE_DIRECTORY = "./tests/unit/fixtures/services/peertube";

describe("Peertube", () => {
	const adapter = new PeertubeAdapter();
	const FIXTURES: Map<string, string> = new Map();
	let apiGetMock: MockInstance;

	beforeAll(async () => {
		await adapter.initialize();

		for (const file of fs.readdirSync(FIXTURE_DIRECTORY)) {
			FIXTURES.set(
				file.split(".")[0],
				fs.readFileSync(`${FIXTURE_DIRECTORY}/${file}`, "utf8"),
			);
		}

		apiGetMock = vi.spyOn(adapter.api, "get").mockImplementation(async (url: string) => {
			const videoid = adapter.getVideoId(url);
			// biome-ignore lint/correctness/noUnusedVariables: biome migration
			const [host, id] = videoid.split(":");
			const fixtureText = FIXTURES.get(id);
			if (!fixtureText) {
				throw new Error(`Fixture not found for ${id}`);
			}
			let data;
			try {
				data = JSON.parse(fixtureText);
				// biome-ignore lint/correctness/noUnusedVariables: biome migration
			} catch (e) {
				data = fixtureText;
			}
			const resp: AxiosResponse = {
				status: 200,
				statusText: "OK",
				data,
				headers: {},
				config: {
					headers: {} as AxiosRequestHeaders,
				},
			};
			return resp;
		});
	});

	beforeEach(() => {
		apiGetMock.mockClear();
	});

	describe("canHandleURL", () => {
		it.each(validVideoLinks.map(l => l[1]))("Accepts %s", link => {
			expect(adapter.canHandleURL(link)).toBe(true);
		});

		it.each(invalidLinks)("Rejects %s", link => {
			expect(adapter.canHandleURL(link)).toBe(false);
		});
	});

	describe("isCollectionURL", () => {
		it("Always returns false because collections aren't supported", () => {
			expect(adapter.isCollectionURL("")).toBe(false);
		});
	});

	describe("getVideoId", () => {
		it.each(validVideoLinks)("Extracts %s from %s", (id, link) => {
			expect(adapter.getVideoId(link)).toBe(id);
		});
	});

	describe("fetchVideoInfo", () => {
		const videoId = "the.jokertv.eu:no-hls";

		it("Returns a promise", () => {
			expect(adapter.fetchVideoInfo(videoId)).toBeInstanceOf(Promise);
		});

		it("Throws an error if videoId is invalid", () => {
			return expect(adapter.fetchVideoInfo("")).rejects.toThrowError(InvalidVideoIdException);
		});
	});

	it.each([false, true])("omits null descriptions with emit_as_direct=%s", async direct => {
		conf.set("info_extractor.peertube.emit_as_direct", direct);
		const data = JSON.parse(FIXTURES.get("no-hls")!);
		apiGetMock.mockResolvedValueOnce({ data: { ...data, description: null } });
		const result = await adapter.fetchVideoInfo("the.jokertv.eu:no-hls");
		expect(result.description).toBeUndefined();
	});

	it("Fetches no-hls video as peertube video", async () => {
		conf.set("info_extractor.peertube.emit_as_direct", false);
		const result = await adapter.fetchVideoInfo("the.jokertv.eu:no-hls");
		expect(apiGetMock).toBeCalled();

		expect(result).toMatchObject({
			service: "peertube",
			id: "the.jokertv.eu:no-hls",
			title: "Cycles Demoreel 2014",
			length: 94,
			thumbnail:
				"https://the.jokertv.eu/static/thumbnails/4181f15c-d5b3-4a5c-8981-51a0aa5dce49.jpg",
		});
	});

	it("Fetches no-hls video as direct video", async () => {
		conf.set("info_extractor.peertube.emit_as_direct", true);
		const result = await adapter.fetchVideoInfo("the.jokertv.eu:no-hls");
		expect(apiGetMock).toBeCalled();

		expect(result).toMatchObject({
			service: "direct",
			id: "https://video.blender.org/static/webseed/35a0adab-40e2-4080-a8e8-a8b28afd4180-1080.mp4",
			title: "Cycles Demoreel 2014",
			length: 94,
			thumbnail:
				"https://the.jokertv.eu/static/thumbnails/4181f15c-d5b3-4a5c-8981-51a0aa5dce49.jpg",
		});
	});
});
