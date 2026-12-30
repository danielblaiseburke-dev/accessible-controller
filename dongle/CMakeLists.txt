# Accessible controller dongle: Raspberry Pi Pico 2 W.
# Bluetooth Low Energy in (from the phone app), Switch-compatible USB controller out.
cmake_minimum_required(VERSION 3.13)

set(PICO_BOARD pico2_w CACHE STRING "Board type")
include(pico_sdk_import.cmake)

project(avc_dongle C CXX ASM)
set(CMAKE_C_STANDARD 11)
pico_sdk_init()

add_executable(avc_dongle
    src/main.c
    src/usb_descriptors.c
    src/report.c
    src/queue.c
    src/usb_out.c
)

target_include_directories(avc_dongle PRIVATE ${CMAKE_CURRENT_LIST_DIR}/src)

target_link_libraries(avc_dongle
    pico_stdlib
    pico_btstack_ble
    pico_btstack_cyw43
    pico_cyw43_arch_none
    tinyusb_device
    tinyusb_board
)

pico_btstack_make_gatt_header(avc_dongle PRIVATE "${CMAKE_CURRENT_LIST_DIR}/src/avc_dongle.gatt")

# USB is the controller, so debug text goes to UART0 (GP0/GP1) only.
pico_enable_stdio_usb(avc_dongle 0)
pico_enable_stdio_uart(avc_dongle 1)

pico_set_program_name(avc_dongle "Accessible Controller Dongle")
pico_set_program_version(avc_dongle "0.2.0")
pico_add_extra_outputs(avc_dongle)
