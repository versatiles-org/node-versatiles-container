# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [2.4.0] - 2026-12-27

### Features

- add IndexCache, which limits the tile indexes of several containers together ([b3d8e97](https://github.com/versatiles-org/node-versatiles-container/commit/b3d8e972677adbbc870e99cbc3e51a966c49d540))

### CI/CD

- remove the Safari badge, which also fails when no macOS runner is available ([146a9d1](https://github.com/versatiles-org/node-versatiles-container/commit/146a9d1eb8cb61742ff47dd5a22d8f3d3096b2b6))

## [2.3.0] - 2026-12-27

### Features

- decompress Zstandard in the browser with a WASM decoder ([6594de5](https://github.com/versatiles-org/node-versatiles-container/commit/6594de5f8ede0de05695fe57f129a59221f7feb3))

### Build System

- compile the official Zstandard decoder to WASM and check in CI that it is reproducible ([7ebe129](https://github.com/versatiles-org/node-versatiles-container/commit/7ebe129292b79dbe278a15b5cb31fff3645b029e))

### CI/CD

- open an issue when a new version of Zstandard is released ([a0ff825](https://github.com/versatiles-org/node-versatiles-container/commit/a0ff8258cca17805028f41b1a89ca6ff62069cd5))

## [2.2.0] - 2026-12-27

### Features

- read ranges with fetch and stop reading tiles that are no longer needed (#59) ([67840d1](https://github.com/versatiles-org/node-versatiles-container/commit/67840d192e9b347f8973a5a0cc38947d7cc53889))
- decompress in the browser, with a WASM decoder where Brotli is missing (#59) ([4884ebb](https://github.com/versatiles-org/node-versatiles-container/commit/4884ebb5fdb025067830fb3b8c2e06e2df408147))
- add an entry point for the browser with a MapLibre protocol (#59) ([1ee887a](https://github.com/versatiles-org/node-versatiles-container/commit/1ee887a5fb75df7cf9dea93aa4099388b909f9db))
- limit the memory for tile indexes with the option maxIndexMemory, 64 MB by default ([9f72732](https://github.com/versatiles-org/node-versatiles-container/commit/9f7273288adf8714c700fa8fb24c55bf7ee8024a))

### Bug Fixes

- return no tiles instead of an error for containers without tiles ([3ac27ab](https://github.com/versatiles-org/node-versatiles-container/commit/3ac27abcd081a4eea466c3982ccdad00e56e3ae7))
- **reader_file:** reject instead of returning zeros when the file has become shorter ([c89ad1b](https://github.com/versatiles-org/node-versatiles-container/commit/c89ad1b7f04ce9d8f608c3fe9418ee669033463b))
- name the order of the rows in the TileJSON of containers opened with tms (#59) ([b7a3b5c](https://github.com/versatiles-org/node-versatiles-container/commit/b7a3b5c3d6d3256fa8f433006a43a97ab530585b))
- **reader_http:** accept a content-range header without the total size ([48bc120](https://github.com/versatiles-org/node-versatiles-container/commit/48bc120c53a49f372ff12648adfaca9d22f34cd3))

### Performance Improvements

- read the header and each index only once when tiles are requested at the same time (#59) ([bc30c0f](https://github.com/versatiles-org/node-versatiles-container/commit/bc30c0f5ebb4a80fcb34d27a5abd0b910e5c0dfb))
- load tiles at the same time in Chrome by bypassing its cache (#59) ([0ae0f55](https://github.com/versatiles-org/node-versatiles-container/commit/0ae0f55e05328197cd8ce8186147763aac6a0857))

### Code Refactoring

- separate container parsing from Node (#59) ([7afb350](https://github.com/versatiles-org/node-versatiles-container/commit/7afb350870b7b91409d4330c8ab4c467d6499da2))

### Documentation

- explain how to use containers in the browser (#59) ([1912806](https://github.com/versatiles-org/node-versatiles-container/commit/1912806aacad8fc903eca2ceb0dd3deb53f58f81))
- describe the browser version, cancelling tiles and MapLibre's worker ([6fea473](https://github.com/versatiles-org/node-versatiles-container/commit/6fea473ba3a520c4a83c21eced910766e47fd7ee))

### Tests

- show containers in MapLibre in Chromium, Firefox and WebKit (#59) ([de88284](https://github.com/versatiles-org/node-versatiles-container/commit/de882844be3f50051b6e15c632b75d5dbd31b329))
- listen on 127.0.0.1 only, so that other programs can't get the requests ([87e877e](https://github.com/versatiles-org/node-versatiles-container/commit/87e877e1159a8ea971b6b645f0dac5918b4b79b8))

### Build System

- **deps:** bump versatiles-org/node-release-tool/.github/workflows/release.yml ([8fb9e30](https://github.com/versatiles-org/node-versatiles-container/commit/8fb9e30afba30876fbaad8aa05011db24b899233))
- remove the unused devDependency tsx ([953c610](https://github.com/versatiles-org/node-versatiles-container/commit/953c610dc5ce802c69898deff1b46417ac2f6145))

### CI/CD

- build the documentation on Ubuntu instead of macOS ([142a4b4](https://github.com/versatiles-org/node-versatiles-container/commit/142a4b4768c8561b8fd93b368dfca776f7a31741))
- use the release workflow 3.0.1, which requires passing CI ([68a95d7](https://github.com/versatiles-org/node-versatiles-container/commit/68a95d7a558f4872904746c7676121755c0e71e9))
- test on Node 22.15, 22, 24 and 26 and add one check for all jobs ([d3a3730](https://github.com/versatiles-org/node-versatiles-container/commit/d3a3730891696f3762bd02bca88901c514aea537))
- run the browser tests on Ubuntu and check everything on one map per browser ([4a11a23](https://github.com/versatiles-org/node-versatiles-container/commit/4a11a23a3950509e9456779d8580e61771b145fb))
- test Safari's engine on macOS if a runner is available within 5 minutes ([91d6bed](https://github.com/versatiles-org/node-versatiles-container/commit/91d6bedee6ce48e659b89a5435c1ab49773190d2))
- make the log of the Safari test easier to read ([17aea1a](https://github.com/versatiles-org/node-versatiles-container/commit/17aea1a6038076c71afaf8ce510a4588d4d5bfb8))

### Chores

- update @versatiles/release-tool to version 2.23.0 ([12e556a](https://github.com/versatiles-org/node-versatiles-container/commit/12e556af87536db3f1118288607f5557f056791e))
- add typedoc configuration file ([eaf8320](https://github.com/versatiles-org/node-versatiles-container/commit/eaf8320fb4abb3205965e56972126eab1dc92c63))
- update devDependencies to latest versions ([ba5ff0e](https://github.com/versatiles-org/node-versatiles-container/commit/ba5ff0ecd1986b3b2b73464bcb8a039a08b52694))
- add typedoc as a devDependency ([a3c9502](https://github.com/versatiles-org/node-versatiles-container/commit/a3c9502ce311cba7e55a5a1fc55d578dbd8cdbf3))
- update devDependencies to latest versions ([cdfcfe4](https://github.com/versatiles-org/node-versatiles-container/commit/cdfcfe4058b93e15f6ca85fce50a8759e4523c1e))

## [2.1.2] - 2026-11-10

### Bug Fixes

- **reader_http:** follow redirects and keep the final URL for later reads, closes #55 ([e020ec8](https://github.com/versatiles-org/node-versatiles-container/commit/e020ec8c9d4c5afbb1b02d58769747e9b6074ca1))

### Documentation

- add funding information to package.json ([91c5383](https://github.com/versatiles-org/node-versatiles-container/commit/91c5383d83165e30de7d384f64af42862a830c9a))

### CI/CD

- publish to npm from a release workflow with trusted publishing, closes #56 ([8245c1a](https://github.com/versatiles-org/node-versatiles-container/commit/8245c1a5ad06ecee9acad8cf41757e82c7d4e761))

### Chores

- update devDependencies to latest versions ([bf66d07](https://github.com/versatiles-org/node-versatiles-container/commit/bf66d07a47b95a0ba8a9d9ea9e568daa6fc56310))

## [2.1.1] - 2026-11-03

### Chores

- update dependencies to latest versions in package.json and package-lock.json ([2370633](https://github.com/versatiles-org/node-versatiles-container/commit/237063346537fcd353ed8561d9f9db36fa0abdd6))

## [2.1.0] - 2026-10-29

### Features

- enhance tile format support and improve block index validation ([0a96fde](https://github.com/versatiles-org/node-versatiles-container/commit/0a96fde425f7b8461110a6c0ec16a1e6f789346c))
- update tile format from pbf to mvt across documentation and tests ([a3db91f](https://github.com/versatiles-org/node-versatiles-container/commit/a3db91f1b332a5bfe08801b65b7203fccf16132d))

### Build System

- **deps-dev:** bump markdown-it ([b29a226](https://github.com/versatiles-org/node-versatiles-container/commit/b29a226c0a040336d6a879d4fc44fd4638835d58))

### Chores

- update devDependencies to latest versions ([cd3cca4](https://github.com/versatiles-org/node-versatiles-container/commit/cd3cca4c8886ef7f9738b4eb83fda737d0c2c0c1))

## [2.0.2] - 2026-10-12

### Chores

- update devDependencies to latest versions ([18f94dc](https://github.com/versatiles-org/node-versatiles-container/commit/18f94dcea080284500a68b6a425dcb7e1091437f))

## [2.0.1] - 2026-10-03

### Breaking Changes

- update changelog for v2.0.0 release, detailing breaking changes and new features ([eec47f9](https://github.com/versatiles-org/node-versatiles-container/commit/eec47f993894604ca2f9d22e19fc1fc76d10d9c0))

### Chores

- update dependabot configuration to ignore TypeScript major version updates ([6ea898c](https://github.com/versatiles-org/node-versatiles-container/commit/6ea898c5f347799543ca1262790aa6ce1e80fcb3))
- update devDependencies to latest versions ([c48296d](https://github.com/versatiles-org/node-versatiles-container/commit/c48296d4233933862a506011a1b5049f5c61c75b))

## [2.0.0] - 2026-08-21

This release makes the library strict about containers it cannot read correctly, adds Zstandard support, and drops the obsolete v01 format. It requires Node.js 22.15 or newer.

The headline fix is that a container the library could not actually decode used to be reported as readable, with its tile data handed back mislabelled. That now fails loudly. If `getHeader()` starts throwing on a file that "worked" in 1.x, the 1.x behaviour was returning corrupt data.

### Breaking changes

#### Node.js 22.15 or newer is required

Previously `>= 18`. Zstandard decompression uses the `node:zlib` zstd bindings, added in Node 22.15. Node 18 and 20 are both past end-of-life.

#### Containers with unknown header values are rejected (#50)

`tile_format` and `precompression` values the library did not recognise fell back to `bin` and `raw`. Reading a zstd container this way reported `tileCompression: 'raw'`, and `getTileUncompressed()` returned the **still-compressed** zstd frame — with no error raised anywhere. The failure surfaced far from its cause, usually as a protobuf parse error.

Both now throw:

```
Unsupported tile_format value 5 in v02 container header
Unsupported precompression value 7 in v02 container header
```

This is what the container spec requires: a reader must reject a reserved value, not substitute a default.

#### `versatiles_v01` containers can no longer be read

The v01 format is obsolete. Opening one throws:

```
versatiles_v01 containers are no longer supported. Convert it to v02 with: versatiles convert <input> <output>
```

`Header.version` is therefore always `'v02'`.

#### `Compression` gained a `'zstd'` member

```ts
export type Compression = 'br' | 'gzip' | 'raw' | 'zstd';
```

Exhaustive `switch` statements over this type need a `zstd` branch.

#### `decompress()` rejects unknown compression instead of passing data through

It previously resolved with the input buffer unchanged for anything it did not recognise, which is how mislabelled data reached callers unnoticed. It now rejects.

#### Deep imports are blocked

The package declares an `exports` map. `@versatiles/container` and `@versatiles/container/package.json` resolve; anything else — for example `@versatiles/container/dist/lib/decompress.js` — fails with `ERR_PACKAGE_PATH_NOT_EXPORTED`.

#### The unused `Decompressor` type was removed

It was exported from the internal interfaces module, but never used and never re-exported from the package entry point.

#### HTTP connections are pooled per container, not per process

Each reader now owns its keep-alive agent, so `close()` can release exactly the sockets that reader opened. A process creating many short-lived containers against the same host no longer shares connections between them.

### Added

#### Zstandard containers (#51)

`precompression = 3` containers — written by versatiles-rs since v3.2.0 via `versatiles convert -c zstd` — are now read and decompressed.

#### `timeout` option

```ts
new Container("https://example.org/planet.versatiles", { timeout: 30000 });
```

Idle timeout in milliseconds for HTTP(S) sources, applied while waiting for response headers and between body chunks, so a slow but progressing download is not aborted. Defaults to 10000. The HTTP reader always supported this; there was previously no way to set it through `Container`.

#### `close()` now releases HTTP connections

`Container.close()` previously only closed file descriptors and was a no-op for HTTP sources, despite documenting otherwise. It now destroys the reader's connection agent as well.

#### `OpenOptions.tms` is optional

`new Container(url, { timeout: 5000 })` type-checks. `tms` was previously a required property, so any options object had to include it.

### Fixed

- The README license badge showed MIT; the project is Unlicense.
- `getMetadata()` was documented as returning `null` and "an object". It returns a `string`, or `undefined` when the container holds no metadata.
- The file reader was documented as returning empty or short buffers past end-of-file. It throws a `RangeError`.
- The HTTP user-agent advertised an unrelated npm package.

### Internal

- Type-aware ESLint rules and `noUncheckedIndexedAccess` enabled; `target`/`lib` aligned to the Node baseline.
- CI runs on Node 22 and 24 instead of Node 20 alone.
- Test coverage raised to 96.8% of statements and 99.0% of lines, including the HTTP reader's error paths.
- Removed the dead `bin/probe.js` helper.

### Migration

1. Upgrade to Node.js 22.15 or newer.
2. Convert any v01 containers: `versatiles convert old.versatiles new.versatiles`.
3. Add a `zstd` branch to any exhaustive `switch` over `Compression`.
4. Replace deep imports into `dist/` with imports from the package entry point.
5. Expect `getHeader()` to throw for containers 1.x accepted silently — see the first breaking change above.

---

[Full commit list](https://github.com/versatiles-org/node-versatiles-container/compare/v1.5.1...v2.0.0)

## [1.5.1] - 2026-08-18

### Documentation

- expand usage examples with multiple real-world scenarios (#46) ([467a20c](https://github.com/versatiles-org/node-versatiles-container/commit/467a20c7dc617491d9962adebed9f5b17ab56eb7))

### Build System

- **deps:** bump actions/setup-node from 6 to 7 in the action group ([8f77d50](https://github.com/versatiles-org/node-versatiles-container/commit/8f77d50cc74308fd9cc5c5447a5bb349ccfb1bc7))

### Chores

- update funding information to reflect new organization details ([5cd21e1](https://github.com/versatiles-org/node-versatiles-container/commit/5cd21e12cc38731700a1eab98b6246c7e4b7007b))
- update devDependencies to latest versions ([2f44e36](https://github.com/versatiles-org/node-versatiles-container/commit/2f44e364272ea604c5a351d3bdeea305c1b1d19b))
- add security update groups for GitHub Actions and npm in dependabot configuration ([ede3d85](https://github.com/versatiles-org/node-versatiles-container/commit/ede3d85014a7b8f754de21becf9f185bc0a2b79f))
- update devDependencies to latest versions ([523e70e](https://github.com/versatiles-org/node-versatiles-container/commit/523e70efefec40ae63a4dfeb2c281b1b2d1790ed))

## [1.5.0] - 2026-07-08

### Features

- add idle timeout support to getHTTPReader function and enhance tests ([182762a](https://github.com/versatiles-org/node-versatiles-container/commit/182762a89996541ee1976e401a16413ea1754f7c))
- enhance error handling in getHTTPReader function and add corresponding tests ([b5ad8dc](https://github.com/versatiles-org/node-versatiles-container/commit/b5ad8dc4c9a17d8ef16893f7493ed89bc5845fea))
- implement close method for Container and Reader, add tests for functionality ([7f18bc6](https://github.com/versatiles-org/node-versatiles-container/commit/7f18bc67aab339a32e43d58bae5133957d4e8100))
- add validation for tile coordinates in getTile method ([b32e637](https://github.com/versatiles-org/node-versatiles-container/commit/b32e63776b700e9551cf38d1689a3f7e53b4044a))
- add error handling for truncated tile index in getTileIndex method ([5ea83c8](https://github.com/versatiles-org/node-versatiles-container/commit/5ea83c8127de2c34fc60471008e1435e4f075bc7))
- add validation for tile offsets exceeding safe integer range in getTileIndex method ([0b7b05d](https://github.com/versatiles-org/node-versatiles-container/commit/0b7b05da26cdd72c6be048850f653e44f03b1552))
- add clarification on byte offsets storage in Block interface documentation ([6168986](https://github.com/versatiles-org/node-versatiles-container/commit/616898633446dcd2a0aa4b0087e2dda4ab03c1ec))
- remove ts-node dependency from package.json ([61bc7ba](https://github.com/versatiles-org/node-versatiles-container/commit/61bc7ba116b244d2f003149a038948322224bc0b))
- remove deprecated 'c01' format from formats definition in index.ts ([5a7c533](https://github.com/versatiles-org/node-versatiles-container/commit/5a7c5338fe37135dd4d580a22884ccf0b41be9a7))
- expose getTileIndex method in TestContainer and update access modifier in Container ([b0b2bc6](https://github.com/versatiles-org/node-versatiles-container/commit/b0b2bc6c9c0fd0c41bb45765b783fa5e66995d34))
- update package.json to allow scripts for esbuild@0.28.1 ([66b62d6](https://github.com/versatiles-org/node-versatiles-container/commit/66b62d6ae731f7951a556a0809bdee4dc4400695))

### Tests

- add tests for handling non-2xx HTTP responses and invalid magic bytes ([7cd2a90](https://github.com/versatiles-org/node-versatiles-container/commit/7cd2a90b0c7f225247fd8d733ef406f23d596a95))

### Build System

- **deps-dev:** bump the npm group with 8 updates ([a03e507](https://github.com/versatiles-org/node-versatiles-container/commit/a03e50790cdf50399a98fad7f8b0e625ce821ed4))
- **deps:** bump the action group with 2 updates ([1d0c6c3](https://github.com/versatiles-org/node-versatiles-container/commit/1d0c6c343182b54b3839bdf464e671bef3d9b0c5))

### Chores

- update devDependencies to latest versions ([650114f](https://github.com/versatiles-org/node-versatiles-container/commit/650114f5fb3666208f32f83cb0bb4fd97dd0418b))
- update devDependencies to latest versions ([9a2c3ec](https://github.com/versatiles-org/node-versatiles-container/commit/9a2c3ec1cf576e6656b0dd3ebe8af7011215e8cd))

### Styles

- update code formatting ([ce25fdb](https://github.com/versatiles-org/node-versatiles-container/commit/ce25fdb9aa7d49dae2e4e34788b73fd9269c4795))

## [1.4.2] - 2026-05-15

### Bug Fixes

- add rootDir to compilerOptions in tsconfig.build.json ([254d234](https://github.com/versatiles-org/node-versatiles-container/commit/254d2342b50f63494e2592e4b26e55f9aefb042a))

### Build System

- **deps:** bump the action group with 2 updates ([46a5006](https://github.com/versatiles-org/node-versatiles-container/commit/46a5006df207b9c6a62414cf92a246396c0fed45))
- **deps:** bump actions/upload-pages-artifact in the action group ([c56c0d0](https://github.com/versatiles-org/node-versatiles-container/commit/c56c0d0ae8b6a65d764257e3d11f2315ff78abd4))

### Chores

- update devDependencies to latest versions ([f4a8970](https://github.com/versatiles-org/node-versatiles-container/commit/f4a8970d237a65266b7b79cbc899e11fe7152bf0))

## [1.4.1] - 2026-03-01

### Bug Fixes

- update README badges for NPM version, downloads, code coverage, CI status, and license

### Chores

- update devDependencies to latest versions

## [1.4.0] - 2026-02-15

### Bug Fixes

- update GitHub Actions workflow to trigger on published releases only
- add missing types entry in tsconfig.json
- change access modifier of getBlockIndex and getTileIndex methods to public

## [1.3.0] - 2026-02-14

### Features

- add Prettier configuration and integrate with ESLint

### Bug Fixes

- update homepage URL in package.json
- update GitHub Actions workflow to use setup-node and refine deployment conditions
- correct typo in comments regarding block index length
- enhance error handling in decompress function to include error message
- move protocol validation to the beginning of getHTTPReader function
- correct typo in error message for requested position validation
- enhance error handling for server response status in getHTTPReader function
- improve request timeout handling in getHTTPReader function
- update error assertion in decompress tests to use toThrow
- update check script to include format check and adjust format command quotes
- add formatting check step in CI workflow

### Build System

- **deps-dev:** bump the npm group with 6 updates
- **deps:** bump actions/checkout from 5 to 6 in the action group
- **deps:** bump actions/cache from 4 to 5 in the action group
- **deps-dev:** bump the npm group with 8 updates
- **deps-dev:** bump the npm group with 7 updates

### Chores

- remove jsr.json configuration file
- update devDependencies to latest versions

### Styles

- format code

