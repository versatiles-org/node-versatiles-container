import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { Container, createProtocol, getTileJSON, IndexCache } from './browser.js';
import { Container as NodeContainer } from './index.js';
import { createProtocolHandler } from './lib/maplibre.js';
import type { Reader } from './browser.js';

// The browser's own decompression is covered by decompress_browser.test.ts and the browser
// tests. Here Node's stands in for it, because not every supported Node version has Brotli.
vi.mock('./lib/decompress_browser.js', () => import('./lib/decompress.js'));

const TESTFILE = new URL('../testdata/island.versatiles', import.meta.url).pathname;
const file = new Uint8Array(readFileSync(TESTFILE));

const readFile: Reader = async (position, length) => file.slice(position, position + length);

/** Reads the test file, with a changed header and other metadata. */
function modified(header: (view: DataView) => void, metadata?: unknown): Container {
	const text = new TextEncoder().encode(JSON.stringify(metadata) ?? '');
	return new Container(async (position, length) => {
		if (position === file.length) return text;
		const data = await readFile(position, length);
		if (position === 0) {
			const view = new DataView(data.buffer);
			view.setUint8(15, 0); // uncompressed
			view.setBigUint64(34, BigInt(file.length));
			view.setBigUint64(42, BigInt(text.length));
			header(view);
		}
		return data;
	});
}

describe('Container for the browser', () => {
	it('returns the same as the one for Node', async () => {
		const container = new Container(readFile);
		const node = new NodeContainer(TESTFILE);
		expect(await container.getHeader()).toEqual(await node.getHeader());
		expect(await container.getMetadata()).toBe(await node.getMetadata());

		const tile = await container.getTile(14, 3740, 4505);
		expect(tile).toBeInstanceOf(Uint8Array);
		expect(Buffer.from(tile ?? [])).toEqual(await node.getTile(14, 3740, 4505));
		expect(await container.getTile(14, 3750, 4505)).toBeNull();
		await node.close();
	});

	it('rejects a source that is neither a URL nor a reader', () => {
		expect(() => new Container(1 as unknown as string)).toThrow('source must be a string');
	});

	it('stops waiting for a tile when its signal aborts, but still loads the indexes', async () => {
		const read = vi.fn(readFile);
		const container = new Container(read);
		const controller = new AbortController();
		const cancelled = container.getTile(14, 3740, 4505, controller.signal);
		const other = container.getTile(14, 3741, 4505);
		controller.abort(new Error('not needed'));

		await expect(cancelled).rejects.toThrow('not needed');
		expect(await other).not.toBeNull();
		// the header, the block index, the tile index and one tile
		expect(read).toHaveBeenCalledTimes(4);
	});

	it('passes the signal to the reader for tiles only', async () => {
		const read = vi.fn(readFile);
		const { signal } = new AbortController();
		await new Container(read).getTile(14, 3740, 4505, signal);
		expect(read.mock.calls.map((args) => args[2])).toEqual([
			undefined,
			undefined,
			undefined,
			signal,
		]);
	});
});

