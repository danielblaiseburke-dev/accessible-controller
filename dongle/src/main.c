// Accessible controller dongle for Raspberry Pi Pico 2 W.
//
// The phone app connects over Bluetooth Low Energy and writes 8-byte controller
// reports (see report.h). The dongle forwards the latest one over USB to the
// Switch as a wired controller. Safety: if the phone goes quiet for 500 ms or
// disconnects, everything is released.
//
// LED: slow blink = waiting for the phone, solid = phone connected.
#include <stdio.h>
#include <string.h>

#include "btstack.h"
#include "pico/btstack_cyw43.h"
#include "pico/cyw43_arch.h"
#include "pico/stdlib.h"
#include "pico/sync.h"

#include "avc_dongle.h"  // generated from avc_dongle.gatt
#include "report.h"
#include "usb_out.h"

#define FAILSAFE_MS 500
#define USB_REFRESH_MS 8  // resend at least this often, like a real pad

#define DATA_HANDLE ATT_CHARACTERISTIC_7a1c0002_5f3b_4c2e_9d41_0b6a7c3e2f10_01_VALUE_HANDLE
#define ECHO_HANDLE ATT_CHARACTERISTIC_7a1c0003_5f3b_4c2e_9d41_0b6a7c3e2f10_01_VALUE_HANDLE
#define ECHO_CCC_HANDLE ATT_CHARACTERISTIC_7a1c0003_5f3b_4c2e_9d41_0b6a7c3e2f10_01_CLIENT_CONFIGURATION_HANDLE

// Shared between the Bluetooth callbacks and the USB loop.
static critical_section_t report_lock;
static uint8_t latest[AVC_REPORT_LEN];
static volatile uint32_t last_rx_ms;
static volatile bool connected;

// Bluetooth-side state (only touched in Bluetooth callbacks).
static hci_con_handle_t con_handle = HCI_CON_HANDLE_INVALID;
static bool echo_enabled;
static uint8_t echo_seq;
static btstack_packet_callback_registration_t hci_cb;

static const uint8_t adv_data[] = {
    0x02, BLUETOOTH_DATA_TYPE_FLAGS, 0x06,
    // 128-bit service UUID 7a1c0001-5f3b-4c2e-9d41-0b6a7c3e2f10, little endian
    0x11, BLUETOOTH_DATA_TYPE_COMPLETE_LIST_OF_128_BIT_SERVICE_CLASS_UUIDS,
    0x10, 0x2f, 0x3e, 0x7c, 0x6a, 0x0b, 0x41, 0x9d, 0x2e, 0x4c, 0x3b, 0x5f, 0x01, 0x00, 0x1c, 0x7a,
};
static const uint8_t scan_resp[] = {
    0x0b, BLUETOOTH_DATA_TYPE_COMPLETE_LOCAL_NAME, 'A', 'V', 'C', ' ', 'D', 'o', 'n', 'g', 'l', 'e',
};

static void set_latest(const uint8_t *r) {
    critical_section_enter_blocking(&report_lock);
    memcpy(latest, r, AVC_REPORT_LEN);
    last_rx_ms = to_ms_since_boot(get_absolute_time());
    critical_section_exit(&report_lock);
}

static void release_all(void) {
    uint8_t n[AVC_REPORT_LEN];
    avc_report_neutral(n);
    set_latest(n);
}

static void packet_handler(uint8_t packet_type, uint16_t channel, uint8_t *packet, uint16_t size) {
    (void)channel; (void)size;
    if (packet_type != HCI_EVENT_PACKET) return;
    switch (hci_event_packet_get_type(packet)) {
    case BTSTACK_EVENT_STATE: {
        if (btstack_event_state_get_state(packet) != HCI_STATE_WORKING) return;
        bd_addr_t null_addr = {0};
        // 20-30 ms advertising so the phone finds us quickly.
        gap_advertisements_set_params(0x20, 0x30, 0, 0, null_addr, 0x07, 0x00);
        gap_advertisements_set_data(sizeof(adv_data), (uint8_t *)adv_data);
        gap_scan_response_set_data(sizeof(scan_resp), (uint8_t *)scan_resp);
        gap_advertisements_enable(1);
        printf("Advertising as AVC Dongle\n");
        break;
    }
    case ATT_EVENT_CONNECTED:
        con_handle = att_event_connected_get_handle(packet);
        connected = true;
        // Ask for the shortest interval (7.5-15 ms); the phone decides.
        gap_request_connection_parameter_update(con_handle, 6, 12, 0, 200);
        printf("Phone connected\n");
        break;
    case HCI_EVENT_DISCONNECTION_COMPLETE:
        con_handle = HCI_CON_HANDLE_INVALID;
        echo_enabled = false;
        connected = false;
        release_all();
        printf("Phone disconnected, released all\n");
        break;
    case ATT_EVENT_CAN_SEND_NOW:
        if (echo_enabled && con_handle != HCI_CON_HANDLE_INVALID) {
            att_server_notify(con_handle, ECHO_HANDLE, &echo_seq, 1);
        }
        break;
    default:
        break;
    }
}

