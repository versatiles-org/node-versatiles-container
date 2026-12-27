import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const VECTOR = '/?file=island.versatiles&layer=water_polygons&lon=-97.789&lat=62.644&zoom=14';
const RASTER = '/?file=dummy-raster.versatiles&type=raster&lon=0&lat=0&zoom=1';

/** Makes the browser act like one that can't decompress Brotli. */
async function removeBrotli(page: Page): Promise<void> {
	await page.addInitScript(() => {
		const Native = DecompressionStream;
		window.DecompressionStream = class {
			constructor(format: CompressionFormat) {
				if ((format as string) === 'brotli') throw new TypeError('Unsupported format');
				return new Native(format);
			}
		} as typeof DecompressionStream;
	});
}

function hasBrotli(page: Page): Promise<boolean> {
	return page.evaluate(() => {
		try {
			return Boolean(new DecompressionStream('brotli' as CompressionFormat));
		} catch {
			return false;
		}
	});
}

/** Opens a map and waits until it has drawn everything. */
async function openMap(page: Page, url: string): Promise<{ ranges: string[]; wasm: string[] }> {
	const ranges: string[] = [];
	const wasm: string[] = [];
	page.on('request', (request) => {
		if (request.url().endsWith('.versatiles')) ranges.push(request.headers().range ?? 'none');
		if (request.url().endsWith('.wasm')) wasm.push(request.url());
	});
	await page.goto(url);
	await page.waitForFunction(() => window.errors?.length > 0 || window.map?.loaded());
	expect(await page.evaluate(() => window.errors)).toEqual([]);
	return { ranges, wasm };
}

const countFeatures = (page: Page): Promise<number> =>
	page.evaluate(() => window.map.queryRenderedFeatures().length);

test('shows a vector container', async ({ page }) => {
	const { ranges, wasm } = await openMap(page, VECTOR);
	expect(await countFeatures(page)).toBeGreaterThan(0);

	// the header, the metadata and the indexes are read once, and so is each tile
	expect(ranges.length).toBeGreaterThan(4);
	expect(new Set(ranges).size).toBe(ranges.length);

	// the decoder is only loaded where it is needed
	expect(wasm).toHaveLength((await hasBrotli(page)) ? 0 : 1);
});

test('shows a vector container without native Brotli', async ({ page }) => {
	await removeBrotli(page);
	const { wasm } = await openMap(page, VECTOR);
	expect(await countFeatures(page)).toBeGreaterThan(0);
	expect(wasm).toHaveLength(1);
});

test('shows a raster container', async ({ page }) => {
	await openMap(page, RASTER);
	const pixel = await page.evaluate(() => {
		const canvas = window.map.getCanvas();
		const gl = canvas.getContext('webgl2');
		const data = new Uint8Array(4);
		gl?.readPixels(canvas.width / 2, canvas.height / 2, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, data);
		return [...data];
	});
	// #c02040, which color management may shift slightly
	[0xc0, 0x20, 0x40, 0xff].forEach((value, i) => {
		expect(Math.abs((pixel[i] ?? 0) - value)).toBeLessThanOrEqual(3);
	});
});

test('attributes the data and keeps to the zoom levels of the container', async ({ page }) => {
	await openMap(page, RASTER);
	const source = await page.evaluate(() => {
		const { attribution, minzoom, maxzoom, tileSize } = window.map.getSource('test') as unknown as {
			attribution: string;
			minzoom: number;
			maxzoom: number;
			tileSize: number;
		};
		return { attribution, minzoom, maxzoom, tileSize };
	});
	expect(source).toEqual({ attribution: 'test data', minzoom: 0, maxzoom: 1, tileSize: 256 });
});
