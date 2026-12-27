/**
 * @module
 *
 * This module provides functionality to interact with and retrieve tile data from `.versatiles` container files,
 * typically used for storing geospatial tile data in a compressed, optimized format. The module supports
 * multiple file and compression formats.
 *
 * `Container` is the class to start with. Its methods `getHeader`, `getMetadata`, `getTile` and
 * `getTileUncompressed` read from a URL, a local file or a custom `Reader`.
 *
 * This is the version for Node. The one for the browser is `@versatiles/container/browser`.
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
import { ContainerBase } from './lib/container.js';
import { decompress } from './lib/decompress.js';
import type { OpenOptions } from './lib/interfaces.js';
import type { Reader } from './lib/reader.js';
export { IndexCache } from './lib/index_cache.js';
export type {
	Block,
	Compression,
	Format,
	Header,
	OpenOptions,
	TileIndex,
} from './lib/interfaces.js';
export type { Reader } from './lib/reader.js';

/**
 * The `Container` class is a wrapper around a `.versatiles` container file. It provides methods
 * to access tile data, metadata, and other properties within the container.
 */
export class Container extends ContainerBase<Buffer> {
	/**
	 * Opens a container.
	 *
	 * @param source - The data source for the tiles. This can be a URL starting with `http://` or `https://`,
	 * a path to a local file, or a custom `Reader` function that reads data chunks based on offset and length.
	 * @param options - Optional settings that configure tile handling. See {@link OpenOptions}; `timeout`
	 * only applies when `source` is an HTTP(S) URL.
	 * @throws Will throw an error if the provided source is neither a string nor a Reader function.
	 * @throws Will throw an error if `source` is a path to a file that cannot be opened.
	 * @throws {RangeError} If `maxIndexMemory` is negative or not a number.
	 * @throws If both `maxIndexMemory` and `indexCache` are given.
	 */
	public constructor(source: Reader | string, options?: OpenOptions) {
		super(
			{ reader: getReader(source, options), decompress, empty: () => Buffer.alloc(0) },
			options,
		);
	}
}

function getReader(source: Reader | string, options?: OpenOptions): Reader {
	if (typeof source === 'function') return source;
	if (typeof source !== 'string') throw new Error('source must be a string or a Reader');

	if (source.startsWith('https://') || source.startsWith('http://')) {
		return HttpReader(source, options?.timeout);
	}
	return FileReader(source);
}
