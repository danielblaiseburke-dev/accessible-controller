// Two flat squares drawn by the graphics chip, each with a picture (texture) of its own: left red, right blue. test/wii-packs.test.cjs
// swaps them with a texture pack, which the engine only does for a game from a disc, so build.sh puts this on one of our own.
#include <gccore.h>
#include <malloc.h>
#include <string.h>

static u8 fifo[256 * 1024] ATTRIBUTE_ALIGN(32), red[64 * 64 * 4] ATTRIBUTE_ALIGN(32), blue[64 * 64 * 4] ATTRIBUTE_ALIGN(32);
static void paint(u8 *to, u8 r, u8 g, u8 b) {      // RGBA8: blocks of 4 by 4, first alpha and red, then green and blue
  for (int i = 0; i < 64 * 64 * 4; i += 64) for (int j = 0; j < 32; j += 2) { to[i + j] = 255; to[i + j + 1] = r; to[i + j + 32] = g; to[i + j + 33] = b; }
  DCFlushRange(to, 64 * 64 * 4);
}
static void square(u8 *picture, int x) {
  GXTexObj t;
  GX_InitTexObj(&t, picture, 64, 64, GX_TF_RGBA8, GX_CLAMP, GX_CLAMP, GX_FALSE);
  GX_LoadTexObj(&t, GX_TEXMAP0);
  GX_Begin(GX_QUADS, GX_VTXFMT0, 4);
  GX_Position2f32(x, 100); GX_TexCoord2f32(0, 0); GX_Position2f32(x + 200, 100); GX_TexCoord2f32(1, 0);
  GX_Position2f32(x + 200, 300); GX_TexCoord2f32(1, 1); GX_Position2f32(x, 300); GX_TexCoord2f32(0, 1);
  GX_End();
}

int main(void) {
  VIDEO_Init();
  GXRModeObj *mode = VIDEO_GetPreferredMode(NULL);
  void *fb[2] = { MEM_K0_TO_K1(SYS_AllocateFramebuffer(mode)), MEM_K0_TO_K1(SYS_AllocateFramebuffer(mode)) };
  VIDEO_Configure(mode); VIDEO_SetNextFramebuffer(fb[0]); VIDEO_SetBlack(FALSE); VIDEO_Flush(); VIDEO_WaitVSync();
  GX_Init(MEM_K0_TO_K1(fifo), sizeof fifo);
  GX_SetCopyClear((GXColor){ 40, 40, 40, 255 }, GX_MAX_Z24);
  GX_SetViewport(0, 0, mode->fbWidth, mode->efbHeight, 0, 1); GX_SetScissor(0, 0, mode->fbWidth, mode->efbHeight);
  GX_SetDispCopyYScale((f32)mode->xfbHeight / mode->efbHeight); GX_SetDispCopySrc(0, 0, mode->fbWidth, mode->efbHeight);
  GX_SetDispCopyDst(mode->fbWidth, mode->xfbHeight); GX_SetCopyFilter(mode->aa, mode->sample_pattern, GX_FALSE, mode->vfilter);
  GX_SetPixelFmt(GX_PF_RGB8_Z24, GX_ZC_LINEAR); GX_SetCullMode(GX_CULL_NONE); GX_SetZMode(GX_FALSE, GX_ALWAYS, GX_FALSE);
  GX_ClearVtxDesc(); GX_SetVtxDesc(GX_VA_POS, GX_DIRECT); GX_SetVtxDesc(GX_VA_TEX0, GX_DIRECT);
  GX_SetVtxAttrFmt(GX_VTXFMT0, GX_VA_POS, GX_POS_XY, GX_F32, 0); GX_SetVtxAttrFmt(GX_VTXFMT0, GX_VA_TEX0, GX_TEX_ST, GX_F32, 0);
  GX_SetNumChans(0); GX_SetNumTexGens(1); GX_SetTexCoordGen(GX_TEXCOORD0, GX_TG_MTX2x4, GX_TG_TEX0, GX_IDENTITY);
  GX_SetNumTevStages(1); GX_SetTevOp(GX_TEVSTAGE0, GX_REPLACE); GX_SetTevOrder(GX_TEVSTAGE0, GX_TEXCOORD0, GX_TEXMAP0, GX_COLORNULL);
  Mtx44 p; guOrtho(p, 0, 480, 0, 640, 0, 10); GX_LoadProjectionMtx(p, GX_ORTHOGRAPHIC);
  Mtx m; guMtxIdentity(m); guMtxTransApply(m, m, 0, 0, -5); GX_LoadPosMtxImm(m, GX_PNMTX0);
  paint(red, 220, 20, 20); paint(blue, 20, 20, 220);
  GX_InvalidateTexAll();
  for (int n = 1;; n ^= 1) {
    square(red, 80); square(blue, 360);
    GX_DrawDone(); GX_CopyDisp(fb[n], GX_TRUE); GX_DrawDone();
    VIDEO_SetNextFramebuffer(fb[n]); VIDEO_Flush(); VIDEO_WaitVSync();
  }
}
