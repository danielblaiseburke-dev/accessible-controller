// MediaPipe Face Landmarker in the browser: 52 face expression scores + head angles per frame.
import { matrixToAngles } from './gestures.js';

const VISION = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

export class FaceTracker {
  constructor(video, onFrame, onStatus = () => {}) {
    this.video = video;
    this.onFrame = onFrame;
    this.onStatus = onStatus;
    this.running = false;
    this.fps = 0;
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
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 60 } },
      audio: false,
    });
    this.video.srcObject = stream;
    await this.video.play();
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
      this.fps = this.fps * 0.9 + (this.lastT ? 1000 / (now - this.lastT) : 0) * 0.1;
      this.lastT = now;
      if (res.faceBlendshapes?.length && res.facialTransformationMatrixes?.length) {
        const values = {};
        for (const c of res.faceBlendshapes[0].categories) values[c.categoryName] = c.score;
        const [yaw, pitch, roll] = matrixToAngles(res.facialTransformationMatrixes[0].data);
        this.onFrame({ t: now / 1000, values, yaw, pitch, roll, ms: performance.now() - now });
      } else {
        this.onFrame(null);
      }
    }
    if (this.video.requestVideoFrameCallback) this.video.requestVideoFrameCallback(() => this.loop());
    else requestAnimationFrame(() => this.loop());
  }

  stop() {
    this.running = false;
    this.video.srcObject?.getTracks().forEach((t) => t.stop());
  }
}
