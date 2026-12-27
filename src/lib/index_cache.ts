import type { Block, OpenOptions, TileIndex } from './interfaces.js';

/** 64 MB, enough for 64 full blocks. */
const DEFAULT_MAX_SIZE = 64 * 1024 * 1024;

/**
 * Keeps the tile indexes of one or more containers in memory, up to a limit. Beyond it, the least
 * recently used ones are dropped, whichever container they belong to, and read again when needed.
 *
 * Every container has a cache of its own, unless you pass one with the option `indexCache`.
 *
 * @example
 * ```ts
 * const indexCache = new IndexCache(128 * 1024 * 1024);
 * const a = new Container('a.versatiles', { indexCache });
 * const b = new Container('b.versatiles', { indexCache });
 * ```
 */
export class IndexCache {
	/** The limit in bytes. */
	public readonly maxSize: number;

	#size = 0;

	// The blocks that hold their tile index, the least recently used one first
	readonly #blocks = new Set<Block>();

	/**
	 * @param maxSize - The limit in bytes, 64 MB by default. A tile index takes 16 bytes per tile, so
	 *   about 1 MB for a full block of 256×256 tiles. `0` keeps none, `Infinity` keeps all.
	 * @throws {RangeError} If `maxSize` is negative or not a number.
	 */
	public constructor(maxSize: number = DEFAULT_MAX_SIZE) {
		if (!(maxSize >= 0)) {
			throw new RangeError(`the limit for tile indexes must be 0 or more, got ${maxSize}`);
		}
		this.maxSize = maxSize;
	}

	/** The size of the tile indexes in memory, in bytes. */
	public get size(): number {
		return this.#size;
	}

	/**
	 * Marks the tile index of a block as the most recently used one.
	 * @internal
	 */
	public touch(block: Block): void {
		if (this.#blocks.delete(block)) this.#blocks.add(block);
	}

	/**
	 * Stores a tile index in its block, and drops others beyond the limit.
	 * @internal
	 */
	public add(block: Block, tileIndex: TileIndex): void {
		this.delete(block);
		const size = sizeOf(tileIndex);
		if (size > this.maxSize) return;

		block.tileIndex = tileIndex;
		this.#blocks.add(block);
		this.#size += size;

		for (const oldest of this.#blocks) {
			if (this.#size <= this.maxSize) break;
			this.delete(oldest);
		}
	}

	/**
	 * Drops the tile index of a block.
	 * @internal
	 */
	public delete(block: Block): void {
		if (!this.#blocks.delete(block)) return;
		if (block.tileIndex) this.#size -= sizeOf(block.tileIndex);
		delete block.tileIndex;
	}
}

/** Returns the cache that the options ask for: a shared one, or a new one. */
export function getIndexCache(
	options?: Pick<OpenOptions, 'indexCache' | 'maxIndexMemory'>,
): IndexCache {
	const { indexCache, maxIndexMemory } = options ?? {};
	if (indexCache && maxIndexMemory !== undefined) {
		throw new Error('use either indexCache or maxIndexMemory, because the cache has its own limit');
	}
	return indexCache ?? new IndexCache(maxIndexMemory);
}

/** The memory that a tile index takes, in bytes. */
function sizeOf({ offsets, lengths }: TileIndex): number {
	return offsets.byteLength + lengths.byteLength;
}
