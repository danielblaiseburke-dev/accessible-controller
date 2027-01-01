// The little loader every disc starts with, ours: it copies the program (main.dol) from the disc into memory.
// A Wii disc counts places in fours, hence >> 2.
typedef unsigned u32;
static u32 step, dol, head[64] __attribute__((aligned(32))), boot[280] __attribute__((aligned(32)));
static void init(void *report) { (void)report; step = 0; }
static int load(u32 *to, u32 *size, u32 *from) {
  if (step == 0) { *to = (u32)boot; *size = 0x440; *from = 0; step++; return 1; }
  if (step == 1) { dol = boot[0x420 / 4]; *to = (u32)head; *size = 0x100; *from = dol; step++; return 1; }
  for (; step < 20; step++) { u32 i = step - 2, size_ = head[36 + i]; if (!size_) continue; *to = head[18 + i]; *size = (size_ + 31) & ~31u; *from = dol + (head[i] >> 2); step++; return 1; }
  return 0;
}
static u32 close(void) { return head[56]; }
__attribute__((section(".first"))) void entry(u32 *a, u32 *b, u32 *c) { *a = (u32)init; *b = (u32)load; *c = (u32)close; }
