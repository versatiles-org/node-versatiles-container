import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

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

/** The share of the map's pixels that have a color, which color management may shift slightly. */
function shareOfColor(page: Page, color: [number, number, number]): Promise<number> {
	return page.evaluate((color) => {
		const { width, height } = window.map.getCanvas();
		const gl = window.map.getCanvas().getContext('webgl2');
		const data = new Uint8Array(width * height * 4);
		gl?.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data);

		let count = 0;
		for (let i = 0; i < data.length; i += 4) {
			const matches = [...color, 255].every((v, j) => Math.abs((data[i + j] ?? 0) - v) <= 3);
			if (matches) count++;
		}
		return count / (width * height);
	}, color);
}

// Drawing is slow without a real GPU, as in CI. So there is only one test, which opens one map
// with both containers and checks everything on it. The checks are soft: all of them run, even if
// one fails.
test('shows containers in MapLibre', async ({ page, browserName }) => {
	const ranges: string[] = [];
	const wasm: string[] = [];
	page.on('request', (request) => {
		const file = new URL(request.url()).pathname;
		if (file.endsWith('.versatiles')) ranges.push(`${file} ${request.headers().range ?? 'none'}`);
		if (file.endsWith('.wasm')) wasm.push(file);
	});

	// Chromium always tests the WASM decoder, even once it can decompress Brotli itself, and
	// Firefox always tests the native one. WebKit has a native one on macOS, but not on Linux.
	const native =
		browserName === 'webkit' ? process.platform === 'darwin' : browserName === 'firefox';
	if (browserName === 'chromium') await removeBrotli(page);

	await test.step('draws the map without errors', async () => {
		await page.goto('/');
		await page.waitForFunction(() => window.errors?.length > 0 || window.idle);
		expect(await page.evaluate(() => window.errors)).toEqual([]);
	});

	await test.step('shows the raster and the vector tiles', async () => {
		expect.soft(await shareOfColor(page, [0xc0, 0x20, 0x40])).toBeGreaterThan(0.5);
		expect.soft(await shareOfColor(page, [0, 0, 0])).toBeGreaterThan(0.001);
	});

	await test.step('attributes the data and keeps to the zoom levels of the container', async () => {
		const source = await page.evaluate(() => {
			const { attribution, minzoom, maxzoom, tileSize } = window.map.getSource(
				'raster',
			) as unknown as Record<string, unknown>;
			return { attribution, minzoom, maxzoom, tileSize };
		});
		expect
			.soft(source)
			.toEqual({ attribution: 'test data', minzoom: 0, maxzoom: 1, tileSize: 256 });
	});

	await test.step('reads the header, the metadata, the indexes and each tile only once', () => {
		for (const file of ['/dummy-raster.versatiles', '/island.versatiles']) {
			// at least the header, the metadata, both indexes and one tile
			expect.soft(ranges.filter((r) => r.startsWith(file)).length, file).toBeGreaterThan(4);
		}
		expect.soft([...ranges].sort()).toEqual([...new Set(ranges)].sort());
	});

	await test.step('decompresses Brotli natively, or else with the WASM decoder', async () => {
		expect.soft(await hasBrotli(page)).toBe(native);
		expect.soft(wasm).toHaveLength(native ? 0 : 1);
	});

	await test.step('decompresses Zstandard with the WASM decoder', async () => {
		wasm.length = 0;
		const text = await page.evaluate(() => window.readText('dummy-zstd.versatiles', 1, 0, 1));
		expect.soft(text).toBe('tile 1/0/1');
		// no browser has a native one yet
		expect.soft(wasm.filter((file) => file.includes('zstd'))).toHaveLength(1);
	});
});
