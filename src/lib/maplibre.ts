import type { ContainerBase } from './container.js';

/** The part of a TileJSON that is known for every container. Its metadata can add more fields. */
export interface TileJSON {
	tilejson: string;
	tiles: string[];
	minzoom: number;
	maxzoom: number;
	bounds?: [number, number, number, number];
	attribution?: string;
	scheme?: 'tms' | 'xyz';
	vector_layers?: { id: string }[];
	/** Read by MapLibre, not part of the TileJSON specification. */
	tileSize?: number;
	/** Read by MapLibre, not part of the TileJSON specification. */
	encoding?: string;
	[key: string]: unknown;
}

/** MapLibre's names for how elevations are stored in the pixels of a tile. */
const DEM_ENCODINGS: Record<string, string> = {
	'dem/mapbox': 'mapbox',
	'dem/terrarium': 'terrarium',
};

/**
 * Builds the TileJSON of a container from its header and its metadata.
 *
 * @param container - The container to describe.
 * @param tiles - The URL template of the tiles, with `{z}`, `{x}` and `{y}`.
 * @throws If the metadata is not valid JSON.
 */
export async function getTileJSON(
	container: ContainerBase<Uint8Array>,
	tiles: string,
): Promise<TileJSON> {
	const header = await container.getHeader();
	const metadata = parseMetadata(await container.getMetadata());

	const tileJSON: TileJSON = {
		tilejson: '3.0.0',
		...metadata,
		tiles: [tiles],
		minzoom: header.zoomMin,
		maxzoom: header.zoomMax,
	};

	// The order of the rows depends on the container's options, whatever the metadata says
	delete tileJSON.scheme;
	if (container.tms) tileJSON.scheme = 'tms';

	const [west, south, east, north] = header.bbox;
	if (west < east && south < north) tileJSON.bounds = [west, south, east, north];

	// MapLibre looks for the tile size and the encoding under its own names
	if (typeof metadata.tile_size === 'number') tileJSON.tileSize ??= metadata.tile_size;
	if (header.tileFormat === 'mlt') {
		tileJSON.encoding = 'mlt';
	} else if (typeof metadata.tile_schema === 'string') {
		const encoding = DEM_ENCODINGS[metadata.tile_schema];
		if (encoding !== undefined) tileJSON.encoding ??= encoding;
	}

	return tileJSON;
}

function parseMetadata(text: string | undefined): Record<string, unknown> {
	if (!text) return {};
	const metadata: unknown = JSON.parse(text);
	if (typeof metadata !== 'object' || metadata === null || Array.isArray(metadata)) return {};
	return metadata as Record<string, unknown>;
}

/** What MapLibre asks a protocol for. */
export interface ProtocolRequest {
	url: string;
	type?: string;
}

/** A function that MapLibre's `addProtocol()` accepts. */
export type ProtocolHandler = (
	request: ProtocolRequest,
	abortController: AbortController,
) => Promise<{ data: ArrayBuffer | TileJSON }>;

/**
 * Creates the handler of a protocol whose URLs are the URL of a container after a scheme, such
 * as `versatiles://https://example.org/map.versatiles`. That URL answers with the TileJSON of
 * the container, and `/{z}/{x}/{y}` after it with a tile.
 *
 * @param open - Opens the container at a URL. It is called once per URL.
 */
export function createProtocolHandler(
	open: (url: string) => ContainerBase<Uint8Array>,
): ProtocolHandler {
	const containers = new Map<string, ContainerBase<Uint8Array>>();

	function getContainer(url: string): ContainerBase<Uint8Array> {
		let container = containers.get(url);
		if (!container) {
			container = open(url);
			containers.set(url, container);
		}
		return container;
	}

	return async function handle({ url, type }, { signal }) {
		const address = url.slice(url.indexOf('://') + 3);

		if (type === 'json') {
			return { data: await getTileJSON(getContainer(address), `${url}/{z}/{x}/{y}`) };
		}

		const parts = /^(.+)\/(\d+)\/(\d+)\/(\d+)$/.exec(address);
		if (parts?.[1] === undefined) throw new Error(`Invalid tile URL: ${url}`);

		const tile = await getContainer(parts[1]).getTileUncompressed(
			Number(parts[2]),
			Number(parts[3]),
			Number(parts[4]),
			signal,
		);
		// MapLibre draws nothing for an empty tile, but reports an error for a missing one
		return { data: tile ? toArrayBuffer(tile) : new ArrayBuffer(0) };
	};
}

/** The bytes of `data` alone: it may be a part of a larger buffer. */
function toArrayBuffer(data: Uint8Array): ArrayBuffer {
	if (data.buffer instanceof ArrayBuffer && data.byteLength === data.buffer.byteLength) {
		return data.buffer;
	}
	return new Uint8Array(data).buffer;
}
