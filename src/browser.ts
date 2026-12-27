/**
 * @module
 *
 * Reads `.versatiles` containers in the browser, straight from any web server that supports
 * range requests, and shows them in MapLibre.
 *
 * @example
 * ```ts
 * import { Container } from '@versatiles/container/browser';
 * const container = new Container('https://download.versatiles.org/osm-vector/osm-vector.versatiles');
 * const tile = await container.getTileUncompressed(12, 2200, 1343);
 * ```
 */

import getFetchReader from './lib/reader_fetch.js';
import { ContainerBase } from './lib/container.js';
import { decompress } from './lib/decompress_browser.js';
import { getIndexCache } from './lib/index_cache.js';
import type { OpenOptions, ReaderOf } from './lib/interfaces.js';
import { createProtocolHandler } from './lib/maplibre.js';
import type { ProtocolHandler } from './lib/maplibre.js';
export { IndexCache } from './lib/index_cache.js';
export type {
	Block,
	Compression,
	Format,
	Header,
	OpenOptions,
	TileIndex,
} from './lib/interfaces.js';
export { getTileJSON } from './lib/maplibre.js';
export type { ProtocolHandler, ProtocolRequest, TileJSON } from './lib/maplibre.js';

/** Reads a range of bytes from the source of a container. */
export type Reader = ReaderOf<Uint8Array>;

/**
 * Gives access to the tiles, the metadata and the header of a `.versatiles` container. It has
 * the same methods as the `Container` for Node, but returns `Uint8Array` instead of `Buffer`.
 */
export class Container extends ContainerBase<Uint8Array> {
	/**
	 * @param source - The URL of a container, or a custom `Reader` function.
	 * @param options - Optional settings, see {@link OpenOptions}. `timeout` only applies to a URL.
	 * @throws If `source` is neither a string nor a function.
	 * @throws {RangeError} If `maxIndexMemory` is negative or not a number.
	 * @throws If both `maxIndexMemory` and `indexCache` are given.
	 */
	public constructor(source: Reader | string, options?: OpenOptions) {
		super(
			{ reader: getReader(source, options), decompress, empty: () => new Uint8Array(0) },
			options,
		);
	}
}

function getReader(source: Reader | string, options?: OpenOptions): Reader {
	if (typeof source === 'function') return source;
	if (typeof source !== 'string') throw new Error('source must be a string or a Reader');
	return getFetchReader(source, options?.timeout);
}

/**
 * Creates a handler for MapLibre's `addProtocol()`, which shows containers without a tile server.
 *
 * @param options - `timeout`, `maxIndexMemory` and `indexCache` as in {@link OpenOptions}. The limit for tile
 *   indexes applies to all containers of the protocol together.
 *
 * @example
 * ```ts
 * import { addProtocol } from 'maplibre-gl';
 * import { createProtocol } from '@versatiles/container/browser';
 *
 * addProtocol('versatiles', createProtocol());
 * map.addSource('osm', {
 *   type: 'vector',
 *   url: 'versatiles://https://download.versatiles.org/osm-vector/osm-vector.versatiles',
 * });
 * ```
 */
export function createProtocol(
	options?: Pick<OpenOptions, 'indexCache' | 'maxIndexMemory' | 'timeout'>,
): ProtocolHandler {
	const indexCache = getIndexCache(options);
	return createProtocolHandler(
		(url) => new Container(url, { indexCache, timeout: options?.timeout }),
	);
}
