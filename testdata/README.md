# Test data

## `island.versatiles`

A real-world v02 container (Brotli-compressed `mvt` tiles, zoom 8-14) used for most tests.

## `dummy-zstd.versatiles`

A minimal v02 container with `precompression = 3` (Zstandard), used to test zstd support.
The tiles are not real vector tiles — each one contains the plain text `tile {z}/{x}/{y}`,
which keeps the fixture at a few hundred bytes and makes assertions readable.

Regenerate with [versatiles-rs](https://github.com/versatiles-org/versatiles-rs):

```bash
mkdir -p tiles/{0/0,1/0,1/1}
for f in 0/0/0 1/0/0 1/0/1 1/1/0 1/1/1; do printf 'tile %s' "$f" > "tiles/$f.pbf"; done
versatiles convert -c zstd tiles dummy-zstd.versatiles
rm -r tiles
```

## `dummy-raster.versatiles`

A minimal v02 container with uncompressed `png` tiles in a single color (`#c02040`), zoom 0-1, used
to test raster tiles in the browser.

Regenerate with [ImageMagick](https://imagemagick.org) and versatiles-rs:

```bash
mkdir -p tiles/{0/0,1/0,1/1}
for f in 0/0/0 1/0/0 1/0/1 1/1/0 1/1/1; do magick -size 256x256 xc:'#c02040' "tiles/$f.png"; done
echo '{"attribution":"test data","tile_size":256}' > tiles/tiles.json
versatiles convert tiles dummy-raster.versatiles
rm -r tiles
```
