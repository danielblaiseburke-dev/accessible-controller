// MediaPipe's face tracker on a thread of its own: one look takes longer than two game frames, so it must never hold up the game.
let lm;
self.onmessage = async ({ data }) => {
  if (data.picture) {
    const t = performance.now();
    try {
      const r = lm.detectForVideo(data.picture, data.now);
      self.postMessage({ seen: !!r.faceLandmarks?.length, ms: performance.now() - t });
    } catch (e) { self.postMessage({ error: e.message }); } finally { data.picture.close(); }
    return;
  }
  try {
    const { FaceLandmarker, FilesetResolver } = await import('/face/vision_bundle.mjs');
    const files = await FilesetResolver.forVisionTasks('/face/wasm');
    const make = (delegate) => FaceLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: '/face/face_landmarker.task', delegate }, runningMode: 'VIDEO', numFaces: 1, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true });
    let how = 'graphics chip';
    try { lm = await make('GPU'); } catch { lm = await make('CPU'); how = 'processor'; }
    self.postMessage({ how });
  } catch (e) { self.postMessage({ error: e.message }); }
};
