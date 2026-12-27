import type { Compression } from './interfaces.js';
import { loadZstdDecoder } from './zstd_browser.js';

type Decoder = (data: Uint8Array) => Uint8Array;

/** The compressions that not every browser can decompress itself. */
const DECODERS = {
	br: { format: 'brotli', load: once('Brotli', loadBrotliDecoder) },
	zstd: { format: 'zstd', load: once('Zstandard', loadZstdDecoder) },
};

/**
 * Decompresses data in the browser. Gzip is built into every current browser. Brotli and Zstandard
 * are used from the browser where it has them; the others load a WASM decoder the first time they
 * need it.
 *
 * @throws If the data can't be decompressed, or if its compression is not supported.
 */
export async function decompress(data: Uint8Array, compression: Compression): Promise<Uint8Array> {
	switch (compression) {
		case 'raw':
			return data;
		case 'gzip':
			return run(data, compression, () => pipe(data, new DecompressionStream('gzip')));
		case 'br':
		case 'zstd': {
			const { format, load } = DECODERS[compression];
			const stream = getNative(format);
			if (stream) return run(data, compression, () => pipe(data, stream));

			const decode = await load();
			return run(data, compression, () => decode(data));
		}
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
function getNative(format: string): DecompressionStream | undefined {
	try {
		return new DecompressionStream(format as 'brotli');
	} catch {
		return undefined;
	}
}

/** Loads a decoder only once. If that fails, the next call makes a new attempt. */
function once(name: string, load: () => Promise<Decoder>): () => Promise<Decoder> {
	let decoder: Promise<Decoder> | undefined;
	return () => {
		decoder ??= load().catch((cause: unknown) => {
			decoder = undefined;
			throw new Error(`Can not load the ${name} decoder: ${messageOf(cause)}`, { cause });
		});
		return decoder;
	};
}

async function loadBrotliDecoder(): Promise<Decoder> {
	const module = await import('brotli-dec-wasm/web');
	await module.default();
	return module.decompress;
}

function messageOf(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}
