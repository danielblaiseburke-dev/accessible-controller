// Plays the game's sound as it is made. When the game gets ahead, the oldest sound goes, so it never lags behind the picture.
registerProcessor('sound', class extends AudioWorkletProcessor {
  constructor() {
    super();
    this.size = 1 << 15; this.l = new Float32Array(this.size); this.r = new Float32Array(this.size);
    this.in = this.out = 0; this.going = false;
    this.port.onmessage = ({ data }) => {
      if (!data) { this.in = this.out = 0; this.going = false; return; }
      for (let i = 0; i < data.length; i += 2) { const k = this.in++ & this.size - 1; this.l[k] = data[i] / 32768; this.r[k] = data[i + 1] / 32768; }
      if (this.in - this.out > sampleRate * .15) this.out = this.in - Math.floor(sampleRate * .05);
    };
  }
  process(_, [out]) {
    const n = out[0].length;
    if (!this.going) this.going = this.in - this.out >= sampleRate * .04;       // a little in hand first, against crackling
    if (this.going && this.in - this.out < n) this.going = false;
    if (this.going) for (let i = 0; i < n; i++) { const k = this.out++ & this.size - 1; out[0][i] = this.l[k]; (out[1] || out[0])[i] = this.r[k]; }
    return true;
  }
});
