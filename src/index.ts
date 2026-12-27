/**
 * @module
 *
 * This module provides functionality to interact with and retrieve tile data from `.versatiles` container files,
 * typically used for storing geospatial tile data in a compressed, optimized format. The module supports
 * multiple file and compression formats.
 *
 * Dependencies:
 * - `HttpReader` and `FileReader`: Adapters for reading data from HTTP/HTTPS URLs or local files, respectively.
 * - `decompress`: Utility for decompressing tile data in supported formats.
 * - Type definitions (`Block`, `Compression`, `Format`, `Header`, `OpenOptions`, `Reader`, and `TileIndex`)
 *   from the module's `interfaces.js` file to ensure type safety and consistency.
 *
 * Exported Constants:
 * - `FORMATS`: Supported tile formats, including image formats (e.g., PNG, JPG) and vector formats (e.g., MVT, MLT).
 * - `COMPRESSIONS`: Available compression types, including 'raw' (no compression), 'gzip', 'br' (Brotli) and 'zstd' (Zstandard).
 * - `MIMETYPES`: Maps supported tile formats to their respective MIME types for handling and delivery.
 *
 * Exported Types:
 * - The module re-exports `Compression`, `Format`, `Header`, `OpenOptions`, and `Reader` types for use in other modules.
 *
 * Primary Class:
 * - `Container`: A main wrapper class that provides methods to access tile data, metadata, and configuration settings
 *   for `.versatiles` containers. Methods include `getHeader`, `getMetadata`, `getTile`, and `getTileUncompressed`,
 *   which enable detailed control and retrieval of tile information, metadata, and decompressed content.
 *
 * @example
 * ```ts
 * import { Container } from '@versatiles/container';
 * const container = new Container('path/to/versatiles-file');
 * const tile = await container.getTile(12, 2200, 1343);
 * const metadata = await container.getMetadata();
 * ```
 */

import HttpReader from './lib/reader_http.js';
import FileReader from './lib/reader_file.js';
import { decompress } from './lib/decompress.js';
import type {
	Block,
	Compression,
	Format,
	Header,
	OpenOptions,
	Reader,
	TileIndex,
} from './lib/interfaces.js';
export type {
	Block,
	Compression,
	Format,
	Header,
	OpenOptions,
	Reader,
	TileIndex,
} from './lib/interfaces.js';

const FORMATS: (Format | null)[] = [
	'bin',
	null,
	null,
	null,
	null,
	null,
	null,
	null,
	null,
	null,
	null,
	null,
	null,
	null,
	null,
	null,
	'png',
	'jpg',
	'webp',
	'avif',
	'svg',
	null,
	null,
	null,
	null,
	null,
	null,
	null,
	null,
	null,
	null,
	null,
	'mvt',
	'geojson',
	'topojson',
	'json',
	'mlt',
];
const COMPRESSIONS: Compression[] = ['raw', 'gzip', 'br', 'zstd'];
const MIMETYPES: Record<Format, string> = {
	avif: 'image/avif',
	bin: 'application/octet-stream',
	geojson: 'application/geo+json; charset=utf-8',
	jpg: 'image/jpeg',
	json: 'application/json; charset=utf-8',
	// MapLibre has not registered a media type yet; this is the one used by MapLibre tools
	mlt: 'application/vnd.maplibre-tile',
	mvt: 'application/vnd.mapbox-vector-tile',
	png: 'image/png',
	svg: 'image/svg+xml; charset=utf-8',
	topojson: 'application/topo+json; charset=utf-8',
	webp: 'image/webp',
};

/**
 * The `VersaTiles` class is a wrapper around a `.versatiles` container file. It provides methods
 * to access tile data, metadata, and other properties within the container.
 */
