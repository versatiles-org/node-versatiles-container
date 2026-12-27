/** What wasm/zstd.c exports. Positions and sizes are in bytes. */
interface ZstdExports {
	memory: { buffer: ArrayBuffer };
	_initialize: () => void;
	/** Returns where to put the data, or 0 if there is not enough memory. */
	input: (size: number) => number;
	/** Returns the size of the output, or -1 if the data is damaged, incomplete or too large. */
	decompress: (size: number) => number;
	output: () => number;
	release: () => void;
}

// Only the DOM types have it, which this library doesn't use
declare const WebAssembly: {
	instantiate: (
		code: ArrayBuffer,
		imports: Record<string, Record<string, () => number>>,
	) => Promise<{ instance: { exports: unknown } }>;
};

/**
 * Loads the official Zstandard decoder, compiled to WASM. See `wasm/Dockerfile`.
 *
 * @returns A function that decompresses data, and throws if it is damaged.
 */
export async function loadZstdDecoder(): Promise<(data: Uint8Array) => Uint8Array> {
	// Bundlers recognize this form and include the file
	const response = await fetch(new URL('../../wasm/zstd.wasm', import.meta.url));
	if (!response.ok) throw new Error(`the server responded with status ${response.status}`);

	const { instance } = await WebAssembly.instantiate(await response.arrayBuffer(), {
		// The C library asks for a random number when it starts, which the decoder doesn't need
		wasi_snapshot_preview1: { random_get: () => 0 },
	});
	const zstd = instance.exports as ZstdExports;
	zstd._initialize();

	return function decompress(data) {
		try {
			const input = zstd.input(data.length);
			if (input === 0) throw new Error('not enough memory');
			new Uint8Array(zstd.memory.buffer).set(data, input);

			const length = zstd.decompress(data.length);
			if (length < 0) throw new Error('the data is damaged, incomplete or too large');
			// a copy, because the memory is used again
			return new Uint8Array(zstd.memory.buffer, zstd.output(), length).slice();
		} finally {
			zstd.release();
		}
	};
}
