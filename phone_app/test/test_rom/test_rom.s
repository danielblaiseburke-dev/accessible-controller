@ A tiny Game Boy Advance program of our own, used in place of a real game for tests.
@ It contains no game data. Each frame it:
@   - counts frames at 0x02000000, keeps the marker 0xC0FFEE42 at 0x02000004,
@   - copies the buttons (KEYINPUT, 0 = held) to 0x02000008,
@   - fills the screen blue, or green while A is held, with one red pixel top left
@     (redrawn only when the colour changes, so the frame counter keeps pace).
.arm
.text
.org 0
_start: b main
.org 0xB2
.byte 0x96
.org 0xC0
main:
    mov r0, #0x04000000
    ldr r1, =0x0403
    strh r1, [r0]
    ldr r4, =0x02000000
    ldr r1, =0xC0FFEE42
    str r1, [r4, #4]
    mov r5, #0
    mov r9, #0              @ colour on screen now (0 = none yet)
loop:
w1: ldrh r1, [r0, #6]
    cmp r1, #160
    bne w1
    add r5, r5, #1
    str r5, [r4]
    ldr r2, =0x04000130
    ldrh r3, [r2]
    strh r3, [r4, #8]
    tst r3, #1
    ldreq r6, =0x03E0
    ldrne r6, =0x7C00
    orr r6, r6, r6, lsl #16
    cmp r6, r9              @ only redraw when the colour changes
    beq w2
    mov r9, r6
    mov r7, #0x06000000
    ldr r8, =38400
f:  str r6, [r7], #4
    subs r8, r8, #2
    bgt f
    mov r7, #0x06000000
    mov r1, #0x1F
    strh r1, [r7]
w2: ldrh r1, [r0, #6]
    cmp r1, #160
    beq w2
    b loop
.ltorg
