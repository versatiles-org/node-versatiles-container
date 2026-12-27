/**
 * Type definition for reading content from a VersaTiles container.
 *
 * This is useful for implementing new container readers, e.g. reading over other network protocols.
 *
 * A reader may optionally expose a `close` method to release any underlying
 * resources (e.g. a file descriptor). `Container.close` calls it if present.
 *
 * @param {number} position - The byte offset at which to start reading.
 * @param {number} length - The number of bytes to read.
 * @returns {Promise<Buffer>} A promise that resolves with the data read as a Buffer.
 * @throws {RangeError} If `position` is less than 0 or if `length` is less than 0.
 * @throws {RangeError} If the sum of `position` and `length` exceeds the size of the content (filesize).
 * @throws {Error} If there is any filesystem or network error such as the content not being accessible or readable.
 */
export interface Reader {
	(position: number, length: number): Promise<Buffer>;

	/**
	 * Releases any underlying resources held by the reader (e.g. an open file
	 * descriptor). Optional; readers that hold no resources may omit it.
	 * After `close` resolves, the reader must not be called again.
	 */
	close?: () => Promise<void>;
}
