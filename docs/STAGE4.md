# Stage 4: playing on the Switch

The phone listens and watches the player's face. It sends the buttons over Bluetooth to a Raspberry Pi
Pico 2 W in the Switch's dock, which the Switch sees as a wired controller. Stage 4 is done when Echoes
of Wisdom is playable with the phone and the dongle only.

**State, 30 December 2026: prepared, never tried on real hardware.** Our notes don't show that the Pico has been bought, and no
app with this in it has been built yet (Daniel: all app changes first, then one build).

## What is ready

| Piece | Where |
|---|---|
| Dongle firmware 0.2.0 | `dongle/`. Built and tested by `.github/workflows/dongle.yml` |
| Everplay's buttons as the Switch's | `android/core/.../SwitchPad.java` |
| What is sent and when, what is wrong, how long it takes | `android/core/.../DongleLink.java` |
| Bluetooth on the phone | `android/app/.../Dongle.java` |
| The play screen, plain for now | `android/app/.../SwitchActivity.java` |
| Words and face movements for Echoes of Wisdom | `android/app/src/main/assets/switch_games.json` |

The home page has no way in yet: that is part of the page design done elsewhere. It needs one call,
`Native.play("echoes")`.

New in firmware 0.2.0, compared with the December prototype:

- A quick press isn't lost when Bluetooth delivers the press and its release together. Each change of a
  button waits its turn and stays at least 40 ms.
- It no longer lets go of everything for a moment when a report arrives just as it checks for silence.
- It tells the phone which button the Switch has really read.

## The log

Every command is followed until the Switch has read the button:

```
#13 sound, loudness 0.31, room 0.02
#13 guess 'a' +250ms
#13.1 map 'a' -> tap A, on a first guess +300ms
#13.1 button A down +301ms
#13.1 dongle got A down +318ms
#13.1 switch read A down +326ms
#13 word 'a' +900ms
```

If it stops on the way, the log says where: `dongle never got A down` or `switch never read A down`. What the
game then does can't be followed, because the Switch doesn't tell. That would take a camera or a capture
card pointed at the picture. Every ten seconds the log also gives the time to the dongle and to the Switch.

## Echoes of Wisdom

Buttons from [Game8's list](https://game8.co/games/Zelda-Echoes-of-Wisdom/archives/472948).

| Say | Button | Does |
|---|---|---|
| up, down, left, right, walk | left stick | walk until "stop" |
| a, action, talk | A | talk, pick up, dive |
| b, jump | B | jump, swim up |
| echo, attack | Y | call the chosen echo; sword, as a swordfighter |
| bind | X | bind |
| learn | ZR | learn an echo, or let go of what is bound |
| spin | R | spin |
| target, shield | ZL, held | lock on, or shield as a swordfighter, until "stop" |
| sword | d-pad up | become a swordfighter and back |
| choose | d-pad right, held | the row of echoes, until "stop" |
| helper | d-pad left, held | the row of automatons, until "stop" |
| start, menu | + | pause menu |
| map | − | map |
| home | Home | only when said on its own |

As in Ocarina of Time, the head moves the right stick, the camera (Daniel's main chat, 30 December: the head
steers one stick, and in 3D games that is the right one). Walking is by voice, or with the head while the lips
are puckered.

To check in the game: + and − (not in that list), how the row of echoes is moved through while it is open,
and whether "echo" and "attack" are heard as well as the words already tuned.

## The first test, in this order

1. Switch: System Settings, Controllers and Sensors, **Pro Controller Wired Communication** on.
2. Put `avc_dongle.uf2` on the Pico (steps in [SWITCH_PROTOTYPE.md](SWITCH_PROTOTYPE.md)) and plug it into the dock.
   Its light blinks slowly.
3. Open the Switch screen in Everplay and allow **Nearby devices**. The light stays on and the screen says
   "Playing on the Switch". If not, it says what is wrong.
4. Say "a" on the Switch's home screen. Then send the log.
5. Pass: the Switch reads a button less than 30 ms after the phone sent it (middle value), and the link
   holds for an hour. If not: a wire from the phone to the dongle instead of Bluetooth.

A Switch update can stop controllers like this one from working. Keep automatic updates off until it is tested.
