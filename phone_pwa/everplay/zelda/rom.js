// Recognises the player's own Ocarina of Time file by its header. The engine checks the whole file afterwards.
const VERSIONS = {
  0x09465ac3: 'GC_NMQ_PAL_F', 0x1d4136f3: 'GC_MQ_PAL_F', 0x871e1c92: 'GC_NMQ_D', 0x917d18f6: 'GC_MQ_D', 0xb044b569: 'N64_PAL_10',
  0xb2055fbd: 'N64_PAL_11', 0xf3dd35ba: 'GC_NMQ_NTSC_U', 0xf611f4ba: 'GC_NMQ_NTSC_J', 0xf7f52db8: 'GC_NMQ_NTSC_J_CE',
  0xf034001a: 'GC_MQ_NTSC_U', 0xf43b45ba: 'GC_MQ_NTSC_J', 0xec7011b7: 'N64_NTSC_10', 0xd43da81f: 'N64_NTSC_11', 0x693ba2ae: 'N64_NTSC_12',
};
const MB = 1024 * 1024;

export function readRom(rom) {
  const first = rom[0] << 8 | rom[1];
  if (first === 0x377a || first === 0x5261 || first === 0x1f8b) throw new Error('That file is packed. Open it in My Files, extract it, then choose the file inside.');
  // Three byte orders exist (.z64, .v64, .n64). Put the last two into the first.
  if (first === 0x3780) for (let i = 0; i + 1 < rom.length; i += 2) [rom[i], rom[i + 1]] = [rom[i + 1], rom[i]];
  else if (first === 0x4012) for (let i = 0; i + 3 < rom.length; i += 4) [rom[i], rom[i + 1], rom[i + 2], rom[i + 3]] = [rom[i + 3], rom[i + 2], rom[i + 1], rom[i]];
  else if (first !== 0x8037) throw new Error('That isn’t a Nintendo 64 game file.');
  if (![32, 54, 64].includes(rom.length / MB)) throw new Error('That file isn’t whole, or it isn’t Ocarina of Time.');
  const version = VERSIONS[new DataView(rom.buffer).getUint32(16)];
  if (!version) throw new Error('That is a Nintendo 64 game, but not a version of Ocarina of Time that works here.');
  return { rom, version };
}
