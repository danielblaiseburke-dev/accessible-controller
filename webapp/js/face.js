// MediaPipe Face Landmarker in the browser: 52 face expression scores + head angles per frame.
import { matrixToAngles } from './gestures.js';

const VISION = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

/** Box around the face points, 0..1 of the picture. */
export function faceBox(points) {
  let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
  for (const p of points) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
}

export class FaceTracker {
  constructor(video, onFrame, onStatus = () => {}) {
    this.video = video;
    this.onFrame = onFrame;
    this.onStatus = onStatus;
    this.running = false;
    this.fps = 0;
    this.light = 128;
    this.points = null;           // the newest face points, for the scan picture
    this.sampler = document.createElement('canvas');
    this.sampler.width = 32; this.sampler.height = 24;
    this.lastLight = 0;
  }

  /** Average brightness of the picture, a few times a second (cheap: 32x24 pixels). */
  sampleLight(now) {
    if (now - this.lastLight < 300) return;
    this.lastLight = now;
    try {
      const c = this.sampler.getContext('2d', { willReadFrequently: true });
      if (!c) return;
      c.drawImage(this.video, 0, 0, 32, 24);
      const d = c.getImageData(0, 0, 32, 24).data;
      let sum = 0;
      for (let i = 0; i < d.length; i += 4) sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      this.light = sum / (d.length / 4);
    } catch { /* keep the last value */ }
  }

  async start() {
    this.onStatus('loading face model…');
    const { FaceLandmarker, FilesetResolver } = await import(`${VISION}/vision_bundle.mjs`);
    const files = await FilesetResolver.forVisionTasks(`${VISION}/wasm`);
    const opts = (delegate) => ({
      baseOptions: { modelAssetPath: MODEL, delegate },
      runningMode: 'VIDEO',
      numFaces: 1,
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: true,
    });
    try {
      this.lm = await FaceLandmarker.createFromOptions(files, opts('GPU'));
    } catch {
      this.lm = await FaceLandmarker.createFromOptions(files, opts('CPU'));
    }
    this.onStatus('starting camera…');
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 60 } },
      audio: false,
    });
    this.video.srcObject = stream;
    await this.video.play();
    const tr = stream.getVideoTracks()[0];
    this.cameraInfo = { ...(tr?.getSettings?.() || {}), label: tr?.label || '' };
    this.running = true;
    this.onStatus('tracking');
    this.loop();
  }

  loop() {
    if (!this.running) return;
    const now = performance.now();
    if (this.video.readyState >= 2 && this.video.currentTime !== this.lastVideoTime) {
      this.lastVideoTime = this.video.currentTime;
      const res = this.lm.detectForVideo(this.video, now);
      this.sampleLight(now);
      this.fps = this.fps * 0.9 + (this.lastT ? 1000 / (now - this.lastT) : 0) * 0.1;
      this.lastT = now;
      if (res.faceBlendshapes?.length && res.facialTransformationMatrixes?.length) {
        const values = {};
        for (const c of res.faceBlendshapes[0].categories) values[c.categoryName] = c.score;
        const [yaw, pitch, roll] = matrixToAngles(res.facialTransformationMatrixes[0].data);
        const pts = res.faceLandmarks?.[0] || [];
        this.points = pts;
        this.onFrame({ t: now / 1000, values, yaw, pitch, roll, ms: performance.now() - now, box: faceBox(pts), light: this.light });
      } else {
        this.points = null;
        this.onFrame(null);
      }
    }
    if (this.video.requestVideoFrameCallback) this.video.requestVideoFrameCallback(() => this.loop());
    else requestAnimationFrame(() => this.loop());
  }

  /** Draws the face points over the picture (mirrored like the video), for the face scan. */
  drawPoints(canvas, color = '#4aa3ff') {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    const c = canvas.getContext('2d');
    if (!c) return;
    c.clearRect(0, 0, w, h);
    if (!this.points) return;
    // The video is shown with object-fit: cover; map picture coordinates the same way.
    const vw = this.video.videoWidth || 640, vh = this.video.videoHeight || 480;
    const k = Math.max(w / vw, h / vh), ox = (w - vw * k) / 2, oy = (h - vh * k) / 2;
    c.fillStyle = color;
    for (let i = 0; i < this.points.length; i += 2) {
      const p = this.points[i];
      c.fillRect(w - (ox + p.x * vw * k) - 1, oy + p.y * vh * k - 1, 2, 2);
    }
  }

  stop() {
    this.running = false;
    this.video.srcObject?.getTracks().forEach((t) => t.stop());
  }
}