static uint16_t att_read_cb(hci_con_handle_t handle, uint16_t att_handle, uint16_t offset,
                            uint8_t *buffer, uint16_t buffer_size) {
    (void)handle;
    if (att_handle == ECHO_HANDLE) {
        return att_read_callback_handle_blob(&echo_seq, 1, offset, buffer, buffer_size);
    }
    return 0;
}

static int att_write_cb(hci_con_handle_t handle, uint16_t att_handle, uint16_t mode, uint16_t offset,
                        uint8_t *buffer, uint16_t buffer_size) {
    (void)mode; (void)offset;
    if (att_handle == DATA_HANDLE) {
        uint8_t r[AVC_REPORT_LEN];
        if (!avc_report_accept(buffer, buffer_size, r)) return ATT_ERROR_INVALID_ATTRIBUTE_VALUE_LENGTH;
        set_latest(r);
        echo_seq = r[7];
        if (echo_enabled) att_server_request_can_send_now_event(handle);
        return 0;
    }
    if (att_handle == ECHO_CCC_HANDLE) {
        echo_enabled = little_endian_read_16(buffer, 0) == GATT_CLIENT_CHARACTERISTICS_CONFIGURATION_NOTIFICATION;
        return 0;
    }
    return 0;
}

int main(void) {
    stdio_init_all();
    critical_section_init(&report_lock);
    avc_report_neutral(latest);

    // USB first, so the Switch sees a controller straight away.
    usb_out_init();

    if (cyw43_arch_init()) {
        printf("cyw43 init failed\n");
        return 1;
    }
    l2cap_init();
    sm_init();
    sm_set_io_capabilities(IO_CAPABILITY_NO_INPUT_NO_OUTPUT);
    att_server_init(profile_data, att_read_cb, att_write_cb);
    hci_cb.callback = &packet_handler;
    hci_add_event_handler(&hci_cb);
    att_server_register_packet_handler(packet_handler);
    hci_power_control(HCI_POWER_ON);

    uint8_t sent[AVC_REPORT_LEN];
    avc_report_neutral(sent);
    uint32_t last_send = 0;
    uint32_t last_led = 0;
    bool led = false;

    while (true) {
        usb_out_task();
        uint32_t now = to_ms_since_boot(get_absolute_time());

        uint8_t cur[AVC_REPORT_LEN];
        critical_section_enter_blocking(&report_lock);
        memcpy(cur, latest, AVC_REPORT_LEN);
        uint32_t rx = last_rx_ms;
        critical_section_exit(&report_lock);

        // Failsafe: phone silent too long -> let go of everything.
        if (now - rx > FAILSAFE_MS) avc_report_neutral(cur);

        bool changed = memcmp(cur, sent, 7) != 0;  // byte 7 is the sequence number
        if (usb_out_ready() && (changed || now - last_send >= USB_REFRESH_MS)) {
            if (usb_out_send(cur, AVC_REPORT_LEN)) {
                memcpy(sent, cur, AVC_REPORT_LEN);
                last_send = now;
            }
        }

        if (connected) {
            if (!led) { cyw43_arch_gpio_put(CYW43_WL_GPIO_LED_PIN, 1); led = true; }
        } else if (now - last_led >= 500) {
            led = !led;
            cyw43_arch_gpio_put(CYW43_WL_GPIO_LED_PIN, led);
            last_led = now;
        }
    }
}
