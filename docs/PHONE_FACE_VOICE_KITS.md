# Face and voice kits for the phone app (30 Dec 2026)

Ready-made, open-source pieces for the AR face scanner and the voice set-up, and which to use.

## Face tracking

| Kit | Points | Runs on | Licence | Fit |
| --- | --- | --- | --- | --- |
| MediaPipe Face Landmarker (Google) | 478 3D points, 52 expression scores, head pose matrix | Android, iPhone, web, live on the phone's GPU | Apache 2.0 | Use this |
| ARCore Augmented Faces (Google) | 468-point mesh | Android | Apache 2.0 SDK | Same mesh as MediaPipe, fewer outputs |
| ARKit face tracking (Apple) | 1,220-vertex mesh, 52 expression scores | iPhone with a TrueDepth camera | Apple's own, not open source | Best for the iPhone 15 later |
| OpenFace 2.0 (CMU) | 68 points plus action units | Desktop | Academic only; commercial use needs a licence | No |
| 3DDFA_V2 | Dense 3D face from a morphable model | Desktop, research | Code MIT, but the Basel Face Model it relies on is non-commercial | No |

Recommendation: MediaPipe Face Landmarker. It has the most tracking points of the kits that run live
on an Android phone and allow commercial use, it already drives Stage 2 and the Flip 8 test build, and
its 52 expression scores are what the face controls read. The scanner draws its mesh (the first 468 of
its 478 points; the other 10 are the irises). On iPhone, ARKit's 1,220-vertex mesh is denser and can
come later.

## Voice

- Recognition: Vosk (Apache 2.0), as in the Flip 8 test build. Offline, and its grammar mode limits it
  to the app's small word set, which raises accuracy.
- Noise and speech detection, for the "too much background noise" tip: Silero VAD (MIT), through the
  android-vad library (MIT), which also offers WebRTC VAD.
- The microphone bars: drawn by the app from the microphone's own level, so no extra library.

## Tips the app gives

- Face: closer or further (face width in the picture), more light, face the phone.
- Voice: louder or softer (level while speaking), too much background noise (level before speaking).
The thresholds are in voice_helper/web/phone/phone.js (faceTip, voiceTip) and still need tuning on
the real phone.
