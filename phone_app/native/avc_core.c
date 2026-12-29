/* The small bridge between the phone app and mGBA's Game Boy Advance core.
 *
 * Our own file, compiled together with mGBA (MPL 2.0, unchanged). It only calls mGBA's public core
 * interface. JavaScript (web) and dart:ffi (iOS/Android later) call these same functions.
 *
 *   avc_load(rom, size)     start a game from the player's own file (bytes are copied)
 *   avc_frame()             run one frame (1/60 s of game time)
 *   avc_pixels()            the picture: 240 x 160, 4 bytes a pixel (R, G, B, unused)
 *   avc_keys(mask)          which buttons are held (bit 0 A ... bit 9 L, mGBA's order)
 *   avc_read8/16/32(addr)   read the console's memory without side effects
 *   avc_audio(out, max)     take the sound made so far, stereo 16-bit
 *   avc_save / avc_save_size, avc_restore   the game's own save (battery) data
 */
#include <mgba/core/core.h>
#include <mgba/core/interface.h>
#include <mgba-util/audio-buffer.h>
#include <mgba-util/vfs.h>
#include <emscripten/emscripten.h>
#include <stdlib.h>
#include <string.h>

#define W 240
#define H 160

static struct mCore* core;
static mColor pixels[W * H];
static void* rom_copy;
static void* save_copy;

EMSCRIPTEN_KEEPALIVE int avc_load(const void* rom, int size) {
	if (core) {
		core->deinit(core);
		core = NULL;
	}
	free(rom_copy);
	rom_copy = malloc(size);
	if (!rom_copy) return 0;
	memcpy(rom_copy, rom, size);
	struct VFile* vf = VFileFromMemory(rom_copy, size);
	core = mCoreFindVF(vf);
	if (!core || !core->init(core)) {
		vf->close(vf);
		core = NULL;
		return 0;
	}
	mCoreInitConfig(core, NULL);
	core->setVideoBuffer(core, pixels, W);
	core->setAudioBufferSize(core, 2048);
	if (!core->loadROM(core, vf)) {
		core->deinit(core);
		core = NULL;
		return 0;
	}
	core->loadSave(core, VFileMemChunk(NULL, 0));   /* the save lives in memory; the app keeps a copy */
	core->reset(core);
	return 1;
}

EMSCRIPTEN_KEEPALIVE void avc_frame(void) {
	if (core) core->runFrame(core);
}

EMSCRIPTEN_KEEPALIVE void* avc_pixels(void) { return pixels; }
EMSCRIPTEN_KEEPALIVE void avc_keys(int mask) { if (core) core->setKeys(core, (uint32_t) mask); }

EMSCRIPTEN_KEEPALIVE int avc_read8(int addr) { return core ? (int) core->rawRead8(core, (uint32_t) addr, -1) : -1; }
EMSCRIPTEN_KEEPALIVE int avc_read16(int addr) { return core ? (int) core->rawRead16(core, (uint32_t) addr, -1) : -1; }
EMSCRIPTEN_KEEPALIVE int avc_read32(int addr) { return core ? (int) core->rawRead32(core, (uint32_t) addr, -1) : 0; }

EMSCRIPTEN_KEEPALIVE int avc_sample_rate(void) { return core ? (int) core->audioSampleRate(core) : 0; }

EMSCRIPTEN_KEEPALIVE int avc_audio(int16_t* out, int max_frames) {
	if (!core) return 0;
	struct mAudioBuffer* buf = core->getAudioBuffer(core);
	size_t n = mAudioBufferAvailable(buf);
	if (n > (size_t) max_frames) n = (size_t) max_frames;
	return (int) mAudioBufferRead(buf, out, n);
}

EMSCRIPTEN_KEEPALIVE int avc_save_size(void) {
	if (!core) return 0;
	free(save_copy);
	save_copy = NULL;
	return (int) core->savedataClone(core, &save_copy);
}

EMSCRIPTEN_KEEPALIVE void* avc_save(void) { return save_copy; }

EMSCRIPTEN_KEEPALIVE int avc_restore(const void* data, int size) {
	return core ? core->savedataRestore(core, data, (size_t) size, true) : 0;
}
