// The front camera and the face model. Each look is one frame: { t, yaw, pitch, roll, values, light, box } or { none: true }.
let worker;           // stays loaded between screens
const load = () => (worker ??= new Promise((ok, no) => {
  const w = new Worker('/play/looker.js');
  w.onerror = (e) => no(new Error(e.message || 'the face program did not load'));
  w.onmessage = ({ data }) => (data.error ? no(new Error(data.error)) : ok(w));
  w.postMessage({});
}).catch((e) => { worker = null; throw e; }));

export class Eye {
  /** on: { frame(f, ms), status(text) } */
  constructor(on) {
    this.on = on; this.run = 0; this.points = false;
    this.video = Object.assign(document.createElement('video'), { muted: true, playsInline: true });
    this.video.setAttribute('aria-hidden', 'true');
    this.hide();
  }
  /** Shows the camera in this part of the page, as in a mirror. */
  show(x, y, w, h) { this.video.style.cssText = `position:fixed;z-index:940;pointer-events:none;left:${x}px;top:${y}px;width:${w}px;height:${h}px;object-fit:cover;border-radius:50%;transform:scaleX(-1)`; }
  /** Almost nothing of it: with no picture on the page at all, Chrome stops the camera's pictures. */
  hide() { this.video.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none'; }

  async start() {
    if (this.wanted) return;
    this.wanted = true;
    const mine = ++this.run;
    try {
      this.on.status('starting');
      if (!this.video.isConnected) document.body.append(this.video);
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } } });
      if (mine !== this.run) { stream.getTracks().forEach((t) => t.stop()); return; }
      this.stream = stream;
      stream.getTracks()[0].onended = () => { if (mine === this.run) { this.stop(); this.on.status('error: the camera stopped'); } };
      this.video.srcObject = stream;
      await this.video.play();
      const w = await load();
      if (mine !== this.run) return;
      this.busy = false;
      w.onmessage = ({ data }) => {
        this.busy = false;
        if (mine !== this.run) return;
        if (data.error) this.on.status(`error: ${data.error}`); else this.on.frame(data.frame, data.ms);
        this.look(w, mine);              // straight on, without waiting for the next game frame
      };
      this.on.status('watching');
      const loop = () => { if (mine !== this.run) return; this.look(w, mine); requestAnimationFrame(loop); };
      loop();
    } catch (e) {
      if (mine !== this.run) return;
      this.stop();
      this.on.status(`error: ${e.name === 'NotAllowedError' ? 'the camera isn’t allowed' : e.message}`);
    }
  }
  /** Sends the newest camera picture, unless the model is still busy with the last one. Never waits. */
  look(w, mine) {
    if (this.busy || this.video.currentTime === this.last || !this.video.videoWidth) return;
    this.busy = true; this.last = this.video.currentTime;
    createImageBitmap(this.video).then((picture) => {
      if (mine !== this.run) { picture.close(); return; }
      w.postMessage({ picture, now: performance.now(), points: this.points }, [picture]);
    }, () => { this.busy = false; });
  }
  stop() {
    this.wanted = false; this.run++;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null; this.video.srcObject = null;
    this.hide();
  }
}
