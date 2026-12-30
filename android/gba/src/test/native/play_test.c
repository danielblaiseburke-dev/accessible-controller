#include "play.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#define CHECK(x) do { if (!(x)) { printf("FAILED line %d: %s\n", __LINE__, #x); return 1; } } while (0)

static bool lit(struct Play* p, int i) { return (playPicture(p)[50 * PLAY_W + i * 24 + 5] & 0xFFFFFF) > 0xF0F0F0; }

int main(int argc, char** argv) {
	CHECK(argc == 3);
	char save[512], state[512];
	snprintf(save, sizeof save, "%s/t.sav", argv[2]);
	snprintf(state, sizeof state, "%s/t.state", argv[2]);
	CHECK(playOpen(argv[0], save) == NULL);              // a file that isn't a game
	struct Play* p = playOpen(argv[1], save);
	CHECK(p);
	CHECK(playFps(p) > 59.7 && playFps(p) < 59.8);
	for (int f = 0; f < 10; ++f) playFrame(p, 0);
	CHECK((playPicture(p)[0] & 0xFF) > 200 && ((playPicture(p)[0] >> 16) & 0xFF) < 40);   // red comes first
	for (int i = 0; i < 10; ++i) {                       // every button reaches the game, and only that one
		playFrame(p, 1u << i); playFrame(p, 1u << i); playFrame(p, 1u << i);
		for (int j = 0; j < 10; ++j) CHECK(lit(p, j) == (i == j));
	}
	playKeysRead(p);
	playFrame(p, 1u << 5); playFrame(p, 1u << 5);
	CHECK(playKeysRead(p) == 1u << 5);                   // the game itself looked while Left was down
	CHECK(playKeysRead(p) == 0);
	for (int i = 0; i < 4; ++i) CHECK((int) playRead(p, 0x080000AC + i, 1) == "EVPT"[i]);
	CHECK(playRead(p, 0x080000AC, 2) == ('E' | 'V' << 8));
	CHECK((playRead(p, 0x06000000 + (50 * 240 + 5 * 24 + 5) * 2, 2) & 0x7FFF) == 0x7FFF);     // Left's own light, straight from its memory
	playFrame(p, 0); playFrame(p, 0);
	int16_t s[2 * 24000];
	playSound(p, s, 24000);
	size_t n = 0; int loud = 0;
	for (int f = 0; f < 60; ++f) {
		playFrame(p, 1);
		size_t got = playSound(p, s, 24000);
		for (size_t k = 0; k < got * 2; ++k) if (abs(s[k]) > loud) loud = abs(s[k]);
		n += got;
	}
	printf("sound: %zu frames in 60 pictures, loudest %d\n", n, loud);
	CHECK(n > 47800 && n < 48700);                       // one second of sound per second of play
	CHECK(loud > 500);
	CHECK(playSaveState(p, state));
	for (int f = 0; f < 5; ++f) playFrame(p, 0);
	CHECK(!lit(p, 0));
	CHECK(playLoadState(p, state));
	playFrame(p, 1);
	CHECK(lit(p, 0));
	struct timespec a, b; clock_gettime(CLOCK_MONOTONIC, &a);
	for (int f = 0; f < 600; ++f) playFrame(p, 0);
	clock_gettime(CLOCK_MONOTONIC, &b);
	printf("speed: %.0f pictures a second\n", 600 / ((b.tv_sec - a.tv_sec) + (b.tv_nsec - a.tv_nsec) / 1e9));
	playClose(p);
	FILE* f = fopen(save, "rb"); CHECK(f);
	int presses = fgetc(f); fclose(f);
	printf("saved presses: %d\n", presses);
	CHECK(((presses + 256 - 0xFF) & 0xFF) == 2 || presses == 2);   // A was pressed twice, and the save file says so
	puts("all good");
	return 0;
}
