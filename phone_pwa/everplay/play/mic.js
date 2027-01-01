// Hands the microphone's sound over in pieces of 50 ms, as the installed app does.
registerProcessor('mic', class extends AudioWorkletProcessor {
  constructor() { super(); this.block = new Float32Array(800); this.n = 0; }
  process([[sound]]) {
    if (sound) for (const x of sound) {
      this.block[this.n++] = x * 32768;
      if (this.n === 800) { this.port.postMessage(this.block, [this.block.buffer]); this.block = new Float32Array(800); this.n = 0; }
    }
    return true;
  }
});
