#include "usb_out.h"

#include "tusb.h"

void usb_out_init(void) { tusb_init(); }
void usb_out_task(void) { tud_task(); }
bool usb_out_ready(void) { return tud_hid_ready(); }
bool usb_out_send(const uint8_t *report, uint16_t len) { return tud_hid_report(0, report, len); }
