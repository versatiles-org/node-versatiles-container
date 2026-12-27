import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { brotliCompressSync } from 'node:zlib';
import { Container, IndexCache } from './index.js';
import type { Block, TileIndex } from './index.js';
import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const TESTFILE = new URL('../testdata/island.versatiles', import.meta.url).pathname;
// a small zstd-compressed container; see testdata/README.md for how it was generated
const TESTFILE_ZSTD = new URL('../testdata/dummy-zstd.versatiles', import.meta.url).pathname;

// exposes the protected internal methods for testing
class TestContainer extends Container {
	public getBlockIndex(): Promise<Map<string, Block>> {
		return super.getBlockIndex();
	}

	public getTileIndex(block: Block): Promise<TileIndex> {
		return super.getTileIndex(block);
	}
}

describe('VersaTiles', () => {
	const versatiles = new Container(TESTFILE);

	describe('getHeader', () => {
		it('should return the header', async () => {
			expect(await versatiles.getHeader()).toEqual({
				magic: 'versatiles_v02',
				version: 'v02',
				tileFormat: 'mvt',
				tileMime: 'application/vnd.mapbox-vector-tile',
				tileCompression: 'br',
				zoomMin: 8,
				zoomMax: 14,
				bbox: [-97.8662109, 62.6034531, -97.7124023, 62.6842281],
				metaOffset: 66,
				metaLength: 628,
				blockIndexOffset: 374009,
				blockIndexLength: 158,
			});
		});

		it('should throw on invalid magic bytes', async () => {
			// a reader that yields 66 zero-bytes -> magic check fails
			const container = new Container(async (_, length) => Buffer.alloc(length));
			await expect(container.getHeader()).rejects.toThrow('Invalid Container');
		});

		/**
		 * Builds a container whose header uses the given `tile_format` and `precompression` bytes.
		 * Everything else stays zero, which is enough to get past the magic byte check.
		 */
		function containerWithHeaderBytes(
			version: 'v01' | 'v02',
			tileFormat: number,
			precompression: number,
		): Container {
			const header = Buffer.alloc(66);
			header.write(`versatiles_${version}`, 0, 'utf8');
			header.writeUInt8(tileFormat, 14);
			header.writeUInt8(precompression, 15);
			return new Container(async (position, length) =>
				header.subarray(position, position + length),
			);
		}

		it('should throw on a reserved tile_format value', async () => {
			// v02 reserves byte 1; it must not fall back to 'bin'
			await expect(containerWithHeaderBytes('v02', 1, 0).getHeader()).rejects.toThrow(
				'Unsupported tile_format value 1 in v02 container header',
			);
		});

		it('should throw on a tile_format value beyond the known list', async () => {
			// the format table ends at byte 36
			await expect(containerWithHeaderBytes('v02', 200, 0).getHeader()).rejects.toThrow(
				'Unsupported tile_format value 200 in v02 container header',
			);
		});

		it('should read tile_format 0x24 as MLT', async () => {
			const header = await containerWithHeaderBytes('v02', 0x24, 0).getHeader();
			expect(header.tileFormat).toBe('mlt');
			expect(header.tileMime).toBe('application/vnd.maplibre-tile');
		});

		it('should reject v01 containers with an actionable error', async () => {
			// v01 is obsolete: it must be named explicitly rather than reported as
			// a generic invalid container, so users know the file needs converting
			await expect(containerWithHeaderBytes('v01', 3, 0).getHeader()).rejects.toThrow(
				'versatiles_v01 containers are no longer supported',
			);
		});

		it('should throw on an unsupported precompression value', async () => {
			// 0-3 are raw/gzip/br/zstd; anything above must not fall back to 'raw'
			await expect(containerWithHeaderBytes('v02', 16, 4).getHeader()).rejects.toThrow(
				'Unsupported precompression value 4 in v02 container header',
			);
		});

		it('should read precompression 3 as zstd', async () => {
			expect((await containerWithHeaderBytes('v02', 16, 3).getHeader()).tileCompression).toBe(
				'zstd',
			);
		});
	});

	describe('getMetadata', () => {
		it('should return metadata', async () => {
			const metadata = {
				vector_layers: [
					{
						id: 'place_labels',
						minzoom: 3,
						maxzoom: 14,
						fields: {
							kind: 'String',
							name: 'String',
							name_de: 'String',
							name_en: 'String',
							population: 'Number',
						},
					},
					{
						id: 'boundaries',
						minzoom: 0,
						maxzoom: 14,
						fields: {
							admin_level: 'Number',
							coastline: 'Boolean',
							disputed: 'Boolean',
							maritime: 'Boolean',
						},
					},
					{
						id: 'boundary_labels',
						minzoom: 2,
						maxzoom: 14,
						fields: {
							admin_level: 'Number',
							land_area: 'Number',
							name: 'String',
							name_de: 'String',
							name_en: 'String',
							name_full: 'String',
							name_latin: 'String',
							way_area: 'Number',
						},
					},
					{
						id: 'addresses',
						minzoom: 14,
						maxzoom: 14,
						fields: { housename: 'String', housenumber: 'String' },
					},
					{
						id: 'water_lines',
						minzoom: 4,
						maxzoom: 14,
						fields: { bridge: 'Boolean', kind: 'String', tunnel: 'Boolean' },
					},
					{
						id: 'water_lines_labels',
						minzoom: 4,
						maxzoom: 14,
						fields: {
							bridge: 'Boolean',
							kind: 'String',
							name: 'String',
							name_de: 'String',
							name_en: 'String',
							tunnel: 'Boolean',
						},
					},
					{
						id: 'dam_lines',
						minzoom: 12,
						maxzoom: 14,
						fields: { kind: 'String' },
					},
					{
						id: 'dam_polygons',
						minzoom: 12,
						maxzoom: 14,
						fields: { kind: 'String' },
					},
					{
						id: 'pier_lines',
						minzoom: 12,
						maxzoom: 14,
						fields: { kind: 'String' },
					},
					{
						id: 'pier_polygons',
						minzoom: 12,
						maxzoom: 14,
						fields: { kind: 'String' },
					},
					{
						id: 'bridges',
						minzoom: 12,
						maxzoom: 14,
						fields: { kind: 'String' },
					},
					{
						id: 'street_polygons',
						minzoom: 11,
						maxzoom: 14,
						fields: {
							bridge: 'Boolean',
							kind: 'String',
							name: 'String',
							name_de: 'String',
							name_en: 'String',
							rail: 'Boolean',
							service: 'String',
							surface: 'String',
							tunnel: 'Boolean',
						},
					},
					{
						id: 'streets_polygons_labels',
						minzoom: 14,
						maxzoom: 14,
						fields: {
							kind: 'String',
							name: 'String',
							name_de: 'String',
							name_en: 'String',
						},
					},
					{
						id: 'ferries',
						minzoom: 8,
						maxzoom: 14,
						fields: {
							kind: 'String',
							name: 'String',
							name_de: 'String',
							name_en: 'String',
						},
					},
					{
						id: 'streets',
						minzoom: 14,
						maxzoom: 14,
						fields: {
							bicycle: 'String',
							bridge: 'Boolean',
							horse: 'String',
							kind: 'String',
							link: 'Boolean',
							oneway: 'Boolean',
							oneway_reverse: 'Boolean',
							rail: 'Boolean',
							service: 'String',
							surface: 'String',
							tracktype: 'String',
							tunnel: 'Boolean',
						},
					},
					{
						id: 'street_labels',
						minzoom: 10,
						maxzoom: 14,
						fields: {
							kind: 'String',
							name: 'String',
							name_de: 'String',
							name_en: 'String',
							ref: 'String',
							ref_cols: 'Number',
							ref_rows: 'Number',
							tunnel: 'Boolean',
						},
					},
					{
						id: 'street_labels_points',
						minzoom: 12,
						maxzoom: 14,
						fields: {
							kind: 'String',
							name: 'String',
							name_de: 'String',
							name_en: 'String',
							ref: 'String',
						},
					},
					{
						id: 'aerialways',
						minzoom: 12,
						maxzoom: 14,
						fields: { kind: 'String' },
					},
					{
						id: 'public_transport',
						minzoom: 11,
						maxzoom: 14,
						fields: {
							iata: 'String',
							kind: 'String',
							name: 'String',
							name_de: 'String',
							name_en: 'String',
							station: 'String',
						},
					},
					{
						id: 'buildings',
						minzoom: 14,
						maxzoom: 14,
						fields: {
							amenity: 'String',
							cuisine: 'String',
							denomination: 'String',
							dummy: 'Number',
							historic: 'String',
							housename: 'String',
							housenumber: 'String',
							information: 'String',
							man_made: 'String',
							name: 'String',
							name_de: 'String',
							name_en: 'String',
							religion: 'String',
							shop: 'String',
							tourism: 'String',
						},
					},
					{
						id: 'water_polygons',
						minzoom: 4,
						maxzoom: 14,
						fields: { kind: 'String', way_area: 'Number' },
					},
					{
						id: 'ocean',
						minzoom: 8,
						maxzoom: 14,
						fields: { x: 'Number', y: 'Number' },
					},
					{
						id: 'water_polygons_labels',
						minzoom: 14,
						maxzoom: 14,
						fields: {
							kind: 'String',
							name: 'String',
							name_de: 'String',
							name_en: 'String',
							way_area: 'Number',
						},
					},
					{
						id: 'land',
						minzoom: 7,
						maxzoom: 14,
						fields: {
							amenity: 'String',
							housenumber: 'String',
							kind: 'String',
							leisure: 'String',
							name: 'String',
							name_de: 'String',
							name_en: 'String',
							'recycling:clothes': 'Boolean',
							'recycling:glass_bottles': 'Boolean',
							'recycling:paper': 'Boolean',
							'recycling:scrap_metal': 'Boolean',
						},
					},
					{
						id: 'sites',
						minzoom: 14,
						maxzoom: 14,
						fields: {
							amenity: 'String',
							kind: 'String',
							name: 'String',
							name_de: 'String',
							name_en: 'String',
						},
					},
					{
						id: 'pois',
						minzoom: 14,
						maxzoom: 14,
						fields: {
							amenity: 'String',
							atm: 'Boolean',
							cuisine: 'String',
							denomination: 'String',
							emergency: 'String',
							highway: 'String',
							historic: 'String',
							information: 'String',
							leisure: 'String',
							man_made: 'String',
							name: 'String',
							name_de: 'String',
							name_en: 'String',
							'recycling:clothes': 'Boolean',
							'recycling:glass_bottles': 'Boolean',
							'recycling:paper': 'Boolean',
							'recycling:scrap_metal': 'Boolean',
							religion: 'String',
							shop: 'String',
							sport: 'String',
							tourism: 'String',
							'tower:type': 'String',
							vending: 'String',
						},
					},
				],
			};
			expect(JSON.parse((await versatiles.getMetadata()) ?? '')).toEqual(metadata);
		});
	});

	describe('getTile', () => {
		it('should the correct tile as Buffer 1/3', async () => {
			expect(hash(await versatiles.getTile(8, 55, 67))).toEqual(
				'5vXat1C20MiX66nF8vOO+CE2/vwHdWzwT7Kvrt38xVM=',
			);
		});

		it('should the correct tile as Buffer 2/3', async () => {
			expect(hash(await versatiles.getTile(11, 470, 565))).toEqual(
				'uhYw9KUvTkhcY+KRXqChqo8OVpfuWHcuxTWls9kTcL4=',
			);
		});

		it('should the correct tile as Buffer 3/3', async () => {
			expect(hash(await versatiles.getTile(14, 3740, 4505))).toEqual(
				'FUUo5+mGVaT4br9tWFqYCScatIXEvrnLcMIC5KBRfIk=',
			);
		});

		it('should return null if the tile cannot be found', async () => {
			expect(await versatiles.getTile(14, 3750, 4505)).toBeNull();
		});

		it('should reject non-integer coordinates', async () => {
			await expect(versatiles.getTile(8, 55.5, 67)).rejects.toThrow(RangeError);
			await expect(versatiles.getTile(8, 55, 67)).resolves.not.toBeNull();
		});

		it('should reject negative coordinates', async () => {
			await expect(versatiles.getTile(8, -1, 67)).rejects.toThrow(RangeError);
			await expect(versatiles.getTile(-1, 55, 67)).rejects.toThrow(RangeError);
			await expect(versatiles.getTile(8, 55, -1)).rejects.toThrow(RangeError);
		});

		it('should reject zoom levels above 30', async () => {
			await expect(versatiles.getTile(31, 0, 0)).rejects.toThrow(RangeError);
			await expect(versatiles.getTile(30, 0, 0)).resolves.toBeNull();
		});

		it('should reject coordinates outside the 2^z grid', async () => {
			// at zoom 8 the grid is 256×256, so index 256 is out of range
			await expect(versatiles.getTile(8, 256, 0)).rejects.toThrow(RangeError);
			await expect(versatiles.getTile(8, 0, 256)).rejects.toThrow(RangeError);
			// the last valid index (255) must not throw
			await expect(versatiles.getTile(8, 255, 255)).resolves.toBeNull();
		});

		it('should flip the y coordinate when the tms option is set', async () => {
			// tms flips y: for z=14 the internal y = 2^14 - y - 1, so the tms
			// request for y=11878 must resolve to the same tile as plain y=4505.
			const plain = await versatiles.getTile(14, 3740, 4505);
			const tmsContainer = new Container(TESTFILE, { tms: true });
			const flipped = await tmsContainer.getTile(14, 3740, 2 ** 14 - 4505 - 1);
			expect(flipped).not.toBeNull();
			expect(hash(flipped)).toEqual(hash(plain));
			await tmsContainer.close();
		});
	});

	describe('getTileUncompressed', () => {
		it('should the correct tile as Buffer 1/3', async () => {
			expect(hash(await versatiles.getTileUncompressed(8, 55, 67))).toEqual(
				'ISZuz4Nvv0yCNnZQpLxATu6lYTB5conusgV42FIYBm4=',
			);
		});

		it('should the correct tile as Buffer 2/3', async () => {
			expect(hash(await versatiles.getTileUncompressed(11, 470, 565))).toEqual(
				'RruPwVIUvaQ1nEMzUmXNubjh8yL3ygOiG+aRwIIkrUs=',
			);
		});

		it('should the correct tile as Buffer 3/3', async () => {
			expect(hash(await versatiles.getTileUncompressed(14, 3740, 4505))).toEqual(
				'yubXQj2G+xYXgIDaUXzPHqnhghRnjAUgFMe8mSQEE2A=',
			);
		});

		it('should return null if the tile cannot be found', async () => {
			expect(await versatiles.getTileUncompressed(8, 50, 67)).toBeNull();
		});
	});

	describe('getBlockIndex', () => {
		/**
		 * Builds a container that holds only a header and a brotli-compressed block index
		 * made of the given entries. Tile indexes are never read, so their offsets stay zero.
		 */
		function containerWithBlocks(
			blocks: {
				level: number;
				column: number;
				row: number;
				range: [number, number, number, number];
			}[],
		): TestContainer {
			const index = Buffer.alloc(33 * blocks.length);
			blocks.forEach(({ level, column, row, range }, i) => {
				index.writeUInt8(level, 33 * i);
				index.writeUInt32BE(column, 33 * i + 1);
				index.writeUInt32BE(row, 33 * i + 5);
				range.forEach((v, j) => index.writeUInt8(v, 33 * i + 9 + j));
			});
			const compressed = brotliCompressSync(index);
			const header = Buffer.alloc(66);
			header.write('versatiles_v02', 0, 'utf8');
			header.writeBigUInt64BE(66n, 50);
			header.writeBigUInt64BE(BigInt(compressed.length), 58);
			const file = Buffer.concat([header, compressed]);
			return new TestContainer(async (position, length) =>
				file.subarray(position, position + length),
			);
		}

		it('accepts a container without tiles', async () => {
			const header = Buffer.alloc(66);
			header.write('versatiles_v02', 0, 'utf8');
			const container = new Container(async (position, length) =>
				header.subarray(position, position + length),
			);
			expect(await container.getTile(0, 0, 0)).toBeNull();
			expect(await container.getMetadata()).toBeUndefined();
		});

		it('accepts distinct blocks', async () => {
			const container = containerWithBlocks([
				{ level: 0, column: 0, row: 0, range: [0, 0, 0, 0] },
				{ level: 1, column: 0, row: 0, range: [0, 0, 1, 1] },
			]);
			expect((await container.getBlockIndex()).size).toBe(2);
		});

		it('rejects duplicate block entries', async () => {
			const container = containerWithBlocks([
				{ level: 1, column: 0, row: 0, range: [0, 0, 1, 1] },
				{ level: 1, column: 0, row: 0, range: [0, 0, 0, 0] },
			]);
			await expect(container.getBlockIndex()).rejects.toThrow(
				'invalid block index: duplicate entry for block 1,0,0',
			);
		});

		it('rejects col_min > col_max', async () => {
			const container = containerWithBlocks([{ level: 2, column: 0, row: 0, range: [3, 0, 2, 3] }]);
			await expect(container.getBlockIndex()).rejects.toThrow('col_min > col_max');
		});

		it('rejects row_min > row_max', async () => {
			const container = containerWithBlocks([{ level: 2, column: 0, row: 0, range: [0, 3, 3, 2] }]);
			await expect(container.getBlockIndex()).rejects.toThrow('row_min > row_max');
		});
	});

	describe('getTileIndex', () => {
		it('throws a descriptive error on a truncated tile index', async () => {
			// a brotli payload that decompresses to fewer bytes than tileCount * 12
			const payload = brotliCompressSync(Buffer.alloc(4));
			const container = new TestContainer(async () => payload);
			const block = {
				level: 0,
				column: 0,
				row: 0,
				colMin: 0,
				rowMin: 0,
				colMax: 0,
				rowMax: 0,
				blockOffset: 0,
				tileIndexOffset: 1,
				tileIndexLength: payload.length,
				tileCount: 5, // needs 5 * 12 = 60 bytes, but only 4 are available
			} satisfies Block;

			await expect(container.getTileIndex(block)).rejects.toThrow('invalid tile index');
		});

		it('throws when a tile offset exceeds the safe integer range', async () => {
			// one 12-byte entry whose 8-byte offset is 2^53 (just past MAX_SAFE_INTEGER)
			const raw = Buffer.alloc(12);
			raw.writeBigUInt64BE(2n ** 53n, 0);
			raw.writeUInt32BE(10, 8);
			const payload = brotliCompressSync(raw);
			const container = new TestContainer(async () => payload);
			const block = {
				level: 0,
				column: 0,
				row: 0,
				colMin: 0,
				rowMin: 0,
				colMax: 0,
				rowMax: 0,
				blockOffset: 0,
				tileIndexOffset: 1,
				tileIndexLength: payload.length,
				tileCount: 1,
			} satisfies Block;

			await expect(container.getTileIndex(block)).rejects.toThrow('safe integer range');
		});
	});

	describe('maxIndexMemory', () => {
		// a full row of 256 tiles, with 16 bytes per tile
		const INDEX_SIZE = 4096;

		/**
		 * A container with 4 blocks at zoom level 10, each with one row of 256 tiles. Every
		 * tile holds the number of its block. `loads` lists the blocks whose index was read.
		 */
		function containerWithIndexes(
			maxIndexMemory?: number,
			indexCache?: IndexCache,
		): {
			container: TestContainer;
			loads: number[];
			getTile: (block: number) => Promise<number | undefined>;
			blocksInMemory: () => Promise<number[]>;
			failNext: () => void;
		} {
			const parts: Buffer[] = [Buffer.alloc(66)];
			let size = 66;
			const append = (data: Buffer): number => {
				parts.push(data);
				size += data.length;
				return size - data.length;
			};

			const blockIndex = Buffer.alloc(33 * 4);
			const indexOffsets: number[] = [];
			for (let i = 0; i < 4; i++) {
				const tileOffset = append(Buffer.from([i]));
				const tileIndex = Buffer.alloc(12 * 256);
				for (let j = 0; j < 256; j++) tileIndex.writeUInt32BE(1, 12 * j + 8);
				const compressed = brotliCompressSync(tileIndex);
				indexOffsets.push(append(compressed));

				blockIndex.writeUInt8(10, 33 * i);
				blockIndex.writeUInt32BE(i, 33 * i + 1);
				blockIndex.writeUInt8(255, 33 * i + 11); // col_max
				blockIndex.writeBigUInt64BE(BigInt(tileOffset), 33 * i + 13);
				blockIndex.writeBigUInt64BE(1n, 33 * i + 21);
				blockIndex.writeUInt32BE(compressed.length, 33 * i + 29);
			}
			const compressed = brotliCompressSync(blockIndex);
			const blockIndexOffset = append(compressed);

			const file = Buffer.concat(parts);
			file.write('versatiles_v02', 0, 'utf8');
			file.writeBigUInt64BE(BigInt(blockIndexOffset), 50);
			file.writeBigUInt64BE(BigInt(compressed.length), 58);

			const loads: number[] = [];
			let fail = false;
			const container = new TestContainer(
				async (position, length) => {
					const block = indexOffsets.indexOf(position);
					if (block >= 0) {
						loads.push(block);
						if (fail) {
							fail = false;
							throw new Error('connection lost');
						}
					}
					return file.subarray(position, position + length);
				},
				{ maxIndexMemory, indexCache },
			);

			return {
				container,
				loads,
				getTile: async (block) => (await container.getTile(10, 256 * block + 7, 0))?.[0],
				blocksInMemory: async () =>
					[...(await container.getBlockIndex()).values()]
						.filter((block) => block.tileIndex)
						.map((block) => block.column),
				failNext: () => (fail = true),
			};
		}

		it('drops the least recently used index and reads it again when needed', async () => {
			const { getTile, loads, blocksInMemory } = containerWithIndexes(2 * INDEX_SIZE);
			expect(await getTile(0)).toBe(0);
			expect(await getTile(1)).toBe(1);
			expect(await getTile(0)).toBe(0); // now block 1 is the least recently used one
			expect(await getTile(2)).toBe(2);
			expect(await blocksInMemory()).toEqual([0, 2]);

			expect(await getTile(0)).toBe(0);
			expect(loads).toEqual([0, 1, 2]);
			expect(await getTile(1)).toBe(1);
			expect(loads).toEqual([0, 1, 2, 1]);
			expect(await blocksInMemory()).toEqual([0, 1]);
		});

		it('stays within the limit over many rounds', async () => {
			const { getTile, blocksInMemory } = containerWithIndexes(3 * INDEX_SIZE - 1);
			for (let i = 0; i < 40; i++) {
				expect(await getTile(i % 4)).toBe(i % 4);
				expect((await blocksInMemory()).length).toBe(Math.min(i + 1, 2));
			}
		});

		it('returns the right tiles when more blocks are requested at once than fit', async () => {
			const { getTile, loads, blocksInMemory } = containerWithIndexes(INDEX_SIZE);
			const blocks = [0, 1, 2, 3, 0, 1, 2, 3];
			expect(await Promise.all(blocks.map(getTile))).toEqual(blocks);
			expect(loads).toEqual([0, 1, 2, 3]);
			expect(await blocksInMemory()).toHaveLength(1);
		});

		it('keeps no index with a limit of 0, but still shares running reads', async () => {
			const { getTile, loads, blocksInMemory } = containerWithIndexes(0);
			expect(await Promise.all([getTile(3), getTile(3)])).toEqual([3, 3]);
			expect(loads).toEqual([3]);
			expect(await blocksInMemory()).toEqual([]);
			expect(await getTile(3)).toBe(3);
			expect(loads).toEqual([3, 3]);
		});

		it.each([[undefined], [Infinity]])('keeps all indexes with a limit of %s', async (limit) => {
			const { getTile, loads } = containerWithIndexes(limit);
			for (const block of [0, 1, 2, 3, 0, 1, 2, 3]) await getTile(block);
			expect(loads).toEqual([0, 1, 2, 3]);
		});

		it('does not count an index that could not be read', async () => {
			const { getTile, blocksInMemory, failNext } = containerWithIndexes(2 * INDEX_SIZE);
			failNext();
			await expect(getTile(0)).rejects.toThrow('connection lost');
			await getTile(1);
			await getTile(2);
			expect(await blocksInMemory()).toEqual([1, 2]);
		});

		it('drops indexes beyond 64 MB by default', async () => {
			// 65 full blocks of 1 MB each; the reader returns the same index for all of them
			const payload = brotliCompressSync(Buffer.alloc(12 * 65536));
			const container = new TestContainer(async () => payload);
			const blocks = Array.from({ length: 65 }, (_, column): Block => ({
				level: 14,
				column,
				row: 0,
				colMin: 0,
				rowMin: 0,
				colMax: 255,
				rowMax: 255,
				blockOffset: 0,
				tileIndexOffset: 1,
				tileIndexLength: payload.length,
				tileCount: 65536,
			}));
			for (const block of blocks) await container.getTileIndex(block);
			expect(blocks.filter((block) => !block.tileIndex)).toEqual([blocks[0]]);
		});

		it('shares one limit between containers', async () => {
			const cache = new IndexCache(3 * INDEX_SIZE);
			const a = containerWithIndexes(undefined, cache);
			const b = containerWithIndexes(undefined, cache);

			// a single container can use all of it
			for (const block of [0, 1, 2]) await a.getTile(block);
			expect(await a.blocksInMemory()).toEqual([0, 1, 2]);
			expect(cache.size).toBe(cache.maxSize);

			// the least recently used one is dropped, whichever container it belongs to
			await a.getTile(0);
			expect(await b.getTile(1)).toBe(1);
			expect(await a.blocksInMemory()).toEqual([0, 2]);
			expect(await b.blocksInMemory()).toEqual([1]);
			expect(cache.size).toBe(cache.maxSize);
		});

		it('stays within a shared limit with 100 containers', async () => {
			const cache = new IndexCache(10 * INDEX_SIZE);
			const containers = Array.from({ length: 100 }, () => containerWithIndexes(undefined, cache));
			const blocks = [0, 1, 2, 3];
			await Promise.all(
				containers.map(async ({ getTile }) => {
					expect(await Promise.all(blocks.map(getTile))).toEqual(blocks);
				}),
			);
			expect(cache.size).toBe(10 * INDEX_SIZE);
			const kept = await Promise.all(containers.map((c) => c.blocksInMemory()));
			expect(kept.flat()).toHaveLength(10);
		});

		it('drops the indexes of a closed container from a shared cache', async () => {
			const cache = new IndexCache();
			const a = containerWithIndexes(undefined, cache);
			const b = containerWithIndexes(undefined, cache);
			await Promise.all([a.getTile(0), a.getTile(1), b.getTile(0)]);
			expect(cache.size).toBe(3 * INDEX_SIZE);

			const running = a.getTile(2);
			await a.container.close();
			expect(await running).toBe(2);
			expect(cache.size).toBe(INDEX_SIZE);
			expect(await b.blocksInMemory()).toEqual([0]);
		});

		it('rejects a limit for a container with a shared cache', () => {
			expect(() => containerWithIndexes(1000, new IndexCache())).toThrow(
				'use either indexCache or maxIndexMemory',
			);
		});

		it.each([[-1], [NaN]])('rejects a limit of %s', (maxIndexMemory) => {
			expect(() => new Container(async () => Buffer.alloc(0), { maxIndexMemory })).toThrow(
				RangeError,
			);
		});
	});

	describe('concurrent calls', () => {
		/** The test file behind a reader that counts how often each range is read. */
		function countingContainer(): {
			container: Container;
			reads: Map<string, number>;
			failNext: () => void;
		} {
			const file = readFileSync(TESTFILE);
			const reads = new Map<string, number>();
			let fail = false;
			const container = new Container(async (position, length) => {
				const key = `${position}+${length}`;
				reads.set(key, (reads.get(key) ?? 0) + 1);
				if (fail) {
					fail = false;
					throw new Error('connection lost');
				}
				return file.subarray(position, position + length);
			});
			return { container, reads, failNext: () => (fail = true) };
		}

		const coordinates = [4505, 4506, 4507].flatMap((y) =>
			[3740, 3741, 3742, 3743].map((x): [number, number, number] => [14, x, y]),
		);

		it('should read the header and each index only once', async () => {
			const { container, reads } = countingContainer();
			const tiles = await Promise.all(coordinates.map((c) => container.getTile(...c)));

			expect(tiles.filter((tile) => tile !== null)).toHaveLength(12);
			// the header, the block index, one tile index and the 12 tiles
			expect([...reads.values()]).toEqual(Array(15).fill(1));
		});

		it('should read the metadata only once', async () => {
			const { container, reads } = countingContainer();
			const [a, b] = await Promise.all([container.getMetadata(), container.getMetadata()]);
			expect(a).toBe(b);
			expect(await container.getMetadata()).toBe(a);
			expect([...reads.values()]).toEqual([1, 1]);
		});

		it.each([
			['header', 0],
			['block index', 1],
			['tile index', 2],
		])('should read the %s again after a failure', async (_name, readsBefore) => {
			const { container, reads, failNext } = countingContainer();
			// load what comes before the read that shall fail
			if (readsBefore >= 1) await container.getHeader();
			if (readsBefore >= 2) await container.getTile(8, 0, 0);
			expect(reads.size).toBe(readsBefore);

			failNext();
			const failed = await Promise.allSettled(coordinates.map((c) => container.getTile(...c)));
			expect(failed.map((result) => result.status)).toEqual(Array(12).fill('rejected'));

			await expect(container.getTile(14, 3740, 4505)).resolves.not.toBeNull();
			expect([...reads.values()][readsBefore]).toBe(2);
		});
	});

	describe('close', () => {
		it('closes the underlying file reader', async () => {
			const container = new Container(TESTFILE);
			expect((await container.getHeader()).version).toEqual('v02');
			await expect(container.close()).resolves.toBeUndefined();
		});

		it('is a no-op for readers without a close method', async () => {
			// a custom Reader function that holds no resources
			const container = new Container(async () => Buffer.alloc(0));
			await expect(container.close()).resolves.toBeUndefined();
		});
	});

	describe('options', () => {
		let server: http.Server;
		let port: number;

		beforeAll(async () => {
			// Server that starts a valid range response and then stalls forever,
			// so the reader's idle timeout is what ends the request.
			server = http.createServer((req, res) => {
				const range = (req.headers.range ?? '').replace('bytes=', '').split('-');
				const start = Number(range[0]);
				const end = Number(range[1]);
				res.writeHead(206, {
					'Content-Range': `bytes ${start}-${end}/1000`,
					'Content-Length': end - start + 1,
				});
				res.write('x'); // one byte, then never end
			});
			await new Promise((r) => server.listen(0, '127.0.0.1', () => r(undefined)));
			const address = server.address();
			if (address == null) throw Error();
			port = typeof address === 'string' ? parseInt(address.replace(/.*:/, ''), 10) : address.port;
		});

		afterAll(async () => {
			await new Promise((r) => server.close(r));
		});

		// The 2s test timeout is the actual assertion here: if the option did not reach
		// the reader, the request would stall for the 10s default and blow past it.
		it('should pass the timeout option to the HTTP reader', { timeout: 2000 }, async () => {
			const container = new Container(`http://127.0.0.1:${port}`, { timeout: 200 });
			await expect(container.getHeader()).rejects.toThrow('Request timed out');
		});

		it('should accept options without tms', async () => {
			// tms is optional, so a timeout-only object has to type-check and work
			const container = new Container(TESTFILE, { timeout: 5000 });
			expect((await container.getHeader()).version).toBe('v02');
			await container.close();
		});
	});

	describe('zstd containers', () => {
		const container = new Container(TESTFILE_ZSTD);

		it('should report zstd in the header', async () => {
			const header = await container.getHeader();
			expect(header.tileCompression).toBe('zstd');
			expect(header.tileFormat).toBe('mvt');
		});

		it('should return tiles still zstd-compressed', async () => {
			const tile = await container.getTile(1, 0, 0);
			// zstd frame magic number
			expect(tile?.subarray(0, 4).toString('hex')).toBe('28b52ffd');
		});

		it('should decompress tiles', async () => {
			expect((await container.getTileUncompressed(0, 0, 0))?.toString('utf8')).toBe('tile 0/0/0');
			expect((await container.getTileUncompressed(1, 1, 1))?.toString('utf8')).toBe('tile 1/1/1');
		});

		it('should read metadata', async () => {
			const metadata = JSON.parse((await container.getMetadata()) ?? '{}') as {
				tilejson: string;
			};
			expect(metadata.tilejson).toBe('3.0.0');
		});
	});
});

function hash(buffer: Buffer | null): string {
	if (!buffer) return 'null';
	const hasher = createHash('sha256');
	hasher.update(buffer);
	return hasher.digest('base64');
}
