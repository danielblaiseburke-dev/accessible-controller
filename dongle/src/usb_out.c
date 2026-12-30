#include "usb_out.h"

#include "report.h"
#include "tusb.h"

static uint8_t taken;

void usb_out_init(void) { tusb_init(); }
void usb_out_task(void) { tud_task(); }
bool usb_out_ready(void) { return tud_hid_ready(); }
bool usb_out_send(const uint8_t *report, uint16_t len) { return tud_hid_report(0, report, len); }
uint8_t usb_out_taken(void) { return taken; }
uint8_t usb_out_flags(void) {
    return (uint8_t)((tud_mounted() ? AVC_STATUS_PLUGGED : 0) | (tud_suspended() ? AVC_STATUS_ASLEEP : 0));
}

// Called from tud_task() once the console has collected a report.
void tud_hid_report_complete_cb(uint8_t instance, uint8_t const *report, uint16_t len) {
    (void)instance;
    if (len >= AVC_REPORT_LEN) taken = report[7];
}
