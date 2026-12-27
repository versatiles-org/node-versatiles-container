import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import getFetchReader from './reader_fetch.js';

const DATA = 'abcdefghijklmnopqrstuvwxyz';

describe('getFetchReader', () => {
	let server: http.Server;
	let origin: string;
	/** Called when the client closes the connection of `/endless` or `/stall`. */
	const onClose = vi.fn();

	beforeAll(async () => {
		server = http.createServer((req, res) => {
			const [first, last] = (req.headers.range ?? '').replace('bytes=', '').split('-').map(Number);
			const start = first ?? 0;
			const end = last ?? 0;
			const body = DATA.slice(start, end + 1);
			const send = (range: string | undefined, content: string): void => {
				res.writeHead(206, range === undefined ? {} : { 'content-range': range });
				res.end(content);
			};
			switch (req.url) {
				case '/data':
					return send(`bytes ${start}-${end}/26`, body);
				case '/unknown-size':
					return send(`bytes ${start}-${end}/*`, body);
				case '/hidden-range':
					return send(undefined, body);
				case '/malformed':
					return send('nonsense', body);
				case '/wrong-position':
					return send(`bytes ${start + 1}-${end + 1}/26`, body);
				case '/wrong-length':
					return send(`bytes ${start}-${end - 1}/26`, body);
				case '/too-short':
					return send(undefined, body.slice(1));
				case '/too-long':
					return send(undefined, body + 'x');
				case '/redirect':
					res.writeHead(302, { location: '/data' });
					return res.end();
				case '/endless': {
					// ignores the range and sends the whole, very large file
					res.on('close', onClose);
					res.writeHead(200);
					const chunk = Buffer.alloc(65536);
					const write = (): void => {
						while (!res.destroyed && res.write(chunk));
					};
					res.on('drain', write);
					return write();
				}
				case '/stall':
					res.on('close', onClose);
					res.writeHead(206, { 'content-range': `bytes ${start}-${end}/26` });
					return res.write('a');
				case '/silent':
					return;
				default:
					res.writeHead(404);
					return res.end();
			}
		});
		// Exactly this address: on all addresses, macOS could give the server a port that another
		// program uses on 127.0.0.1, and that program would then get the requests.
		await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
		origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	});

	afterAll(async () => {
		server.closeAllConnections();
		await new Promise((resolve) => server.close(resolve));
	});

	const read = async (path: string, position = 2, length = 5): Promise<string> =>
		Buffer.from(await getFetchReader(origin + path, 300)(position, length)).toString();

	it.each(['/data', '/unknown-size', '/hidden-range', '/redirect'])(
		'reads a range from %s',
		async (path) => {
			expect(await read(path)).toBe('cdefg');
		},
	);

	it('bypasses the cache, which would serialize the requests in Chrome', async () => {
		const spy = vi.spyOn(globalThis, 'fetch');
		await read('/data');
		expect(spy.mock.calls[0]?.[1]?.cache).toBe('no-store');
		spy.mockRestore();
	});

	it('reads nothing without a request', async () => {
		expect(await read('/404', 0, 0)).toBe('');
	});

	it.each([
		['/404', 'status code: 404'],
		['/malformed', '"content-range" in response header is malformed'],
		['/wrong-position', 'requested position (2) and returned offset (3) must be equal'],
		['/wrong-length', 'Returned length (4) is not requested length (5)'],
		['/too-short', 'Returned length (4) is not requested length (5)'],
		['/too-long', 'more than the requested 5 bytes'],
		['/silent', 'Request timed out'],
		['/stall', 'Request timed out'],
	])('rejects %s', async (path, message) => {
		await expect(read(path)).rejects.toThrow(message);
	});

	it('rejects invalid ranges', async () => {
		await expect(read('/data', -1, 5)).rejects.toThrow(RangeError);
		await expect(read('/data', 0, -5)).rejects.toThrow(RangeError);
	});

	it('stops the download when the server ignores the range', async () => {
		onClose.mockClear();
		await expect(read('/endless')).rejects.toThrow('does not support range requests');
		await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
	});

	it('stops the download when the signal aborts', async () => {
		onClose.mockClear();
		const controller = new AbortController();
		const promise = getFetchReader(origin + '/stall')(2, 5, controller.signal);
		setTimeout(() => controller.abort(new Error('not needed')), 50);
		await expect(promise).rejects.toThrow('not needed');
		await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
	});

	it('makes no request when the signal has already aborted', async () => {
		const promise = getFetchReader(origin + '/data')(2, 5, AbortSignal.abort(new Error('early')));
		await expect(promise).rejects.toThrow('early');
	});
});