describe('getTileJSON', () => {
	it('describes a vector container', async () => {
		const tileJSON = await getTileJSON(new Container(readFile), 'tiles/{z}/{x}/{y}');
		expect(tileJSON).toMatchObject({
			tilejson: '3.0.0',
			tiles: ['tiles/{z}/{x}/{y}'],
			minzoom: 8,
			maxzoom: 14,
			bounds: [-97.8662109, 62.6034531, -97.7124023, 62.6842281],
		});
		expect(tileJSON.vector_layers?.map((layer) => layer.id)).toContain('streets');
	});

	it('takes the zoom levels, the bounds and the tiles from the container', async () => {
		const container = modified(() => {}, {
			attribution: 'me',
			minzoom: 0,
			maxzoom: 20,
			bounds: [0, 0, 1, 1],
			scheme: 'tms',
			tiles: ['https://example.org/{z}/{x}/{y}'],
		});
		const tileJSON = await getTileJSON(container, 'x');
		expect(tileJSON).toMatchObject({ attribution: 'me', minzoom: 8, maxzoom: 14, tiles: ['x'] });
		expect(tileJSON.bounds?.[0]).toBe(-97.8662109);
		expect(tileJSON).not.toHaveProperty('scheme');
	});

	it('names the order of the rows if it is not the usual one', async () => {
		const container = new Container(readFile, { tms: true });
		expect((await getTileJSON(container, 'x')).scheme).toBe('tms');
	});

	it('names the tile size and the elevation encoding as MapLibre does', async () => {
		const container = modified(() => {}, { tile_size: 512, tile_schema: 'dem/terrarium' });
		expect(await getTileJSON(container, 'x')).toMatchObject({
			tileSize: 512,
			encoding: 'terrarium',
		});
	});

	it('names the encoding of MapLibre Tiles', async () => {
		const container = modified((view) => view.setUint8(14, 0x24));
		expect((await getTileJSON(container, 'x')).encoding).toBe('mlt');
	});

	it('leaves out empty bounds', async () => {
		const container = modified((view) => {
			for (let i = 18; i < 34; i += 4) view.setInt32(i, 0);
		});
		expect(await getTileJSON(container, 'x')).not.toHaveProperty('bounds');
	});

	it.each([[undefined], ['text'], [null], [[1]]])('ignores metadata %j', async (metadata) => {
		const tileJSON = await getTileJSON(
			modified(() => {}, metadata),
			'x',
		);
		expect(Object.keys(tileJSON).sort()).toEqual([
			'bounds',
			'maxzoom',
			'minzoom',
			'tilejson',
			'tiles',
		]);
	});
});

describe('protocol handler', () => {
	const URL = 'versatiles://https://example.org/1/2/3/map.versatiles?key=a';

	it('answers with TileJSON and tiles, and opens a container only once', async () => {
		const open = vi.fn(() => new Container(readFile));
		const handle = createProtocolHandler(open);

		const { data } = await handle({ url: URL, type: 'json' }, new AbortController());
		expect(data).toMatchObject({ tiles: [`${URL}/{z}/{x}/{y}`] });

		const tile = await handle({ url: `${URL}/14/3740/4505` }, new AbortController());
		expect(tile.data).toBeInstanceOf(ArrayBuffer);
		const expected = await new Container(readFile).getTileUncompressed(14, 3740, 4505);
		expect(new Uint8Array(tile.data as ArrayBuffer)).toEqual(new Uint8Array(expected ?? []));

		expect(open.mock.calls).toEqual([['https://example.org/1/2/3/map.versatiles?key=a']]);
	});

	it('answers with an empty tile where there is none', async () => {
		const handle = createProtocolHandler(() => new Container(readFile));
		const { data } = await handle({ url: `${URL}/14/0/0` }, new AbortController());
		expect((data as ArrayBuffer).byteLength).toBe(0);
	});

	it('rejects a URL without tile coordinates', async () => {
		await expect(createProtocol()({ url: URL }, new AbortController())).rejects.toThrow(
			'Invalid tile URL',
		);
	});

	it('has one limit for the tile indexes of all containers', async () => {
		vi.stubGlobal('fetch', async (_url: string, { headers }: { headers: { range: string } }) => {
			const [start, end] = headers.range.replace('bytes=', '').split('-').map(Number);
			return new Response(file.slice(start, (end ?? 0) + 1), {
				status: 206,
				headers: { 'content-range': `bytes ${start}-${end}/${file.length}` },
			});
		});
		try {
			const indexCache = new IndexCache();
			const handle = createProtocol({ indexCache });
			const load = (name: string): Promise<unknown> =>
				handle({ url: `versatiles://https://a.org/${name}/14/3740/4505` }, new AbortController());

			await load('a.versatiles');
			const { size } = indexCache;
			expect(size).toBeGreaterThan(0);
			await load('b.versatiles');
			expect(indexCache.size).toBe(2 * size);
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it('passes on the abort signal', async () => {
		const handle = createProtocolHandler(() => new Container(readFile));
		const controller = new AbortController();
		controller.abort(new Error('not needed'));
		await expect(handle({ url: `${URL}/14/3740/4505` }, controller)).rejects.toThrow('not needed');
	});
});
