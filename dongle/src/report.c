#include "report.h"

#include <string.h>

void avc_report_neutral(uint8_t out[AVC_REPORT_LEN]) {
    memset(out, 0, AVC_REPORT_LEN);
    out[2] = AVC_HAT_CENTER;
    out[3] = out[4] = out[5] = out[6] = AVC_STICK_CENTER;
}

bool avc_report_accept(const uint8_t *in, uint16_t len, uint8_t out[AVC_REPORT_LEN]) {
    if (in == NULL || len < AVC_REPORT_LEN) return false;
    if (in[2] > AVC_HAT_CENTER) return false;
    if (in[1] & 0xC0) return false;  // only 14 buttons exist
    memcpy(out, in, AVC_REPORT_LEN);
    return true;
}
