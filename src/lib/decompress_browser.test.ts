import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import {
	brotliCompressSync,
	brotliDecompressSync,
	createZstdCompress,
	gzipSync,
	zstdCompressSync,
	zstdDecompressSync,
} from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Compression } from './interfaces.js';

const TEXT = 'some uncompressed test data';
const raw = new TextEncoder().encode(TEXT);
const br = new Uint8Array(brotliCompressSync(raw));
const gzip = new Uint8Array(gzipSync(raw));
const zstd = new Uint8Array(zstdCompressSync(raw));
const brotliWasm = readFileSync(
	createRequire(import.meta.url).resolve('brotli-dec-wasm/web/bg.wasm'),
);
const zstdWasm = readFileSync(new URL('../../wasm/zstd.wasm', import.meta.url));

const NativeStream = globalThis.DecompressionStream;
type Decompress = (data: Uint8Array, compression: Compression) => Promise<Uint8Array>;

describe('decompress in the browser', () => {
	let decompress: Decompress;
	const fetchWasm = vi.fn<(url: URL | Request) => Promise<Response>>();

	beforeEach(async () => {
		// a new module each time, since it remembers the decoder
		vi.resetModules();
		decompress = (await import('./decompress_browser.js')).decompress;

		// Node can't fetch the file URL that the decoder is loaded from
		fetchWasm.mockReset();
		fetchWasm.mockImplementation(async (input) => {
			const url = input instanceof Request ? input.url : input.href;
			return new Response(url.endsWith('/wasm/zstd.wasm') ? zstdWasm : brotliWasm, {
				headers: { 'content-type': 'application/wasm' },
			});
		});
		vi.stubGlobal('fetch', fetchWasm);
	});

	afterEach(() => vi.unstubAllGlobals());

	/** Which formats Node knows here depends on its version, so the tests decide it. */
	function stubNative(...supported: ('brotli' | 'zstd')[]): void {
		vi.stubGlobal('DecompressionStream', function (format: string) {
			if (format !== 'brotli' && format !== 'zstd') return new NativeStream(format as 'gzip');
			if (!supported.includes(format)) throw new TypeError('Unsupported compression format');
			const decompressSync = format === 'brotli' ? brotliDecompressSync : zstdDecompressSync;
			const chunks: Uint8Array[] = [];
			return new TransformStream<Uint8Array, Uint8Array>({
				transform: (chunk) => void chunks.push(chunk),
				flush: (controller) =>
					controller.enqueue(new Uint8Array(decompressSync(Buffer.concat(chunks)))),
			});
		});
	}

	const text = async (data: Uint8Array, compression: Compression): Promise<string> =>
		new TextDecoder().decode(await decompress(data, compression));

	it('decompresses raw and gzip', async () => {
		expect(await text(raw, 'raw')).toBe(TEXT);
		expect(await text(gzip, 'gzip')).toBe(TEXT);
	});

	it('uses the decoders of the browser', async () => {
		stubNative('brotli', 'zstd');
		expect(await text(br, 'br')).toBe(TEXT);
		expect(await text(zstd, 'zstd')).toBe(TEXT);
		expect(fetchWasm).not.toHaveBeenCalled();
	});

	// One test for both, because the WASM package itself keeps a decoder that has loaded
	it('loads the WASM decoder in browsers without Brotli, until it succeeds once', async () => {
		stubNative();
		fetchWasm.mockRejectedValueOnce(new Error('offline'));
		await expect(decompress(br, 'br')).rejects.toThrow('Can not load the Brotli decoder: offline');
		expect(fetchWasm).toHaveBeenCalledTimes(1);

		expect(await Promise.all([text(br, 'br'), text(br, 'br')])).toEqual([TEXT, TEXT]);
		expect(await text(br, 'br')).toBe(TEXT);
		expect(fetchWasm).toHaveBeenCalledTimes(2);
	});

	it('loads the WASM decoder in browsers without Zstandard, until it succeeds once', async () => {
		stubNative('brotli');
		fetchWasm.mockResolvedValueOnce(new Response('', { status: 404 }));
		await expect(decompress(zstd, 'zstd')).rejects.toThrow(
			'Can not load the Zstandard decoder: the server responded with status 404',
		);

		expect(await Promise.all([text(zstd, 'zstd'), text(zstd, 'zstd')])).toEqual([TEXT, TEXT]);
		expect(await text(zstd, 'zstd')).toBe(TEXT);
		expect(fetchWasm).toHaveBeenCalledTimes(2);
	});

	describe('Zstandard with the WASM decoder', () => {
		beforeEach(() => stubNative());

		/** Compresses as a stream, so that the result doesn't state its uncompressed size. */
		async function compressStream(data: Uint8Array): Promise<Uint8Array> {
			const stream = createZstdCompress();
			stream.write(data.subarray(0, 1));
			stream.end(data.subarray(1));
			return new Uint8Array(Buffer.concat(await stream.toArray()));
		}

		// 1 MB is the first size of the decoder's output
		it.each([0, 1, 1000, 2 ** 20 - 1, 2 ** 20, 2 ** 20 + 1, 5_000_000])(
			'decompresses %i bytes, whether their size is stated or not',
			async (length) => {
				const data = new Uint8Array(length).map((_, i) => (i * i) >> 7);
				for (const compressed of [zstdCompressSync(data), await compressStream(data)]) {
					const result = await decompress(new Uint8Array(compressed), 'zstd');
					expect(Buffer.compare(result, data)).toBe(0);
				}
			},
		);

		it('decompresses several frames in a row', async () => {
			expect(await text(new Uint8Array(Buffer.concat([zstd, zstd])), 'zstd')).toBe(TEXT + TEXT);
		});

		it('returns results that later calls do not change', async () => {
			const first = await decompress(zstd, 'zstd');
			await decompress(new Uint8Array(zstdCompressSync(Buffer.from('other data'))), 'zstd');
			expect(new TextDecoder().decode(first)).toBe(TEXT);
		});

		it.each([
			['no data', new Uint8Array(0)],
			['other data', gzip],
			['incomplete data', zstd.subarray(0, -1)],
			['data after the end', new Uint8Array([...zstd, 1, 2, 3])],
		])('rejects %s, and works afterwards', async (_name, data) => {
			await expect(decompress(data, 'zstd')).rejects.toThrow(
				`Can not decompress buffer (length=${data.length}) with "zstd"`,
			);
			expect(await text(zstd, 'zstd')).toBe(TEXT);
		});
	});

	it.each([true, false])('rejects invalid data, with native Brotli: %s', async (supported) => {
		if (supported) stubNative('brotli');
		else stubNative();
		await expect(decompress(gzip, 'br')).rejects.toThrow(
			`Can not decompress buffer (length=${gzip.length}) with "br"`,
		);
		await expect(decompress(br, 'gzip')).rejects.toThrow(
			`Can not decompress buffer (length=${br.length}) with "gzip"`,
		);
	});

	it('rejects compressions it does not support', async () => {
		await expect(decompress(raw, 'lzma' as Compression)).rejects.toThrow(
			'unsupported compression "lzma"',
		);
	});
});
