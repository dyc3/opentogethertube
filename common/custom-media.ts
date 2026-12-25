import type { CustomMediaManifest } from "./models/zod-schemas.js";

/**
 * Resolves all URLs in a custom media manifest against the URL the manifest was served from.
 * Absolute URLs are unaffected.
 * @param manifestUrl The URL of the manifest.
 */
export function resolveManifestUrls(
	manifest: CustomMediaManifest,
	manifestUrl: string,
): CustomMediaManifest {
	const resolve = (url: string) => new URL(url, manifestUrl).href;
	return {
		...manifest,
		thumbnail: manifest.thumbnail ? resolve(manifest.thumbnail) : undefined,
		sources: manifest.sources.map(source => ({ ...source, url: resolve(source.url) })),
		textTracks: manifest.textTracks?.map(track => ({ ...track, url: resolve(track.url) })),
	};
}
