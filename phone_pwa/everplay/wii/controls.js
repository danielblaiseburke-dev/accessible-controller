// The words and face controls a Wii game starts with, until it has its own: the same kind of entry as in the Android app's controls.json.
// `controller` is how the Wii Remote is held, `names` what its player calls the buttons. Everplay's pad has Xbox names.
const SAME = { home: 'GUIDE', plus: 'START', minus: 'BACK', shake: 'RIGHT_SHOULDER' };
const gestures = { smile_left: { button: 'A', mode: 'tap', minMs: 80 }, smile_right: { button: 'B', mode: 'hold', minMs: 80 } };
const center = { brows_up: { button: 'HEAD_CENTER', mode: 'tap', minMs: 300 } };

export const WII = {
  // Remote and Nunchuk: the head points the Remote at the screen, and walks while the lips are puckered.
  nunchuk: {
    name: 'Wii game', controller: 'wiimote-nunchuk', alone: ['home'],
    words: { ...SAME, up: 'LSTICK_UP', down: 'LSTICK_DOWN', left: 'LSTICK_LEFT', right: 'LSTICK_RIGHT', walk: 'LSTICK_UP', a: 'A', b: 'B', one: 'X', two: 'Y', see: 'LEFT_SHOULDER', target: 'LEFT_TRIGGER', north: 'DPAD_UP', south: 'DPAD_DOWN', west: 'DPAD_LEFT', east: 'DPAD_RIGHT' },
    names: { X: '1', Y: '2', LEFT_SHOULDER: 'C', LEFT_TRIGGER: 'Z', RIGHT_SHOULDER: 'Shake', RIGHT_TRIGGER: 'Shake Nunchuk', BACK: '−', START: '+', GUIDE: 'Home' },
    face: { head: { mode: 'camera', deadzoneDeg: 1, rangeDeg: 14, smoothing: 0.6, curve: 1, roll: 'off' }, gestures: { ...gestures, ...center, pucker: { button: 'HEAD_LOOK', mode: 'hold', minMs: 150 } } },
  },
  // The Remote held sideways, as in New Super Mario Bros. Wii: 2 jumps, 1 runs.
  sideways: {
    name: 'Wii game', controller: 'wiimote-sideways', alone: ['home'],
    words: { ...SAME, up: 'DPAD_UP', down: 'DPAD_DOWN', left: 'DPAD_LEFT', right: 'DPAD_RIGHT', two: 'A', jump: 'A', one: 'B', run: 'B', a: 'X', b: 'Y' },
    modes: {}, names: { A: '2', B: '1', X: 'A', Y: 'B', RIGHT_SHOULDER: 'Shake', BACK: '−', START: '+', GUIDE: 'Home' },
    face: { head: { mode: 'dpad', deadzoneDeg: 5, rangeDeg: 14, smoothing: 0.5, curve: 1 }, gestures: { ...gestures, ...center } },
  },
};
