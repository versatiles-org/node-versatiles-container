/**
 * @module
 *
 * This module provides functionality to interact with and retrieve tile data from `.versatiles` container files,
 * typically used for storing geospatial tile data in a compressed, optimized format. The module supports
 * multiple file and compression formats.
 *
 * Dependencies:
 * - `ContainerBase`: Finds the tiles and metadata in a container, independent of the platform.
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
import { ContainerBase } from './lib/container.js';
import { decompress } from './lib/decompress.js';
import type { OpenOptions } from './lib/interfaces.js';
import type { Reader } from './lib/reader.js';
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
 * The `VersaTiles` class is a wrapper around a `.versatiles` container file. It provides methods
 * to access tile data, metadata, and other properties within the container.
 */
export class Container extends ContainerBase<Buffer> {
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
