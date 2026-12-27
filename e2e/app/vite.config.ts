import { defineConfig } from 'vite';

export default defineConfig({
	// serves the test containers; Vite's servers support range requests
	publicDir: '../../testdata',
	// MapLibre's worker is an ES module
	worker: { format: 'es' },
	build: { target: 'es2023' },
});
