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
  face: {
    head: { mode: 'stick', stick: 'L', deadzoneDeg: 5, rangeDeg: 15, smoothing: 0.5, invertX: false, invertY: false, dpadLevel: 0.6 },
    gestures: {
      smile_left: { signal: 'mouthSmileLeft', button: 'A', mode: 'tap', minMs: 0, prompt: 'Pull the LEFT corner of your mouth up (half smile)' },
      smile_right: { signal: 'mouthSmileRight', button: 'B', mode: 'tap', minMs: 0, prompt: 'Pull the RIGHT corner of your mouth up (half smile)' },
      brows_up: { signal: 'browInnerUp', button: 'X', mode: 'tap', minMs: 150, prompt: 'Raise your eyebrows' },
      pucker: { signal: 'mouthPucker', button: 'Y', mode: 'tap', minMs: 150, prompt: 'Pucker your lips (like a kiss)' },
    },
    talkMuteMs: 600,
    lostFaceMs: 300,
  },
};

export const clone = (o) => JSON.parse(JSON.stringify(o));
