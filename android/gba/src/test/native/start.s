.arm
.section .start,"ax"
.global _start
_start:
  b go
  .space 156, 1
  .ascii "EVERPLAYTEST"
  .ascii "EVPT"
  .ascii "00"
  .byte 0x96
  .space 13
go:
  ldr sp, =0x3007F00
  ldr r0, =main
  bx r0
.pool
