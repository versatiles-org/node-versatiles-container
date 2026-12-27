import type { Compression } from './interfaces.js';

type BrotliDecoder = (data: Uint8Array) => Uint8Array;

let brotliDecoder: Promise<BrotliDecoder> | undefined;

/**
 * Decompresses data in the browser. Gzip is built into every current browser. Brotli is used
 * from the browser where it has it; the others load a WASM decoder the first time they need it.
 *
 * @throws If the data can't be decompressed, or if its compression is not supported. That
 *   includes Zstandard, which most browsers can't decompress.
 */
export async function decompress(data: Uint8Array, compression: Compression): Promise<Uint8Array> {
	switch (compression) {
		case 'raw':
			return data;
		case 'gzip':
			return run(data, compression, () => pipe(data, new DecompressionStream('gzip')));
		case 'br': {
			const stream = getNativeBrotli();
			if (stream) return run(data, compression, () => pipe(data, stream));

			const decode = await getBrotliDecoder();
			return run(data, compression, () => decode(data));
		}
		case 'zstd':
			throw new Error(
				`Can not decompress buffer (length=${data.length}): "zstd" is not supported in the browser`,
			);
		default:
			throw new Error(
				`Can not decompress buffer (length=${data.length}): unsupported compression "${String(compression)}"`,
			);
	}
}

/** Adds the length and the compression of the data to the message of an error. */
async function run(
	data: Uint8Array,
	compression: Compression,
	action: () => Promise<Uint8Array> | Uint8Array,
): Promise<Uint8Array> {
	try {
		return await action();
	} catch (cause) {
		throw new Error(
			`Can not decompress buffer (length=${data.length}) with "${compression}": ${messageOf(cause)}`,
			{ cause },
		);
	}
}

async function pipe(data: Uint8Array, stream: DecompressionStream): Promise<Uint8Array> {
	const body = new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(stream);
	return new Uint8Array(await new Response(body).arrayBuffer());
}

/** The constructor throws a `TypeError` in browsers that don't know the format. */
function getNativeBrotli(): DecompressionStream | undefined {
	try {
		return new DecompressionStream('brotli');
	} catch {
		return undefined;
	}
}

function getBrotliDecoder(): Promise<BrotliDecoder> {
	brotliDecoder ??= loadBrotliDecoder().catch((cause: unknown) => {
		// make a new attempt the next time
		brotliDecoder = undefined;
		throw new Error(`Can not load the Brotli decoder: ${messageOf(cause)}`, { cause });
	});
	return brotliDecoder;
}

async function loadBrotliDecoder(): Promise<BrotliDecoder> {
	const module = await import('brotli-dec-wasm/web');
	await module.default();
	return module.decompress;
}

function messageOf(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}
