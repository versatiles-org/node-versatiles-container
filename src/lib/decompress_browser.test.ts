import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { brotliCompressSync, brotliDecompressSync, gzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Compression } from './interfaces.js';

const TEXT = 'some uncompressed test data';
const raw = new TextEncoder().encode(TEXT);
const br = new Uint8Array(brotliCompressSync(raw));
const gzip = new Uint8Array(gzipSync(raw));
const wasm = readFileSync(createRequire(import.meta.url).resolve('brotli-dec-wasm/web/bg.wasm'));

const NativeStream = globalThis.DecompressionStream;
type Decompress = (data: Uint8Array, compression: Compression) => Promise<Uint8Array>;

describe('decompress in the browser', () => {
	let decompress: Decompress;
	const fetchWasm = vi.fn<() => Promise<Response>>();

	beforeEach(async () => {
		// a new module each time, since it remembers the decoder
		vi.resetModules();
		decompress = (await import('./decompress_browser.js')).decompress;

		// Node can't fetch the file URL that the decoder is loaded from
		fetchWasm.mockReset();
		fetchWasm.mockImplementation(async () => {
			return new Response(wasm, { headers: { 'content-type': 'application/wasm' } });
		});
		vi.stubGlobal('fetch', fetchWasm);
	});

	afterEach(() => vi.unstubAllGlobals());

	/** Whether Node knows Brotli here depends on its version, so the tests decide it. */
	function stubBrotli(supported: boolean): void {
		vi.stubGlobal('DecompressionStream', function (format: string) {
			if (format !== 'brotli') return new NativeStream(format as 'gzip');
			if (!supported) throw new TypeError('Unsupported compression format');
			const chunks: Uint8Array[] = [];
			return new TransformStream<Uint8Array, Uint8Array>({
				transform: (chunk) => void chunks.push(chunk),
				flush: (controller) =>
					controller.enqueue(new Uint8Array(brotliDecompressSync(Buffer.concat(chunks)))),
			});
		});
	}

	const text = async (data: Uint8Array, compression: Compression): Promise<string> =>
		new TextDecoder().decode(await decompress(data, compression));

	it('decompresses raw and gzip', async () => {
		expect(await text(raw, 'raw')).toBe(TEXT);
		expect(await text(gzip, 'gzip')).toBe(TEXT);
	});

	it('uses the Brotli decoder of the browser', async () => {
		stubBrotli(true);
		expect(await text(br, 'br')).toBe(TEXT);
		expect(fetchWasm).not.toHaveBeenCalled();
	});

	// One test for both, because the WASM package itself keeps a decoder that has loaded
	it('loads the WASM decoder in browsers without Brotli, until it succeeds once', async () => {
		stubBrotli(false);
		fetchWasm.mockRejectedValueOnce(new Error('offline'));
		await expect(decompress(br, 'br')).rejects.toThrow('Can not load the Brotli decoder: offline');
		expect(fetchWasm).toHaveBeenCalledTimes(1);

		expect(await Promise.all([text(br, 'br'), text(br, 'br')])).toEqual([TEXT, TEXT]);
		expect(await text(br, 'br')).toBe(TEXT);
		expect(fetchWasm).toHaveBeenCalledTimes(2);
	});

	it.each([true, false])('rejects invalid data, with native Brotli: %s', async (supported) => {
		stubBrotli(supported);
		await expect(decompress(gzip, 'br')).rejects.toThrow(
			`Can not decompress buffer (length=${gzip.length}) with "br"`,
		);
		await expect(decompress(br, 'gzip')).rejects.toThrow(
			`Can not decompress buffer (length=${br.length}) with "gzip"`,
		);
	});

	it('rejects compressions it does not support', async () => {
		await expect(decompress(raw, 'zstd')).rejects.toThrow('"zstd" is not supported in the browser');
		await expect(decompress(raw, 'lzma' as Compression)).rejects.toThrow(
			'unsupported compression "lzma"',
		);
	});
});
