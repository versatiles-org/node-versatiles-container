import type { ReaderOf } from './interfaces.js';

const DEFAULT_TIMEOUT = 10000;

/**
 * Creates a function that reads data from a URL with `fetch` and HTTP range requests.
 *
 * The server must support range requests. If it is on another origin, it must also allow the
 * page to read its responses (CORS). It should list `content-range` in
 * `access-control-expose-headers`: the browser hides the header otherwise, and the reader can
 * then check only the length of the data, not its position.
 *
 * @param url - The URL to read from. A relative URL is resolved against the page.
 * @param timeout - Idle timeout in milliseconds, applied both while waiting for the response
 *   headers and between body chunks. Defaults to 10000.
 */
export default function getFetchReader(
	url: string,
	timeout: number = DEFAULT_TIMEOUT,
): ReaderOf<Uint8Array> {
	return async function read(position, length, signal) {
		if (position < 0) {
			throw new RangeError(
				`Invalid read position: ${position}. The read position must be a non-negative integer.`,
			);
		}
		if (length < 0) {
			throw new RangeError(
				`Invalid read length: ${length}. The read length must be a non-negative integer.`,
			);
		}
		if (length === 0) return new Uint8Array(0);
		signal?.throwIfAborted();

		// stops the request when it is no longer needed, for whichever reason
		const controller = new AbortController();
		const onAbort = (): void => controller.abort(signal?.reason);
		signal?.addEventListener('abort', onAbort);

		let timer: ReturnType<typeof setTimeout> | undefined;
		const restartTimer = (): void => {
			clearTimeout(timer);
			timer = setTimeout(() => controller.abort(new Error('Request timed out')), timeout);
		};

		try {
			restartTimer();
			const response = await fetch(url, {
				headers: { range: `bytes=${position}-${position + length - 1}` },
				// Chrome's cache handles requests for the same URL one after the other, even if they are
				// for different ranges. That made loading 12 tiles at once 6 times slower.
				cache: 'no-store',
				signal: controller.signal,
			});
			checkResponse(response, position, length);

			const data = new Uint8Array(length);
			let received = 0;
			if (response.body) {
				const body = response.body.getReader();
				for (;;) {
					restartTimer();
					const { done, value } = (await body.read()) as { done: boolean; value?: Uint8Array };
					if (done || !value) break;
					if (received + value.length > length) {
						throw new Error(`Server returned more than the requested ${length} bytes`);
					}
					data.set(value, received);
					received += value.length;
				}
			}
			if (received !== length) {
				throw new Error(`Returned length (${received}) is not requested length (${length}).`);
			}
			return data;
		} catch (error) {
			// Browsers differ in whether they reject with the reason of the abort
			if (controller.signal.aborted) throw controller.signal.reason;
			// Without this, a server that sends the whole file would keep sending it
			controller.abort();
			throw error;
		} finally {
			clearTimeout(timer);
			signal?.removeEventListener('abort', onAbort);
		}
	};
}

/** Throws unless the response holds exactly the requested range, as far as its headers tell. */
function checkResponse(response: Response, position: number, length: number): void {
	if (!response.ok) {
		throw new Error(`Server responded with status code: ${response.status}`);
	}
	if (response.status !== 206) {
		throw new Error(
			`Server does not support range requests: it responded with status code ${response.status} instead of 206`,
		);
	}

	const contentRange = response.headers.get('content-range');
	// Hidden unless the server exposes it. The length is still checked against the body.
	if (contentRange === null) return;

	const parts = /^bytes (\d+)-(\d+)\/(\d+|\*)/i.exec(contentRange);
	if (parts === null) throw new Error('"content-range" in response header is malformed');

	const first = Number(parts[1]);
	if (first !== position) {
		throw new Error(
			`requested position (${position}) and returned offset (${first}) must be equal`,
		);
	}
	const returned = Number(parts[2]) + 1 - first;
	if (returned !== length) {
		throw new Error(`Returned length (${returned}) is not requested length (${length}).`);
	}
}
