// Controller report shared by the phone app, the Bluetooth link and USB.
//
// 8 bytes, exactly the USB input report of a HORI Pokken-style Switch controller,
// so the dongle copies it straight through:
//   [0..1] buttons, little endian, bit order below
//   [2]    hat (d-pad): 0 up, 1 up-right, 2 right ... 7 up-left, 8 centred
//   [3..6] left X, left Y, right X, right Y: 0..255, 128 centre, Y down = 255
//   [7]    sequence number from the phone (the Switch ignores this byte)
#ifndef AVC_REPORT_H
#define AVC_REPORT_H

#include <stdbool.h>
#include <stdint.h>

#define AVC_REPORT_LEN 8

enum {
    AVC_BTN_Y = 1 << 0, AVC_BTN_B = 1 << 1, AVC_BTN_A = 1 << 2, AVC_BTN_X = 1 << 3,
    AVC_BTN_L = 1 << 4, AVC_BTN_R = 1 << 5, AVC_BTN_ZL = 1 << 6, AVC_BTN_ZR = 1 << 7,
    AVC_BTN_MINUS = 1 << 8, AVC_BTN_PLUS = 1 << 9, AVC_BTN_LSTICK = 1 << 10, AVC_BTN_RSTICK = 1 << 11,
    AVC_BTN_HOME = 1 << 12, AVC_BTN_CAPTURE = 1 << 13,
};

#define AVC_HAT_CENTER 8
#define AVC_STICK_CENTER 128

// Nothing pressed, sticks centred.
void avc_report_neutral(uint8_t out[AVC_REPORT_LEN]);

// Checks and copies a report from the phone. Returns false (and leaves out unchanged)
// if it is too short or has an impossible hat value.
bool avc_report_accept(const uint8_t *in, uint16_t len, uint8_t out[AVC_REPORT_LEN]);

#endif
