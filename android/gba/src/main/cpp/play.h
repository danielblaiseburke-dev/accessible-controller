// One Game Boy Advance game: load, run a frame, press buttons, save. No screen or sound here,
// so it can be tested on any computer; jni.c connects it to the phone.
#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#define PLAY_W 240
#define PLAY_H 160
#define PLAY_RATE 48000

struct Play;

struct Play* playOpen(const char* rom, const char* save);   // NULL if it isn't a game mGBA can play
void playClose(struct Play*);
void playSize(struct Play*, unsigned* w, unsigned* h);
void playFrame(struct Play*, uint32_t keys);                // keys: bit 0 A, B, Select, Start, Right, Left, Up, Down, R, L
const uint32_t* playPicture(struct Play*);                  // PLAY_W pixels a row, R G B X bytes
size_t playSound(struct Play*, int16_t* out, size_t frames);  // stereo frames at PLAY_RATE made since last asked
double playFps(struct Play*);
bool playSaveState(struct Play*, const char* path);
bool playLoadState(struct Play*, const char* path);
uint32_t playRead(struct Play*, uint32_t address, int size);  // 1, 2 or 4 bytes of the game's memory, without side effects
uint32_t playKeysRead(struct Play*);                        // buttons that were down when the game looked, since last asked
