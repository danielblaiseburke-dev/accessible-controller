// Web Bluetooth link to the Pico 2 W dongle (Chrome on Android).
export const SERVICE = '7a1c0001-5f3b-4c2e-9d41-0b6a7c3e2f10';
export const DATA = '7a1c0002-5f3b-4c2e-9d41-0b6a7c3e2f10';
export const ECHO = '7a1c0003-5f3b-4c2e-9d41-0b6a7c3e2f10';
export const VERSION = '7a1c0004-5f3b-4c2e-9d41-0b6a7c3e2f10';

export class Dongle {
  constructor(onStatus = () => {}, onRtt = () => {}) {
    this.onStatus = onStatus;
    this.onRtt = onRtt;
    this.char = null;
    this.busy = false;
    this.pending = null;
    this.sentAt = new Map();
    this.rtts = [];
  }

  get connected() { return !!this.char; }

  async connect() {
    if (!navigator.bluetooth) throw new Error('This browser has no Bluetooth. Use Chrome on Android.');
    this.device = await navigator.bluetooth.requestDevice({
      filters: [{ services: [SERVICE] }, { namePrefix: 'AVC' }],
      optionalServices: [SERVICE],
    });
    this.device.addEventListener('gattserverdisconnected', () => this.lost());
    await this.open();
  }

  async open() {
    this.onStatus('connecting…');
    const server = await this.device.gatt.connect();
    const svc = await server.getPrimaryService(SERVICE);
    this.char = await svc.getCharacteristic(DATA);
    try {
      const v = await svc.getCharacteristic(VERSION);
      this.version = new TextDecoder().decode(await v.readValue());
    } catch { this.version = '?'; }
    try {
      const echo = await svc.getCharacteristic(ECHO);
      echo.addEventListener('characteristicvaluechanged', (e) => this.echo(e.target.value.getUint8(0)));
      await echo.startNotifications();
    } catch { /* round-trip timing is optional */ }
    this.onStatus(`connected (firmware ${this.version})`);
  }

  lost() {
    this.char = null;
    this.onStatus('disconnected, retrying…');
    // The dongle lets go of everything by itself; try to come back.
    setTimeout(() => this.open().catch(() => this.lost()), 1000);
  }

  echo(seq) {
    const t0 = this.sentAt.get(seq);
    if (t0 === undefined) return;
    this.sentAt.delete(seq);
    const last = performance.now() - t0;
    this.rtts.push(last);
    if (this.rtts.length > 50) this.rtts.shift();
    const sorted = [...this.rtts].sort((a, b) => a - b);
    this.onRtt({ median: sorted[Math.floor(sorted.length / 2)], max: sorted[sorted.length - 1], last, seq });
  }

  /** Sends the newest report; if one is in flight, only the latest waiting one goes next. */
  send(report) {
    if (!this.char) return;
    this.pending = report;
    if (!this.busy) this.flush();
  }

  async flush() {
    this.busy = true;
    while (this.pending && this.char) {
      const r = this.pending;
      this.pending = null;
      this.sentAt.set(r[7], performance.now());
      try {
        await this.char.writeValueWithoutResponse(r);
      } catch (e) {
        this.onStatus(`send failed: ${e.message}`);
        break;
      }
    }
    this.busy = false;
  }
}
