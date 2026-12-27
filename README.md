[![NPM version](https://img.shields.io/npm/v/%40versatiles%2Fcontainer)](https://www.npmjs.com/package/@versatiles/container)
[![NPM downloads](https://img.shields.io/npm/dt/%40versatiles%2Fcontainer)](https://www.npmjs.com/package/@versatiles/container)
[![Code coverage](https://codecov.io/gh/versatiles-org/node-versatiles-container/branch/main/graph/badge.svg?token=IDHAI13M0K)](https://codecov.io/gh/versatiles-org/node-versatiles-container)
[![CI status](https://img.shields.io/github/actions/workflow/status/versatiles-org/node-versatiles-container/ci.yml)](https://github.com/versatiles-org/node-versatiles-container/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-Unlicense-green)](LICENSE)

Reads [VersaTiles containers](https://github.com/versatiles-org/versatiles-spec) in Node and in the browser: from local
files, from web servers, or from any other source. In the browser, it can also show them in
[MapLibre](https://maplibre.org) without a tile server.

# Install

`npm i @versatiles/container`

In Node, it requires version 22.15 or newer, since Zstandard decompression uses the built-in `node:zlib` zstd support.

# Usage in Node

## Basic: read a tile and write to disk

```ts
import { Container } from "@versatiles/container";
import fs from "fs";

const container = new Container("https://example.org/planet.versatiles");
const header = await container.getHeader();
const tile = await container.getTileUncompressed(z, x, y);
fs.writeFileSync("tile." + header.tileFormat, tile);

// release the file descriptor (or pooled HTTP connections) when done
await container.close();
```

## Inspect tile metadata

VersaTiles containers can carry JSON metadata describing vector tile layers:

```ts
import { Container } from "@versatiles/container";

const container = new Container("/path/to/layers.versatiles");

const header = await container.getHeader();
console.log("Format:", header.tileFormat);  // e.g. "mvt"
console.log("Compression:", header.tileCompression);
console.log("Zoom range:", header.zoomMin, "→", header.zoomMax);
console.log("Bounding box:", header.bbox);

const metadata = await container.getMetadata();
if (metadata) {
  const parsed = JSON.parse(metadata);
  console.log("Vector layers:", parsed.vector_layers?.length);
}

await container.close();
```

## Options

All options are optional:

```ts
const container = new Container("https://example.org/planet.versatiles", {
  tms: true, // read y=0 as the southernmost row (TMS ordering); default false
  timeout: 30000, // idle timeout in ms for HTTP(S) sources; default 10000
  maxIndexMemory: 256 * 1024 * 1024, // bytes of tile indexes to keep in memory; default 64 MB
});
```

`timeout` applies while waiting for response headers and between body chunks, so a slow but
progressing download is not aborted. It has no effect on local files or on a custom reader.

`maxIndexMemory` limits the memory of each container. Finding a tile needs the index of its block, which takes about
1 MB for a full block of 256×256 tiles. Beyond the limit, the least recently used indexes are dropped and read again when
needed. `0` keeps no indexes, and `Infinity` keeps all of them.

If you open many containers, let them share one limit. A busy container can then use all of it:

```ts
import { Container, IndexCache } from "@versatiles/container";

const indexCache = new IndexCache(128 * 1024 * 1024); // bytes for all containers together
const osm = new Container("osm.versatiles", { indexCache });
const satellite = new Container("satellite.versatiles", { indexCache });
```

`close()` drops the indexes of a container from the cache. `indexCache.size` tells how many bytes are in use.

## Handle missing tiles

Coordinates must lie within the zoom level's grid (`0 <= x, y < 2 ** z`), otherwise `getTile` throws a `RangeError`. For a valid coordinate that simply has no data, the container returns `null`:

```ts
const tile = await container.getTileUncompressed(12, 100, 4000);
if (!tile) {
  console.log("Tile does not exist in this container");
}
```

## Cancel a tile

`getTile` and `getTileUncompressed` take an `AbortSignal` as their last argument. When it aborts, the promise
rejects. The browser version also stops the download; in Node, only a custom reader can do that.

```ts
const controller = new AbortController();
const promise = container.getTile(z, x, y, controller.signal);
controller.abort();
```

## Custom reader (e.g. S3, in-memory)

For custom storage backends, implement the `Reader` interface:

```ts
import type { Reader } from "@versatiles/container";
import { Container } from "@versatiles/container";

const myReader: Reader = async (position, length) => {
  // e.g. fetch from an S3 bucket or read from a typed array
  const buffer = Buffer.alloc(length);
  // … fill buffer with data starting at position …
  return buffer;
};

const container = new Container(myReader);
const header = await container.getHeader();
```

# Usage in the browser

`@versatiles/container/browser` reads containers directly from a web server, without a tile server. The server must support
range requests and, if it is on another origin, allow the page to read its responses (CORS). It should
also list `content-range` in `access-control-expose-headers`, so that the responses can be checked completely.

## Show a container in MapLibre

```ts
import { addProtocol, Map } from "maplibre-gl";
import { createProtocol } from "@versatiles/container/browser";

addProtocol("versatiles", createProtocol());

const map = new Map({
  container: "map",
  style: {
    version: 8,
    sources: {
      satellite: {
        type: "raster",
        url: "versatiles://https://download.versatiles.org/satellite-raster/satellite-raster.versatiles",
      },
    },
    layers: [{ id: "satellite", type: "raster", source: "satellite" }],
  },
});
```

The zoom levels, the bounds and the attribution come from the container. Use `type: "vector"` for vector
tiles and `type: "raster-dem"` for elevation data.

If you bundle MapLibre 6 yourself, it also needs the URL of its worker. With Vite:

```ts
import { setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";

setWorkerUrl(workerUrl);
```

## Read tiles

The browser has a `Container` with the same methods as the one for Node. It takes a URL or a custom reader,
and returns `Uint8Array` instead of `Buffer`:

```ts
import { Container } from "@versatiles/container/browser";

const container = new Container("https://example.org/planet.versatiles");
const tile = await container.getTileUncompressed(z, x, y);
```

`getTileJSON(container, tileUrlTemplate)` builds the TileJSON of a container.

## Good to know

- Every container uses Brotli. Browsers that can't decompress it themselves, such as Chrome, load a WASM
  decoder of about 210 KB once. If your site has a Content Security Policy, it must allow `'wasm-unsafe-eval'` for them.
- No browser decompresses Zstandard itself yet. So for containers that use it, every browser loads a WASM decoder of about
  80 KB once, which needs the same permission.
- The browser's cache is bypassed, because Chrome would load the tiles one after the other with it. So everything
  is loaded again after a page reload.
- The index of a block of up to 256×256 tiles is loaded as a whole, which can take more than 400 KB. That is fine for
  previews; use a tile server for busy maps.

# API

You can find a complete documentation of the API at
<https://versatiles.org/node-versatiles-container/>

## Dependency Graph

<!--- This chapter is generated automatically --->

```mermaid
---
config:
  layout: elk
---
flowchart TB

subgraph 0["src"]
1["browser.ts"]
subgraph 2["lib"]
3["container.ts"]
4["index_cache.ts"]
5["decompress_browser.ts"]
6["zstd_browser.ts"]
7["maplibre.ts"]
8["reader_fetch.ts"]
A["decompress.ts"]
B["reader_file.ts"]
C["reader_http.ts"]
D["interfaces.ts"]
E["reader.ts"]
end
9["index.ts"]
end
1-->3
1-->5
1-->4
1-->7
1-->8
3-->4
5-->6
9-->3
9-->A
9-->4
9-->B
9-->C

class 0,2 subgraphs;
classDef subgraphs fill-opacity:0.1, fill:#888, color:#888, stroke:#888;
```

# License

[Unlicense](./LICENSE)
