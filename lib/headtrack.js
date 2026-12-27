// Front-camera head tracking: finds your eyes with MediaPipe Face Landmarker and reports where your head is,
// in millimetres, relative to the screen: x to your right, y up, z = distance from the screen.
// Everything runs on the phone; no picture leaves it.
import { FilesetResolver, FaceLandmarker } from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs';

const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const IPD = 63;                         // typical distance between pupils, mm

export class HeadTracker {
  constructor({ fov = 70 } = {}) {      // fov: the front camera's horizontal field of view, degrees
    this.fov = fov; this.ok = false; this.raw = null; this.cal = { x: 0, y: 0 }; this.calibrated = false;
    this.smooth = null; this.lastSeen = 0; this.running = false;
  }
  async start() {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
    const v = this.video = document.createElement('video');
    v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.srcObject = stream; this.stream = stream;
    await v.play();
    const files = await FilesetResolver.forVisionTasks(WASM);
    const opts = d => ({ baseOptions: { modelAssetPath: MODEL, delegate: d }, runningMode: 'VIDEO', numFaces: 1 });
    try { this.lm = await FaceLandmarker.createFromOptions(files, opts('GPU')); }
    catch (e) { this.lm = await FaceLandmarker.createFromOptions(files, opts('CPU')); }
    this.running = true; this.loop();
  }
  loop() {
    if (!this.running) return;
    const v = this.video, now = performance.now();
    if (v.readyState >= 2 && v.videoWidth) {
      const r = this.lm.detectForVideo(v, now), f = r.faceLandmarks && r.faceLandmarks[0];
      if (f && f.length > 473) {
        const vw = v.videoWidth, vh = v.videoHeight, L = f[468], R = f[473];          // iris centres
        const d = Math.hypot((L.x - R.x) * vw, (L.y - R.y) * vh);
        const foc = (vw / 2) / Math.tan(this.fov * Math.PI / 360);
        const z = foc * IPD / d, mx = (L.x + R.x) / 2, my = (L.y + R.y) / 2;
        // the camera picture is not mirrored: when you move to your right, your face moves left in it
        const p = { x: (0.5 - mx) * vw * z / foc, y: (0.5 - my) * vh * z / foc, z };
        const k = this.smooth ? 0.35 : 1;
        this.smooth = this.smooth ? { x: this.smooth.x + (p.x - this.smooth.x) * k, y: this.smooth.y + (p.y - this.smooth.y) * k, z: this.smooth.z + (p.z - this.smooth.z) * k } : p;
        this.raw = this.smooth; this.lastSeen = now;
        if (!this.calibrated) { this.firstSeen = this.firstSeen || now; if (now - this.firstSeen > 1200) this.centre(); }
      }
    }
    this.ok = !!this.raw && now - this.lastSeen < 600;
    (v.requestVideoFrameCallback ? v.requestVideoFrameCallback(() => this.loop()) : requestAnimationFrame(() => this.loop()));
  }
  centre() { if (this.raw) { this.cal = { x: this.raw.x, y: this.raw.y }; this.calibrated = true; } }   // call while looking straight at the screen
  get pose() { return this.raw && { x: this.raw.x - this.cal.x, y: this.raw.y - this.cal.y, z: this.raw.z }; }
  stop() { this.running = false; this.ok = false; if (this.stream) this.stream.getTracks().forEach(t => t.stop()); }
}
