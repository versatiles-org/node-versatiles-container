// Shows a vector and a raster container in one MapLibre map
import { addProtocol, Map, setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Container, createProtocol } from '../../dist/browser.js';

declare global {
	interface Window {
		map: Map;
		/** Whether the map has loaded and drawn everything. */
		idle: boolean;
		errors: string[];
		/** Reads a tile that contains text. */
		readText: (file: string, z: number, x: number, y: number) => Promise<string>;
	}
}

const urlOf = (file: string): string => `versatiles://${new URL(file, location.href).href}`;

setWorkerUrl(workerUrl);
addProtocol('versatiles', createProtocol());

window.idle = false;
window.errors = [];
window.map = new Map({
	container: 'map',
	center: [-97.789, 62.644],
	zoom: 14,
	// lets the tests read the pixels
	canvasContextAttributes: { preserveDrawingBuffer: true },
	style: {
		version: 8,
		sources: {
			raster: { type: 'raster', url: urlOf('dummy-raster.versatiles') },
			vector: { type: 'vector', url: urlOf('island.versatiles') },
		},
		layers: [
			// without fading in, fewer frames are drawn
			{ id: 'raster', type: 'raster', source: 'raster', paint: { 'raster-fade-duration': 0 } },
			{
				id: 'vector',
				type: 'line',
				source: 'vector',
				'source-layer': 'water_polygons',
				paint: { 'line-color': '#000', 'line-width': 4 },
			},
		],
	},
});
window.map.on('error', ({ error }) => window.errors.push(error.message));
void window.map.once('idle', () => (window.idle = true));

window.readText = async (file, z, x, y) => {
	const container = new Container(new URL(file, location.href).href);
	const tile = await container.getTileUncompressed(z, x, y);
	return new TextDecoder().decode(tile ?? undefined);
};
