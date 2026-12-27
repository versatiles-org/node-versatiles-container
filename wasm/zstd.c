// The interface between JavaScript and the Zstandard decoder, see ../src/lib/zstd_browser.ts.
// It decompresses one buffer at a time: put the data into `input(size)`, call `decompress(size)`,
// copy the result from `output()`, and call `release()`.
#include <stdlib.h>
#include <zstd.h>

#define EXPORT(name) __attribute__((export_name(#name))) name

// The first size of the output if the data doesn't state one, or states a large one, which may
// be wrong. The output grows when it is full.
#define FIRST_CAPACITY (1 << 20)

static void *in = NULL;
static void *out = NULL;

void EXPORT(release)(void) {
	free(in);
	free(out);
	in = out = NULL;
}

// Returns where to put the data, or NULL if there is not enough memory.
void *EXPORT(input)(size_t size) {
	release();
	return in = malloc(size);
}

void *EXPORT(output)(void) {
	return out;
}

// Returns the size of the output, or -1 if the data is damaged, incomplete or too large.
// Streams, because the simple function of Zstandard needs to know the size of the output.
int EXPORT(decompress)(size_t size) {
	unsigned long long stated = ZSTD_getFrameContentSize(in, size);
	size_t capacity = stated > 0 && stated < FIRST_CAPACITY ? (size_t)stated : FIRST_CAPACITY;
	size_t length = 0;
	size_t rest = 1; // 0 at the end of a frame

	ZSTD_DCtx *context = ZSTD_createDCtx();
	out = malloc(capacity);
	if (!context || !out) goto failed;

	ZSTD_inBuffer source = {in, size, 0};
	while (rest != 0 || source.pos < size) {
		if (length == capacity) {
			void *larger = realloc(out, capacity *= 2);
			if (!larger) goto failed;
			out = larger;
		}
		ZSTD_outBuffer target = {out, capacity, length};
		size_t consumed = source.pos;
		rest = ZSTD_decompressStream(context, &target, &source);
		if (ZSTD_isError(rest)) goto failed;
		if (target.pos == length && source.pos == consumed) goto failed; // incomplete
		length = target.pos;
	}
	ZSTD_freeDCtx(context);
	return (int)length;

failed:
	ZSTD_freeDCtx(context);
	return -1;
}
