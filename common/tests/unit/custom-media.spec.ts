import { describe, expect, it } from "vitest";
import { resolveManifestUrls } from "../../custom-media.js";
import { type CustomMediaManifest, CustomMediaManifestSchema } from "../../models/zod-schemas.js";

const MANIFEST_URL = "https://example.com/shows/one/manifest.json";

function manifestWithUrl(url: string): CustomMediaManifest {
	return {
		title: "Test",
		duration: 10,
		live: false,
		thumbnail: url,
		sources: [{ url, contentType: "video/mp4", quality: 720 }],
		textTracks: [{ url, contentType: "text/vtt", srclang: "en" }],
	};
}

describe("resolveManifestUrls", () => {
	it.each([
		["file.bin", "https://example.com/shows/one/file.bin"],
		["./file.bin", "https://example.com/shows/one/file.bin"],
		["../file.bin", "https://example.com/shows/file.bin"],
		["/media/file.bin", "https://example.com/media/file.bin"],
		["https://cdn.example.org/file.bin?a=1", "https://cdn.example.org/file.bin?a=1"],
	])("resolves %s in every URL field", (url, expected) => {
		expect(resolveManifestUrls(manifestWithUrl(url), MANIFEST_URL)).toEqual(
			manifestWithUrl(expected),
		);
	});

	it("does not leak the manifest's query string into resolved URLs", () => {
		const resolved = resolveManifestUrls(
			manifestWithUrl("file.bin"),
			`${MANIFEST_URL}?token=secret/path`,
		);
		expect(resolved.sources[0].url).toBe("https://example.com/shows/one/file.bin");
	});

	it("leaves omitted optional fields undefined", () => {
		const {
			thumbnail: _thumbnail,
			textTracks: _textTracks,
			...manifest
		} = manifestWithUrl("file.bin");
		const resolved = resolveManifestUrls(manifest, MANIFEST_URL);
		expect(resolved.thumbnail).toBeUndefined();
		expect(resolved.textTracks).toBeUndefined();
	});
});

describe("CustomMediaManifestSchema URLs", () => {
	it.each(["file.bin", "./file.bin", "../file.bin", "/file.bin", "https://example.com/file.bin"])(
		"accepts %s",
		url => {
			expect(CustomMediaManifestSchema.safeParse(manifestWithUrl(url)).success).toBe(true);
		},
	);

	// blank URLs would otherwise resolve to the manifest itself
	it.each(["", "  ", "http://"])("rejects %j in every URL field", url => {
		const result = CustomMediaManifestSchema.safeParse(manifestWithUrl(url));
		const issues = result.success ? [] : result.error.issues;
		const paths = new Set(issues.map(issue => issue.path.join(".")));
		expect(paths).toEqual(new Set(["thumbnail", "sources.0.url", "textTracks.0.url"]));
	});
});
