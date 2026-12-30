// Thin wrapper so main.c never includes TinyUSB and btstack together
// (both define HID types with the same names).
#ifndef AVC_USB_OUT_H
#define AVC_USB_OUT_H

#include <stdbool.h>
#include <stdint.h>

void usb_out_init(void);
void usb_out_task(void);
bool usb_out_ready(void);
bool usb_out_send(const uint8_t *report, uint16_t len);
// The number (byte 7) of the last report the console has read.
uint8_t usb_out_taken(void);
// AVC_STATUS_PLUGGED and AVC_STATUS_ASLEEP.
uint8_t usb_out_flags(void);

#endif
