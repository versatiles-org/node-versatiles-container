// Shows a container in MapLibre. The query says which: `?file=…&type=vector|raster`.
import { addProtocol, Map, setWorkerUrl } from 'maplibre-gl';
import type { LayerSpecification } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { createProtocol } from '../../dist/browser.js';

declare global {
	interface Window {
		map: Map;
		errors: string[];
	}
}

const query = new URLSearchParams(location.search);
const file = new URL(query.get('file') ?? '', location.href).href;
const type = query.get('type') === 'raster' ? 'raster' : 'vector';

const layer: LayerSpecification =
	type === 'raster'
		? { id: 'test', type, source: 'test' }
		: { id: 'test', type: 'line', source: 'test', 'source-layer': query.get('layer') ?? '' };

setWorkerUrl(workerUrl);
addProtocol('versatiles', createProtocol());

window.errors = [];
window.map = new Map({
	container: 'map',
	center: [Number(query.get('lon')), Number(query.get('lat'))],
	zoom: Number(query.get('zoom')),
	// lets the tests read the pixels
	canvasContextAttributes: { preserveDrawingBuffer: true },
	style: {
		version: 8,
		sources: { test: { type, url: `versatiles://${file}` } },
		layers: [layer],
	},
});
window.map.on('error', ({ error }) => window.errors.push(error.message));
