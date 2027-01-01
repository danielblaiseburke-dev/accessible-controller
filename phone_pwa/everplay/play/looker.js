// MediaPipe's face model on a thread of its own: one look takes longer than two game frames, so it must never hold up the game.
// Answers each picture with what the Android app's Eye gives: head angles, the 52 movements, the points and the light.
let lm, angles, small, looks = 0, light = 128;

function brightness(picture) {
  small ??= new OffscreenCanvas(32, 24).getContext('2d', { willReadFrequently: true });
  small.drawImage(picture, 0, 0, 32, 24);
  const d = small.getImageData(0, 0, 32, 24).data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += .299 * d[i] + .587 * d[i + 1] + .114 * d[i + 2];
  return sum / (d.length / 4);
}

self.onmessage = async ({ data }) => {
  if (data.picture) {
    const { picture, now, points } = data, t = performance.now();
    try {
      if (looks++ % 10 === 0) light = brightness(picture);
      const r = lm.detectForVideo(picture, now), p = r.faceLandmarks?.[0], m = r.facialTransformationMatrixes?.[0]?.data, shapes = r.faceBlendshapes?.[0]?.categories;
      if (!p || !m || !shapes) { self.postMessage({ frame: { none: true, light: Math.round(light) }, ms: performance.now() - t }); return; }
      const [yaw, pitch, roll] = angles(m), values = {};
      for (const c of shapes) values[c.categoryName] = c.score;
      let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
      for (const q of p) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
      const frame = { t: now / 1000, yaw, pitch, roll, values, light: Math.round(light), box: { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) } };
      if (points) { frame.pts = p.slice(0, 468).flatMap((q) => [q.x, q.y, q.z]); frame.aspect = picture.width / picture.height; }
      self.postMessage({ frame, ms: performance.now() - t });
    } catch (e) { self.postMessage({ error: e.message }); } finally { picture.close(); }
    return;
  }
  try {
    ({ angles } = await import('/play/core.js'));          // not a module worker: MediaPipe loads its engine the old way
    const { FaceLandmarker, FilesetResolver } = await import('/face/vision_bundle.mjs');
    const files = await FilesetResolver.forVisionTasks('/face/wasm');
    const make = (delegate) => FaceLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: '/face/face_landmarker.task', delegate }, runningMode: 'VIDEO', numFaces: 1, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true });
    let how = 'graphics chip';
    try { lm = await make('GPU'); } catch { lm = await make('CPU'); how = 'processor'; }
    self.postMessage({ how });
  } catch (e) { self.postMessage({ error: e.message }); }
};