export class Container {
	readonly #options: OpenOptions = {
		tms: false,
	};

	readonly #reader: Reader;

	// The promises are kept rather than their results, so that calls which arrive while
	// a read is still running share it. See `shareUntilFailed`.
	readonly #header = new Map<'header', Promise<Header>>();

	readonly #metadata = new Map<'metadata', Promise<string | undefined>>();

	readonly #blockIndex = new Map<'blockIndex', Promise<Map<string, Block>>>();

	readonly #tileIndexes = new Map<Block, Promise<TileIndex>>();

	/**
	 * Constructs a new instance of the VersaTiles class.
	 *
	 * @param source - The data source for the tiles. This can be a URL starting with `http://` or `https://`,
	 * a path to a local file, or a custom `Reader` function that reads data chunks based on offset and length.
	 * @param options - Optional settings that configure tile handling. See {@link OpenOptions}; `timeout`
	 * only applies when `source` is an HTTP(S) URL.
	 * @throws Will throw an error if the provided source is neither a string nor a Reader function.
	 * @throws Will throw an error if `source` is a path to a file that cannot be opened.
	 */
	public constructor(source: Reader | string, options?: OpenOptions) {
		if (options) Object.assign(this.#options, options);

		if (typeof source === 'string') {
			if (source.startsWith('https://') || source.startsWith('http://')) {
				this.#reader = HttpReader(source, this.#options.timeout);
			} else {
				this.#reader = FileReader(source);
			}
		} else if (typeof source === 'function') {
			this.#reader = source;
		} else {
			throw new Error('source must be a string or a Reader');
		}
	}

	/**
	 * Asynchronously retrieves the header information from the `.versatiles` container.
	 *
	 * @returns A promise that resolves with the header object.
	 * @throws Will throw an error if the container does not start with expected magic bytes indicating a valid format.
	 * @throws Will throw an error if the container is a `versatiles_v01` file. That format is obsolete and
	 *   no longer readable by this library; convert such containers to v02 first.
	 * @throws Will throw an error if `tile_format` or `precompression` holds a value this library does not support.
	 *   Such a container is rejected rather than read with a substituted default, as required by the
	 *   [container spec](https://github.com/versatiles-org/versatiles-spec/blob/main/v02/readme.md#2-general-guidelines).
	 */
	public async getHeader(): Promise<Header> {
		return shareUntilFailed(this.#header, 'header', () => this.#readHeader());
	}

	async #readHeader(): Promise<Header> {
		const data = await this.read(0, 66);

		// check magic bytes
		const magic: string = data.toString('utf8', 0, 14);
		if (magic === 'versatiles_v01') {
			throw new Error(
				'versatiles_v01 containers are no longer supported. Convert it to v02 with: versatiles convert <input> <output>',
			);
		}
		if (magic !== 'versatiles_v02') {
			throw new Error('Invalid Container');
		}

		const version: string = data.toString('utf8', 11, 14);
		const tileFormatValue: number = data.readUInt8(14);
		const tileFormat: Format | null = FORMATS[tileFormatValue] ?? null;
		if (tileFormat === null) {
			throw new Error(
				`Unsupported tile_format value ${tileFormatValue} in ${version} container header`,
			);
		}
		const tileMime: string = MIMETYPES[tileFormat];
		const compressionValue: number = data.readUInt8(15);
		const tileCompression: Compression | undefined = COMPRESSIONS[compressionValue];
		if (tileCompression === undefined) {
			throw new Error(
				`Unsupported precompression value ${compressionValue} in ${version} container header`,
			);
		}
		const zoomMin: number = data.readUInt8(16);
		const zoomMax: number = data.readUInt8(17);
		const metaOffset = Number(data.readBigUInt64BE(34));
		const metaLength = Number(data.readBigUInt64BE(42));
		const blockIndexOffset = Number(data.readBigUInt64BE(50));
		const blockIndexLength = Number(data.readBigUInt64BE(58));

		// bbox coordinates are stored as int32, scaled by 1e7
		const bbox: [number, number, number, number] = [
			data.readInt32BE(18) / 1e7,
			data.readInt32BE(22) / 1e7,
			data.readInt32BE(26) / 1e7,
			data.readInt32BE(30) / 1e7,
		];

		return {
			magic,
			version,
			tileFormat,
			tileMime,
			tileCompression,
			zoomMin,
			zoomMax,
			bbox,
			metaOffset,
			metaLength,
			blockIndexOffset,
			blockIndexLength,
		};
	}

	/**
	 * Asynchronously retrieves the metadata associated with the `.versatiles` container.
	 * Metadata is stored as a string, usually TileJSON, and typically includes information
	 * about `vector_layers` for vector tiles.
	 * If the container does not include metadata, this method returns `undefined`.
	 *
	 * @returns A promise that resolves with the metadata string, or `undefined` if the
	 *   container holds no metadata.
	 */
	public async getMetadata(): Promise<string | undefined> {
		return shareUntilFailed(this.#metadata, 'metadata', () => this.#readMetadata());
	}

	async #readMetadata(): Promise<string | undefined> {
		const header = await this.getHeader();
		if (header.metaLength === 0) return undefined;

		const buffer = await this.read(header.metaOffset, header.metaLength);
		return (await decompress(buffer, header.tileCompression)).toString();
	}

	/**
	 * Asynchronously retrieves a specific tile's data as a Buffer. If the tile data is compressed as
	 * defined in the container header, the returned Buffer will contain the compressed data.
	 * To obtain uncompressed data, use the `getTileUncompressed` method.
	 * If the specified tile does not exist, the method returns `null`.
	 *
	 * @param z - The zoom level of the tile.
	 * @param x - The x coordinate of the tile within its zoom level.
	 * @param y - The y coordinate of the tile within its zoom level.
	 * @returns A promise that resolves with the tile data as a Buffer, or null if the tile cannot be found.
	 */
	public async getTile(z: number, x: number, y: number): Promise<Buffer | null> {
		// validate coordinates: must be non-negative integers within the zoom level
		if (!Number.isInteger(z) || !Number.isInteger(x) || !Number.isInteger(y)) {
			throw new RangeError(`Tile coordinates must be integers, got z=${z}, x=${x}, y=${y}`);
		}
		// zoom is capped at 30: a tile coordinate at higher zoom would exceed 2^30
		// and no longer be an exact integer under the arithmetic below
		if (z < 0 || z > 30) {
			throw new RangeError(`Zoom level must be between 0 and 30, got z=${z}`);
		}
		// x and y must lie inside the 2^z × 2^z tile grid for this zoom level
		const size = 2 ** z;
		if (x < 0 || x >= size || y < 0 || y >= size) {
			throw new RangeError(
				`Tile coordinates out of range for zoom ${z}: x and y must be in [0, ${size}), got x=${x}, y=${y}`,
			);
		}

		// when y index is inverted
		if (this.#options.tms) y = size - y - 1;

		// ensure block index is loaded
		const blockIndex = await this.getBlockIndex();

		// block xy (avoid bitwise ops: they coerce to int32 and break above zoom 30)
		const bx = Math.floor(x / 256);
		const by = Math.floor(y / 256);

		// tile xy (within block)
		const tx = x % 256;
		const ty = y % 256;

		// check if block containing tile is within bounds
		const blockKey = `${z},${bx},${by}`;
		const block = blockIndex.get(blockKey);
		if (!block) return null;

		// check if block contains tile
		if (tx < block.colMin || tx > block.colMax) return null;
		if (ty < block.rowMin || ty > block.rowMax) return null;

		// calculate sequential tile number
		const j = (ty - block.rowMin) * (block.colMax - block.colMin + 1) + (tx - block.colMin);

		// get tile index
		const tileIndex = await this.getTileIndex(block);
		const offset = tileIndex.offsets[j] ?? 0;
		const length = tileIndex.lengths[j] ?? 0;

		if (length === 0) return null;

		return this.read(offset, length);
	}

	/**
	 * Asynchronously retrieves a specific tile's uncompressed data as a Buffer. This method first
	 * retrieves the compressed tile data using `getTile` and then decompresses it based on the
	 * compression setting in the container header.
	 * If the specified tile does not exist, the method returns `null`.
	 *
	 * @param z - The zoom level of the tile.
	 * @param x - The x coordinate of the tile within its zoom level.
	 * @param y - The y coordinate of the tile within its zoom level.
	 * @returns A promise that resolves with the uncompressed tile data as a Buffer, or null if the tile cannot be found.
	 */
	public async getTileUncompressed(z: number, x: number, y: number): Promise<Buffer | null> {
		const tile = await this.getTile(z, x, y);
		if (!tile) return null;
		const header = await this.getHeader();
		return decompress(tile, header.tileCompression);
	}

	/**
	 * Asynchronously retrieves a mapping of tile block indices. The map's keys are formatted as "{z},{x},{y}".
	 * This method is for internal use to manage tile lookup within the container.
	 *
	 * @returns A promise that resolves with the block index map.
	 * @protected
	 */
	protected async getBlockIndex(): Promise<Map<string, Block>> {
		return shareUntilFailed(this.#blockIndex, 'blockIndex', () => this.#readBlockIndex());
	}

	async #readBlockIndex(): Promise<Map<string, Block>> {
		const header = await this.getHeader();

		// read block_index buffer
		let data = await this.read(header.blockIndexOffset, header.blockIndexLength);
		data = await decompress(data, 'br');

		// read index from buffer
		const blocks: Block[] = [];

		// check block index length
		if (data.length % 33 !== 0) throw new Error('invalid block index');

		for (let i = 0; i < data.length; i += 33) {
			const slice = data.subarray(i, i + 33);
			addBlock(
				slice,
				slice.readBigUInt64BE(13),
				slice.readBigUInt64BE(13) + slice.readBigUInt64BE(21), // block_offset + tile_blobs_length
				slice.readUInt32BE(29),
			);
		}

		// build map; each block may appear at most once
		const blockIndex = new Map<string, Block>();
		for (const b of blocks) {
			const key = `${b.level},${b.column},${b.row}`;
			if (blockIndex.has(key)) {
				throw new Error(`invalid block index: duplicate entry for block ${key}`);
			}
			blockIndex.set(key, b);
		}

		return blockIndex;

		function addBlock(
			buffer: Buffer,
			blockOffset: bigint,
			tileIndexOffset: bigint,
			tileIndexLength: number,
		): void {
			const block = {
				level: buffer.readUInt8(0),
				column: buffer.readUInt32BE(1),
				row: buffer.readUInt32BE(5),
				colMin: buffer.readUInt8(9),
				rowMin: buffer.readUInt8(10),
				colMax: buffer.readUInt8(11),
				rowMax: buffer.readUInt8(12),
				blockOffset: Number(blockOffset),
				tileIndexOffset: Number(tileIndexOffset),
				tileIndexLength,
				tileCount: 0,
			};
			if (block.colMin > block.colMax || block.rowMin > block.rowMax) {
				throw new Error(
					`invalid block index: block ${block.level},${block.column},${block.row} has col_min > col_max or row_min > row_max`,
				);
			}
			block.tileCount = (block.colMax - block.colMin + 1) * (block.rowMax - block.rowMin + 1);
			blocks.push(block);
		}
	}

	/**
	 * Asynchronously retrieves the tile index for a specified block. This is an internal method used to
	 * maintain a lookup for every tile within a block.
	 *
	 * @param block - The block for which to retrieve the tile index.
	 * @returns A promise that resolves with the tile index.
	 * @protected
	 */
	protected async getTileIndex(block: Block): Promise<TileIndex> {
		if (block.tileIndex) return block.tileIndex;

		block.tileIndex = await shareUntilFailed(this.#tileIndexes, block, () =>
			this.#readTileIndex(block),
		);
		// the block holds the result now
		this.#tileIndexes.delete(block);

		return block.tileIndex;
	}

	async #readTileIndex(block: Block): Promise<TileIndex> {
		let buffer = await this.read(block.tileIndexOffset, block.tileIndexLength);
		buffer = await decompress(buffer, 'br');

		// each tile entry is 12 bytes (8-byte offset + 4-byte length); guard against
		// a truncated/corrupt index before indexing into the buffer below
		if (buffer.length < block.tileCount * 12) {
			throw new Error('invalid tile index');
		}

		const offsets = new Float64Array(block.tileCount);
		const lengths = new Float64Array(block.tileCount);

		for (let i = 0; i < block.tileCount; i++) {
			const offset = Number(buffer.readBigUInt64BE(12 * i)) + block.blockOffset;
			// offsets are addressed as `number`; beyond 2^53 they can no longer be
			// represented exactly, so surface it instead of reading corrupt data
			if (!Number.isSafeInteger(offset)) {
				throw new Error('invalid tile index: tile offset exceeds safe integer range (2^53)');
			}
			offsets[i] = offset;
			lengths[i] = buffer.readUInt32BE(12 * i + 8);
		}

		return { offsets, lengths };
	}

	/**
	 * Releases any resources held by the underlying reader: the open file descriptor
	 * when reading from a local file, or the pooled keep-alive sockets when reading
	 * over HTTP(S). A custom `Reader` function without a `close` method is left
	 * untouched. After calling `close`, no further methods should be called on this
	 * container.
	 *
	 * @returns A promise that resolves once the reader has been closed.
	 */
	public async close(): Promise<void> {
		await this.#reader.close?.();
	}

	/**
	 * A protected method to read a chunk of data from the source based on the specified offset and length.
	 *
	 * @param offset - The offset from the start of the source data to begin reading.
	 * @param length - The number of bytes to read from the source.
	 * @returns A promise that resolves with the read data as a Buffer.
	 * @protected
	 */
	protected async read(offset: number, length: number): Promise<Buffer> {
		if (length === 0) return Buffer.allocUnsafe(0);
		return this.#reader(offset, length);
	}
}

/**
 * Returns the promise stored under `key`, or calls `load` and stores its promise. A failed
 * promise is removed again, so that the next call makes a new attempt.
 */
function shareUntilFailed<K, V>(
	promises: Map<K, Promise<V>>,
	key: K,
	load: () => Promise<V>,
): Promise<V> {
	const known = promises.get(key);
	if (known) return known;

	const promise = load();
	promises.set(key, promise);
	promise.catch(() => promises.delete(key));
	return promise;
}
