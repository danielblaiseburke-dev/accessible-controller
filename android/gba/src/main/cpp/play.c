#include "play.h"

#include <mgba/core/config.h>
#include <mgba/core/core.h>
#include <mgba/core/log.h>
#include <mgba/core/serialize.h>
#include <mgba-util/audio-buffer.h>
#include <mgba-util/audio-resampler.h>
#include <mgba-util/vfs.h>

#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

struct Play {
	struct mCore* core;
	mColor picture[256 * 224];      // room for every size mGBA can ask for
	uint32_t shown[PLAY_W * PLAY_H];
	struct mAudioBuffer sound;
	struct mAudioResampler resampler;
	uint32_t keys, keysRead;
};

static void quiet(struct mLogger* l, int category, enum mLogLevel level, const char* format, va_list args) {
	(void) l; (void) category; (void) level; (void) format; (void) args;
}
static struct mLogger s_quiet = { .log = quiet };

static void onKeysRead(void* context) {
	struct Play* p = context;
	p->keysRead |= p->keys;
}

struct Play* playOpen(const char* rom, const char* save) {
	mLogSetDefaultLogger(&s_quiet);
	struct mCore* core = mCoreFind(rom);
	if (!core) {
		return NULL;
	}
	if (!core->init(core)) {
		return NULL;
	}
	struct Play* p = calloc(1, sizeof(*p));
	p->core = core;
	mCoreInitConfig(core, "everplay");
	struct mCoreOptions opts = { .useBios = false, .skipBios = true, .volume = 0x100, .audioBuffers = 1024 };
	mCoreConfigLoadDefaults(&core->config, &opts);
	mCoreConfigMap(&core->config, &core->opts);
	core->loadConfig(core, &core->config);
	core->setVideoBuffer(core, p->picture, 256);
	core->setAudioBufferSize(core, 1024);

	struct VFile* vf = VFileOpen(rom, O_RDONLY);
	if (!vf || !core->loadROM(core, vf)) {
		if (vf) vf->close(vf);
		mCoreConfigDeinit(&core->config);
		core->deinit(core);
		free(p);
		return NULL;
	}
	struct VFile* sv = VFileOpen(save, O_CREAT | O_RDWR);
	if (sv) {
		core->loadSave(core, sv);
	}
	struct mCoreCallbacks callbacks = { .context = p, .keysRead = onKeysRead };
	core->addCoreCallbacks(core, &callbacks);
	core->reset(core);
	mAudioBufferInit(&p->sound, PLAY_RATE / 4, 2);
	mAudioResamplerInit(&p->resampler, mINTERPOLATOR_SINC);
	mAudioResamplerSetDestination(&p->resampler, &p->sound, PLAY_RATE);
	return p;
}

void playClose(struct Play* p) {
	if (!p) return;
	p->core->unloadROM(p->core);        // writes the last of the save file
	mAudioResamplerDeinit(&p->resampler);
	mAudioBufferDeinit(&p->sound);
	mCoreConfigDeinit(&p->core->config);
	p->core->deinit(p->core);
	free(p);
}

void playSize(struct Play* p, unsigned* w, unsigned* h) {
	p->core->currentVideoSize(p->core, w, h);
	if (*w > PLAY_W) *w = PLAY_W;
	if (*h > PLAY_H) *h = PLAY_H;
}

void playFrame(struct Play* p, uint32_t keys) {
	struct mCore* c = p->core;
	p->keys = keys;
	c->setKeys(c, keys);
	c->runFrame(c);
	unsigned w, h;
	playSize(p, &w, &h);
	for (unsigned y = 0; y < h; ++y) {
		for (unsigned x = 0; x < w; ++x) {
			p->shown[y * PLAY_W + x] = p->picture[y * 256 + x] | 0xFF000000;
		}
	}
	// Fast enough sound that nobody takes (the game is paused or behind) is dropped, never queued.
	if (mAudioBufferAvailable(&p->sound) > PLAY_RATE / 8) {
		mAudioBufferClear(&p->sound);
	}
	mAudioResamplerSetSource(&p->resampler, c->getAudioBuffer(c), c->audioSampleRate(c), true);
	mAudioResamplerProcess(&p->resampler);
}

const uint32_t* playPicture(struct Play* p) { return p->shown; }

size_t playSound(struct Play* p, int16_t* out, size_t frames) {
	return mAudioBufferRead(&p->sound, out, frames);
}

double playFps(struct Play* p) {
	return (double) p->core->frequency(p->core) / p->core->frameCycles(p->core);
}

uint32_t playRead(struct Play* p, uint32_t address, int size) {
	struct mCore* c = p->core;
	return size == 1 ? c->rawRead8(c, address, -1) : size == 2 ? c->rawRead16(c, address, -1) : c->rawRead32(c, address, -1);
}

uint32_t playKeysRead(struct Play* p) {
	uint32_t k = p->keysRead;
	p->keysRead = 0;
	return k;
}

bool playSaveState(struct Play* p, const char* path) {
	// Written next to the real one and then swapped, so a dead battery can't leave half a file.
	char tmp[1024];
	if (snprintf(tmp, sizeof(tmp), "%s.new", path) >= (int) sizeof(tmp)) return false;
	struct VFile* vf = VFileOpen(tmp, O_CREAT | O_TRUNC | O_RDWR);
	if (!vf) return false;
	bool ok = mCoreSaveStateNamed(p->core, vf, SAVESTATE_SAVEDATA | SAVESTATE_RTC);
	ok = vf->close(vf) && ok;
	return ok && rename(tmp, path) == 0;
}

bool playLoadState(struct Play* p, const char* path) {
	struct VFile* vf = VFileOpen(path, O_RDONLY);
	if (!vf) return false;
	bool ok = mCoreLoadStateNamed(p->core, vf, SAVESTATE_RTC);
	vf->close(vf);
	return ok;
}
