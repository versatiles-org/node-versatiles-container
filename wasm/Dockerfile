# Builds zstd.wasm from the official source of Zstandard. Run it with `npm run build:wasm`.
# Every download has a fixed version and checksum, so the result is always the same.
# To update Zstandard, change its version and checksum, and build it again. The workflow
# zstd-release.yml opens an issue with both when there is a new version.
FROM debian:trixie-slim@sha256:faa19aad47c2bab02ff384beff2e98af8a452d6a089015a639b502e123d48979 AS base

FROM base AS sdk-amd64
ADD --checksum=sha256:92848e3c1e3ba924d88489232ab916af7e7ff143ae9dd5f0e437ee0ba4e88d72 \
	https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-35/wasi-sdk-35.0-x86_64-linux.tar.gz /sdk.tar.gz

FROM base AS sdk-arm64
ADD --checksum=sha256:9f80f1cf1a9fcbcd205a9ac1f0a73b3e979b1f21a91838969429a4fd6401c76d \
	https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-35/wasi-sdk-35.0-arm64-linux.tar.gz /sdk.tar.gz

FROM sdk-${TARGETARCH} AS build
ARG ZSTD_VERSION=1.6.0
ARG ZSTD_SHA256=2ba599ae2a257976278e7e71e998433a387bfd18aa7b78678229fd5d84f5e9b8
ADD --checksum=sha256:${ZSTD_SHA256} \
	https://github.com/meta/zstd/releases/download/v${ZSTD_VERSION}/zstd-${ZSTD_VERSION}.tar.gz /zstd.tar.gz
RUN mkdir /sdk /zstd \
	&& tar -xzf /sdk.tar.gz -C /sdk --strip-components 1 \
	&& tar -xzf /zstd.tar.gz -C /zstd --strip-components 1
COPY zstd.c /
# The memory is limited, so that a damaged file can't use up all of it
RUN /sdk/bin/clang --target=wasm32-wasip1 -mexec-model=reactor -O3 -flto -DNDEBUG \
	-DZSTD_STRIP_ERROR_STRINGS -DZSTD_LEGACY_SUPPORT=0 \
	-Wl,--strip-all -Wl,--max-memory=536870912 \
	-I/zstd/lib /zstd.c /zstd/lib/common/*.c /zstd/lib/decompress/*.c -o /zstd.wasm

FROM scratch
COPY --from=build --chmod=644 /zstd.wasm /
COPY --from=build --chmod=644 /zstd/LICENSE /LICENSE-zstd.txt
