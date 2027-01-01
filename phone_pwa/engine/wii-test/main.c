// A tiny Wii program to check Everplay's Wii controls with: no game, all ours. Every held button lights its square in the top row, the
// white square is where the Wii Remote points, and the red square walks with the Nunchuk's stick and the D-pad and stays where it was left
// (so a save that worked shows). Build: build.sh, next to this.
#include <gccore.h>
#include <wiiuse/wpad.h>

enum { GREY = 0x40804080, GREEN = 0x90369022, WHITE = 0xEB80EB80, RED = 0x515A51F0, BLACK = 0x10801080 };
static u32 *fb[2];
static GXRModeObj *mode;
static void box(u32 *to, int x, int y, int size, u32 colour) {
  for (int j = y < 0 ? 0 : y; j < y + size && j < mode->xfbHeight; j++)
    for (int i = x < 0 ? 0 : x; i < x + size && i < 640; i += 2) to[(j * mode->fbWidth + i) / 2] = colour;
}

int main(void) {
  static const u32 KEYS[] = { WPAD_BUTTON_A, WPAD_BUTTON_B, WPAD_BUTTON_1, WPAD_BUTTON_2, WPAD_BUTTON_MINUS, WPAD_BUTTON_PLUS, WPAD_BUTTON_HOME,
    WPAD_BUTTON_UP, WPAD_BUTTON_DOWN, WPAD_BUTTON_LEFT, WPAD_BUTTON_RIGHT, WPAD_NUNCHUK_BUTTON_C, WPAD_NUNCHUK_BUTTON_Z };
  VIDEO_Init();
  WPAD_Init();
  mode = VIDEO_GetPreferredMode(NULL);
  for (int i = 0; i < 2; i++) fb[i] = MEM_K0_TO_K1(SYS_AllocateFramebuffer(mode));
  VIDEO_Configure(mode);
  VIDEO_SetBlack(FALSE);
  WPAD_SetDataFormat(WPAD_CHAN_0, WPAD_FMT_BTNS);
  WPAD_SetVRes(WPAD_CHAN_0, 640, 480);
  int x = 312, y = 300, begun = 0;
  for (int n = 0;; n ^= 1) {
    if (++begun == 180) WPAD_SetDataFormat(WPAD_CHAN_0, WPAD_FMT_BTNS_ACC_IR);      // asked sooner, libogc misses the Nunchuk
    WPAD_ScanPads();
    u32 held = WPAD_ButtonsHeld(WPAD_CHAN_0);
    WPADData *d = WPAD_Data(WPAD_CHAN_0);
    int dx = !!(held & WPAD_BUTTON_RIGHT) - !!(held & WPAD_BUTTON_LEFT), dy = !!(held & WPAD_BUTTON_DOWN) - !!(held & WPAD_BUTTON_UP);
    if (d->exp.type == WPAD_EXP_NUNCHUK) {
      int sx = d->exp.nunchuk.js.pos.x - d->exp.nunchuk.js.center.x, sy = d->exp.nunchuk.js.pos.y - d->exp.nunchuk.js.center.y;
      if (sx > 40) dx = 1; if (sx < -40) dx = -1; if (sy > 40) dy = -1; if (sy < -40) dy = 1;
    }
    x += dx * 2; y += dy * 2;
    if (x < 0) x = 0; if (x > 616) x = 616; if (y < 80) y = 80; if (y > 440) y = 440;
    u32 *to = fb[n];
    box(to, 0, 0, 640, BLACK);
    for (int i = 0; i < 13; i++) box(to, 16 + i * 46, 24, 32, held & KEYS[i] ? GREEN : GREY);
    box(to, x, y, 24, RED);
    if (d->ir.valid) box(to, ((int)d->ir.x - 8) & ~1, (int)d->ir.y - 8, 16, WHITE);
    DCFlushRange(to, VIDEO_GetFrameBufferSize(mode));
    VIDEO_SetNextFramebuffer(to);
    VIDEO_Flush();
    VIDEO_WaitVSync();
  }
}
