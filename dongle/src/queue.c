#include "queue.h"

#include <string.h>

static bool same_buttons(const uint8_t *a, const uint8_t *b) { return memcmp(a, b, 3) == 0; }

static uint8_t *at(avc_queue_t *q, uint8_t i) { return q->wait[(q->head + i) % AVC_QUEUE_LEN]; }

void avc_queue_init(avc_queue_t *q, uint32_t now) {
    memset(q, 0, sizeof *q);
    avc_report_neutral(q->out);
    q->heard_ms = now;
}

void avc_queue_push(avc_queue_t *q, const uint8_t r[AVC_REPORT_LEN], uint32_t now) {
    q->heard_ms = now;
    q->silent = false;
    if (q->count > 0 && same_buttons(at(q, q->count - 1), r)) {
        memcpy(at(q, q->count - 1), r, AVC_REPORT_LEN);     // only the sticks moved: the newest is enough
        return;
    }
    if (q->count == AVC_QUEUE_LEN) {
        // Full: the last one gives way, so what the phone holds now still wins in the end.
        q->dropped++;
        q->count--;
    }
    memcpy(at(q, q->count), r, AVC_REPORT_LEN);
    q->count++;
}

void avc_queue_release(avc_queue_t *q) {
    q->count = 0;
    q->holding = false;
    uint8_t seq = q->out[7];
    avc_report_neutral(q->out);
    q->out[7] = seq;                // this isn't an answer to anything the phone sent
}

const uint8_t *avc_queue_now(avc_queue_t *q, uint32_t now) {
    // Signed: a report can arrive just after the caller looked at the clock.
    if ((int32_t)(now - q->heard_ms) > AVC_FAILSAFE_MS) {
        if (!q->silent) avc_queue_release(q);
        q->silent = true;
        return q->out;
    }
    while (q->count > 0) {
        bool buttons = !same_buttons(at(q, 0), q->out);
        if (buttons && q->holding && (int32_t)(now - q->button_ms) < AVC_HOLD_MS) break;
        memcpy(q->out, at(q, 0), AVC_REPORT_LEN);
        q->head = (uint8_t)((q->head + 1) % AVC_QUEUE_LEN);
        q->count--;
        if (buttons) {
            q->button_ms = now;
            q->holding = true;
        }
    }
    return q->out;
}
