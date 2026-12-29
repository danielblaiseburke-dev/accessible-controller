// Default controls for Switch Zelda games. Same ideas as config/default.toml and
// config/face.toml on the PC; edit in the app's Settings and they are saved per player.

export const DEFAULT_CONFIG = {
  voice: {
    lang: 'en-US',
    tapMs: 120,
    // Spoken word -> button. Buttons: A B X Y L R ZL ZR PLUS MINUS HOME CAPTURE LSTICK RSTICK DPAD_UP/DOWN/LEFT/RIGHT
    buttons: {
      up: 'DPAD_UP', down: 'DPAD_DOWN', left: 'DPAD_LEFT', right: 'DPAD_RIGHT',
      a: 'A', b: 'B', x: 'X', y: 'Y', l: 'L', r: 'R', zl: 'ZL', zr: 'ZR',
      plus: 'PLUS', minus: 'MINUS', home: 'HOME', capture: 'CAPTURE',
      // Zelda words (Tears of the Kingdom defaults)
      jump: 'X', attack: 'Y', shield: 'ZL', aim: 'ZR', interact: 'A', cancel: 'B',
      menu: 'PLUS', map: 'MINUS', ability: 'L', camera: 'RSTICK', crouch: 'LSTICK',
    },
    // Ways speech recognition tends to spell short words.
    aliases: {
      hey: 'a', eh: 'a', ay: 'a', okay: 'a', yes: 'a', be: 'b', bee: 'b', no: 'b', back: 'b',
      ex: 'x', why: 'y', start: 'plus', select: 'minus', pause: 'menu',
    },
    // "go up" pushes the left stick up and keeps walking until a stop word.
    hold: { word: 'go', stopWords: ['stop', 'halt'], stick: 'L' },
    pauseWords: ['freeze'],
    resumeWords: ['unfreeze'],
  },
  // 3D games (same as the PC app's FACE_3D): the head walks with the left stick, tilting turns
  // the camera, raised eyebrows held = look around with the head, a pucker re-centres the head.
  // Jump, attack and the rest stay on voice ("jump", "attack").
  face: {
    head: { mode: 'stick', stick: 'L', deadzoneDeg: 5, rangeDeg: 14, smoothing: 0.5, curve: 1.5,
      roll: 'camera', rollDeadzoneDeg: 6, rollRangeDeg: 14, invertX: false, invertY: false, dpadLevel: 0.6 },
    gestures: {
      smile_left: { signal: 'mouthSmileLeft', button: 'A', mode: 'tap', minMs: 80, prompt: 'Pull the LEFT corner of your mouth up (half smile)' },
      smile_right: { signal: 'mouthSmileRight', button: 'B', mode: 'tap', minMs: 80, prompt: 'Pull the RIGHT corner of your mouth up (half smile)' },
      brows_up: { signal: 'browInnerUp', button: 'HEAD_LOOK', mode: 'hold', minMs: 150, prompt: 'Raise your eyebrows and hold' },
      pucker: { signal: 'mouthPucker', button: 'HEAD_CENTER', mode: 'tap', minMs: 250, prompt: 'Pucker your lips (like a kiss)' },
    },
    talkMuteMs: 600,
    lostFaceMs: 300,
  },
};

export const clone = (o) => JSON.parse(JSON.stringify(o));
