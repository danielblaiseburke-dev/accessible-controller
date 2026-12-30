// What to show the Switch next. Kept apart from Bluetooth and USB so it can be tested on any computer
// (dongle/tests/queue_test.c).
//
// Bluetooth can hold two reports back and deliver them together. If only the newest one counted, a
// quick press and its release would cancel out and the game would never see the button. So every
// change of a button waits its turn, and each stays long enough for a 30-pictures-a-second game to
// notice. Stick movements never wait: only the newest position matters.
#ifndef AVC_QUEUE_H
#define AVC_QUEUE_H

#include <stdbool.h>
#include <stdint.h>

#include "report.h"

#define AVC_QUEUE_LEN 16
#define AVC_HOLD_MS 40      // a 30 fps game looks every 33 ms
#define AVC_FAILSAFE_MS 500 // phone silent for this long: let go of everything

typedef struct {
    uint8_t wait[AVC_QUEUE_LEN][AVC_REPORT_LEN];
    uint8_t head, count;
    uint8_t out[AVC_REPORT_LEN];    // what the Switch should see now
    uint32_t button_ms;             // when the buttons in out last changed
    uint32_t heard_ms;              // when the phone last said something
    bool holding;                   // button_ms counts
    bool silent;                    // the failsafe has let go
    uint8_t dropped;                // changes lost because the queue was full (wraps)
} avc_queue_t;

void avc_queue_init(avc_queue_t *q, uint32_t now);
// A checked report from the phone.
void avc_queue_push(avc_queue_t *q, const uint8_t r[AVC_REPORT_LEN], uint32_t now);
// Lets go of everything at once and forgets what was waiting (the phone went away).
void avc_queue_release(avc_queue_t *q);
// Moves on if it is time, and returns what the Switch should see now.
const uint8_t *avc_queue_now(avc_queue_t *q, uint32_t now);

#endif
