import type {
	Block,
	Compression,
	Format,
	Header,
	OpenOptions,
	ReaderOf,
	TileIndex,
} from './interfaces.js';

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

/** The default of the option `maxIndexMemory`: 64 MB, enough for 64 full blocks. */
const MAX_INDEX_MEMORY = 64 * 1024 * 1024;

/**
 * What a container needs from the platform it runs on. `T` is the type its data comes in:
 * `Buffer` in Node, `Uint8Array` in the browser.
 */
export interface Source<T extends Uint8Array> {
	reader: ReaderOf<T>;
	decompress: (data: T, compression: Compression) => Promise<T>;
	/** Returns data of length 0. */
	empty: () => T;
}

/**
 * Finds tiles and metadata in a `.versatiles` container. It uses nothing that only exists
 * in Node or only in the browser; the `Container` classes add that with a {@link Source}.
 */
export abstract class ContainerBase<T extends Uint8Array> {
	readonly #options: OpenOptions = {
		tms: false,
	};

	readonly #source: Source<T>;

	// The promises are kept rather than their results, so that calls which arrive while
	// a read is still running share it. See `shareUntilFailed`.
	readonly #header = new Map<'header', Promise<Header>>();

	readonly #metadata = new Map<'metadata', Promise<string | undefined>>();

	readonly #blockIndex = new Map<'blockIndex', Promise<Map<string, Block>>>();

	// Only the tile indexes that are being loaded. The loaded ones are kept in their blocks.
	readonly #tileIndexes = new Map<Block, Promise<TileIndex>>();

	// The blocks that hold their tile index, the least recently used one first
	readonly #indexedBlocks = new Set<Block>();

	// The size of these tile indexes in bytes
	#indexMemory = 0;

	readonly #maxIndexMemory: number;

	protected constructor(source: Source<T>, options?: OpenOptions) {
		if (options) Object.assign(this.#options, options);
		this.#source = source;

		this.#maxIndexMemory = options?.maxIndexMemory ?? MAX_INDEX_MEMORY;
		if (!(this.#maxIndexMemory >= 0)) {
			throw new RangeError(`maxIndexMemory must be 0 or more, got ${this.#maxIndexMemory}`);
		}
	}

	/** Whether y=0 is the southernmost row, as set with the option `tms`. */
	public get tms(): boolean {
		return this.#options.tms ?? false;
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
		const view = viewOf(data);

		// check magic bytes
		const magic = decodeText(data.subarray(0, 14));
		if (magic === 'versatiles_v01') {
			throw new Error(
				'versatiles_v01 containers are no longer supported. Convert it to v02 with: versatiles convert <input> <output>',
			);
		}
		if (magic !== 'versatiles_v02') {
			throw new Error('Invalid Container');
		}

		const version = magic.slice(11);
		const tileFormatValue: number = view.getUint8(14);
		const tileFormat: Format | null = FORMATS[tileFormatValue] ?? null;
		if (tileFormat === null) {
			throw new Error(
				`Unsupported tile_format value ${tileFormatValue} in ${version} container header`,
			);
		}
		const tileMime: string = MIMETYPES[tileFormat];
		const compressionValue: number = view.getUint8(15);
		const tileCompression: Compression | undefined = COMPRESSIONS[compressionValue];
		if (tileCompression === undefined) {
			throw new Error(
				`Unsupported precompression value ${compressionValue} in ${version} container header`,
			);
		}
		const zoomMin: number = view.getUint8(16);
		const zoomMax: number = view.getUint8(17);
		const metaOffset = Number(view.getBigUint64(34));
		const metaLength = Number(view.getBigUint64(42));
		const blockIndexOffset = Number(view.getBigUint64(50));
		const blockIndexLength = Number(view.getBigUint64(58));

		// bbox coordinates are stored as int32, scaled by 1e7
		const bbox: [number, number, number, number] = [
			view.getInt32(18) / 1e7,
			view.getInt32(22) / 1e7,
			view.getInt32(26) / 1e7,
			view.getInt32(30) / 1e7,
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
		return decodeText(await this.#source.decompress(buffer, header.tileCompression));
	}

	/**
	 * Asynchronously retrieves a specific tile's data. If the tile data is compressed as
	 * defined in the container header, the returned data is still compressed.
	 * To obtain uncompressed data, use the `getTileUncompressed` method.
	 * If the specified tile does not exist, the method returns `null`.
	 *
	 * @param z - The zoom level of the tile.
	 * @param x - The x coordinate of the tile within its zoom level.
	 * @param y - The y coordinate of the tile within its zoom level.
	 * @param signal - Optional. When it aborts, the promise rejects, and the download of this tile stops if the
	 *   reader supports that. Indexes are still loaded to the end, because other tiles need them too.
	 * @returns A promise that resolves with the tile data, or null if the tile cannot be found.
	 */
	public async getTile(z: number, x: number, y: number, signal?: AbortSignal): Promise<T | null> {
		signal?.throwIfAborted();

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
		signal?.throwIfAborted();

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
		signal?.throwIfAborted();
		const offset = tileIndex.offsets[j] ?? 0;
		const length = tileIndex.lengths[j] ?? 0;

		if (length === 0) return null;

		return this.read(offset, length, signal);
	}

	/**
	 * Asynchronously retrieves a specific tile's uncompressed data. This method first
	 * retrieves the compressed tile data using `getTile` and then decompresses it based on the
	 * compression setting in the container header.
	 * If the specified tile does not exist, the method returns `null`.
	 *
	 * @param z - The zoom level of the tile.
	 * @param x - The x coordinate of the tile within its zoom level.
	 * @param y - The y coordinate of the tile within its zoom level.
	 * @param signal - Optional. When it aborts, the promise rejects, and the download of this tile stops if the
	 *   reader supports that. Indexes are still loaded to the end, because other tiles need them too.
	 * @returns A promise that resolves with the uncompressed tile data, or null if the tile cannot be found.
	 */
	public async getTileUncompressed(
		z: number,
		x: number,
		y: number,
		signal?: AbortSignal,
	): Promise<T | null> {
		const tile = await this.getTile(z, x, y, signal);
		if (!tile) return null;
		const header = await this.getHeader();
		return this.#source.decompress(tile, header.tileCompression);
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
		if (header.blockIndexLength === 0) return new Map(); // a container without tiles

		// read block_index buffer
		let data = await this.read(header.blockIndexOffset, header.blockIndexLength);
		data = await this.#source.decompress(data, 'br');

		// read index from buffer
		const blocks: Block[] = [];

		// check block index length
		if (data.length % 33 !== 0) throw new Error('invalid block index');

		const view = viewOf(data);
		for (let i = 0; i < data.length; i += 33) {
			const blockOffset = view.getBigUint64(i + 13);
			const block = {
				level: view.getUint8(i),
				column: view.getUint32(i + 1),
				row: view.getUint32(i + 5),
				colMin: view.getUint8(i + 9),
				rowMin: view.getUint8(i + 10),
				colMax: view.getUint8(i + 11),
				rowMax: view.getUint8(i + 12),
				blockOffset: Number(blockOffset),
				tileIndexOffset: Number(blockOffset + view.getBigUint64(i + 21)), // block_offset + tile_blobs_length
				tileIndexLength: view.getUint32(i + 29),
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
	}

	/**
	 * Asynchronously retrieves the tile index for a specified block. This is an internal method used to
	 * maintain a lookup for every tile within a block. The block keeps the index until the option
	 * `maxIndexMemory` requires dropping it.
	 *
	 * @param block - The block for which to retrieve the tile index.
	 * @returns A promise that resolves with the tile index.
	 * @protected
	 */
	protected async getTileIndex(block: Block): Promise<TileIndex> {
		if (block.tileIndex) {
			// move the block to the end, as the most recently used one
			if (this.#indexedBlocks.delete(block)) this.#indexedBlocks.add(block);
			return block.tileIndex;
		}

		return shareUntilFailed(this.#tileIndexes, block, async () => {
			const tileIndex = await this.#readTileIndex(block);
			this.#keepTileIndex(block, tileIndex);
			this.#tileIndexes.delete(block);
			return tileIndex;
		});
	}

	/** Stores a tile index in its block, and drops the least recently used ones beyond the limit. */
	#keepTileIndex(block: Block, tileIndex: TileIndex): void {
		const size = sizeOf(tileIndex);
		if (size > this.#maxIndexMemory) return;

		block.tileIndex = tileIndex;
		this.#indexedBlocks.add(block);
		this.#indexMemory += size;

		for (const oldest of this.#indexedBlocks) {
			if (this.#indexMemory <= this.#maxIndexMemory) break;
			if (oldest.tileIndex) this.#indexMemory -= sizeOf(oldest.tileIndex);
			delete oldest.tileIndex;
			this.#indexedBlocks.delete(oldest);
		}
	}

	async #readTileIndex(block: Block): Promise<TileIndex> {
		let buffer = await this.read(block.tileIndexOffset, block.tileIndexLength);
		buffer = await this.#source.decompress(buffer, 'br');

		// each tile entry is 12 bytes (8-byte offset + 4-byte length); guard against
		// a truncated/corrupt index before indexing into the buffer below
		if (buffer.length < block.tileCount * 12) {
			throw new Error('invalid tile index');
		}

		const view = viewOf(buffer);
		const offsets = new Float64Array(block.tileCount);
		const lengths = new Float64Array(block.tileCount);

		for (let i = 0; i < block.tileCount; i++) {
			const offset = Number(view.getBigUint64(12 * i)) + block.blockOffset;
			// offsets are addressed as `number`; beyond 2^53 they can no longer be
			// represented exactly, so surface it instead of reading corrupt data
			if (!Number.isSafeInteger(offset)) {
				throw new Error('invalid tile index: tile offset exceeds safe integer range (2^53)');
			}
			offsets[i] = offset;
			lengths[i] = view.getUint32(12 * i + 8);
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
		await this.#source.reader.close?.();
	}

	/**
	 * A protected method to read a chunk of data from the source based on the specified offset and length.
	 *
	 * @param offset - The offset from the start of the source data to begin reading.
	 * @param length - The number of bytes to read from the source.
	 * @param signal - Passed on to the reader, see {@link getTile}.
	 * @returns A promise that resolves with the read data.
	 * @protected
	 */
	protected async read(offset: number, length: number, signal?: AbortSignal): Promise<T> {
		if (length === 0) return this.#source.empty();
		// only pass a signal that exists, so that readers without one are called as before
		return signal
			? this.#source.reader(offset, length, signal)
			: this.#source.reader(offset, length);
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

/** The memory that a tile index takes, in bytes. */
function sizeOf({ offsets, lengths }: TileIndex): number {
	return offsets.byteLength + lengths.byteLength;
}

/** A `DataView` of exactly the bytes of `data`, which may be a part of a larger buffer. */
function viewOf(data: Uint8Array): DataView {
	return new DataView(data.buffer, data.byteOffset, data.byteLength);
}

function decodeText(data: Uint8Array): string {
	// `ignoreBOM` keeps a byte order mark in the text instead of dropping it silently
	return new TextDecoder('utf-8', { ignoreBOM: true }).decode(data);
}
