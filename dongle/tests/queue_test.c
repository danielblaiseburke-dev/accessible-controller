// The dongle's rules, tested on any computer:
//   cc -Wall -Wextra -Werror -Idongle/src dongle/tests/queue_test.c dongle/src/queue.c dongle/src/report.c -o /tmp/q && /tmp/q
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "queue.h"

#define CHECK(x) do { if (!(x)) { printf("line %d: %s\n", __LINE__, #x); exit(1); } } while (0)

static uint8_t seq;
static const uint8_t *rep(uint16_t buttons, uint8_t hat, uint8_t lx) {
    static uint8_t r[AVC_REPORT_LEN];
    avc_report_neutral(r);
    r[0] = buttons & 0xff; r[1] = buttons >> 8; r[2] = hat; r[3] = lx; r[7] = ++seq;
    return r;
}
static uint16_t shown(avc_queue_t *q, uint32_t now) { const uint8_t *o = avc_queue_now(q, now); return (uint16_t)(o[0] | o[1] << 8); }

int main(void) {
    avc_queue_t q;

    // A press goes out at once.
    avc_queue_init(&q, 0);
    avc_queue_push(&q, rep(AVC_BTN_A, 8, 128), 10);
    CHECK(shown(&q, 10) == AVC_BTN_A);

    // A press and its release arriving together are both seen, each for long enough.
    avc_queue_init(&q, 0);
    avc_queue_push(&q, rep(AVC_BTN_A, 8, 128), 10);
    avc_queue_push(&q, rep(0, 8, 128), 10);
    avc_queue_push(&q, rep(AVC_BTN_A, 8, 128), 10);
    avc_queue_push(&q, rep(0, 8, 128), 10);
    int presses = 0, was = 0;
    for (uint32_t t = 10; t < 300; t++) {
        int on = shown(&q, t) != 0;
        presses += on && !was;
        was = on;
        if (t == 49) CHECK(on);
        if (t == 50) CHECK(!on);
    }
    CHECK(presses == 2 && !was);

    // Sticks don't wait for a button's turn, and the newest position wins.
    avc_queue_init(&q, 0);
    avc_queue_push(&q, rep(AVC_BTN_B, 8, 128), 10);
    shown(&q, 10);
    avc_queue_push(&q, rep(AVC_BTN_B, 8, 200), 12);
    avc_queue_push(&q, rep(AVC_BTN_B, 8, 255), 12);
    CHECK(avc_queue_now(&q, 12)[3] == 255);
    CHECK(avc_queue_now(&q, 12)[7] == seq);

    // The d-pad counts as a button.
    avc_queue_push(&q, rep(AVC_BTN_B, 0, 255), 13);
    CHECK(avc_queue_now(&q, 13)[2] == 8);
    CHECK(avc_queue_now(&q, 50)[2] == 0);

    // The phone goes quiet: everything is let go, and comes back when it speaks again.
    CHECK(shown(&q, 513) == AVC_BTN_B);
    CHECK(shown(&q, 514) == 0 && avc_queue_now(&q, 514)[3] == 128);
    avc_queue_push(&q, rep(AVC_BTN_B, 8, 128), 600);
    CHECK(shown(&q, 600) == AVC_BTN_B);

    // A report that arrives just after the clock was read is not a silence.
    avc_queue_push(&q, rep(AVC_BTN_B, 8, 128), 701);
    CHECK(shown(&q, 700) == AVC_BTN_B);
    // Nor when the clock wraps around after 49 days.
    avc_queue_init(&q, 0xfffffff0u);
    avc_queue_push(&q, rep(AVC_BTN_B, 8, 128), 0xfffffff8u);
    CHECK(shown(&q, 5) == AVC_BTN_B);

    // Too much at once: some are lost and counted, but what is held at the end is right.
    avc_queue_init(&q, 0);
    for (int i = 0; i < 40; i++) avc_queue_push(&q, rep(i % 2 ? 0 : AVC_BTN_A, 8, 128), 1);
    avc_queue_push(&q, rep(AVC_BTN_X, 8, 128), 1);
    CHECK(q.dropped > 0);
    for (uint32_t t = 1; t < 1000; t += 5) { q.heard_ms = t; shown(&q, t); }
    CHECK(shown(&q, 1000) == AVC_BTN_X);

    // The phone goes away: nothing that was waiting is pressed later.
    avc_queue_push(&q, rep(AVC_BTN_A, 8, 128), 1001);
    avc_queue_release(&q);
    CHECK(shown(&q, 1002) == 0 && shown(&q, 1100) == 0);

    // Reports that can't be right are refused.
    uint8_t bad[AVC_REPORT_LEN], out[AVC_REPORT_LEN];
    avc_report_neutral(bad);
    CHECK(avc_report_accept(bad, 8, out) && !avc_report_accept(bad, 7, out));
    bad[2] = 9;
    CHECK(!avc_report_accept(bad, 8, out));

    puts("dongle rules ok");
    return 0;
}
