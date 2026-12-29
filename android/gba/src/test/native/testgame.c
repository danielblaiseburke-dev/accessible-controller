// A tiny Game Boy Advance program of our own, used instead of a real game in the tests.
// It paints the screen by which buttons are down, counts frames in its save memory, and beeps on A.
typedef unsigned short u16; typedef unsigned char u8;
#define REG(a) (*(volatile u16*)(0x4000000 + (a)))
#define SCREEN ((volatile u16*)0x6000000)
static const char tag[] __attribute__((used, aligned(4))) = "SRAM_V113";
int main(void) {
	volatile u8* save = (volatile u8*)0xE000000;
	REG(0) = 0x0403;
	REG(0x84) = 0x80; REG(0x80) = 0x1177; REG(0x82) = 2;
	u16 was = 0;
	for (;;) {
		while (REG(6) >= 160) {}
		while (REG(6) < 160) {}
		u16 keys = ~REG(0x130) & 0x3FF;
		for (int i = 0; i < 10; ++i) {
			u16 c = keys & (1 << i) ? 0x7FFF : 0x000F;
			for (int y = 40; y < 60; ++y) for (int x = 0; x < 20; ++x) SCREEN[y * 240 + i * 24 + x] = c;
		}
		if ((keys & 1) && !(was & 1)) { REG(0x62) = 0xF080; REG(0x64) = 0x8600; save[0]++; }
		was = keys;
		SCREEN[0] = 0x001F;     // red, to check the colour order
	}
}
