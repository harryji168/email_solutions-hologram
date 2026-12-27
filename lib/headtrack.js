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
    this.stage = '未開始'; this.err = ''; this.delegate = ''; this.fps = 0; this.faceNow = false; this.eyes = null; this.brightness = -1; this._n = 0; this._t = performance.now();
  }
  async start() {
    try { await this._start(); } catch (e) { this.stage = '失敗'; this.err = (e && (e.name ? e.name + ': ' : '') + (e.message || e)) || String(e); throw e; }
  }
  async _start() {
    this.stage = '開啟鏡頭中';
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
    const v = this.video = document.createElement('video');
    v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.srcObject = stream; this.stream = stream;
    // Chrome on Android may not give a video that is off the page any frames (they come out black), so keep it on the page, tiny and nearly invisible
    Object.assign(v.style, { position: 'fixed', right: '0', top: '0', width: '2px', height: '2px', opacity: '0.01', pointerEvents: 'none', zIndex: '-1' });
    document.body.appendChild(v);
    await v.play();
    this.stage = '載入人臉模型中';
    const files = await FilesetResolver.forVisionTasks(WASM);
    const opts = d => ({ baseOptions: { modelAssetPath: MODEL, delegate: d }, runningMode: 'VIDEO', numFaces: 1 });
    try { this.lm = await FaceLandmarker.createFromOptions(files, opts('GPU')); this.delegate = 'GPU'; }
    catch (e) { this.lm = await FaceLandmarker.createFromOptions(files, opts('CPU')); this.delegate = 'CPU'; }
    this.stage = '追蹤中'; this.running = true; this.loop();
  }
  loop() {
    if (!this.running) return;
    const v = this.video, now = performance.now();
    if (v.readyState >= 2 && v.videoWidth) {
      let r = {};
      try { r = this.lm.detectForVideo(v, now); } catch (e) { this.err = '偵測錯誤: ' + (e.message || e); }
      const f = r.faceLandmarks && r.faceLandmarks[0];
      this.faceNow = !!f; this.eyes = f && f.length > 473 ? [f[468], f[473]] : null;
      if (!this._bt || now - this._bt > 500) { this._bt = now;
        const c = this._bc || (this._bc = Object.assign(document.createElement('canvas'), { width: 32, height: 24 })), g = c.getContext('2d', { willReadFrequently: true });
        try { g.drawImage(v, 0, 0, 32, 24); const d = g.getImageData(0, 0, 32, 24).data; let sum = 0;
          for (let i = 0; i < d.length; i += 4) sum += d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
          this.brightness = Math.round(sum / (d.length / 4) / 2.55); } catch (e) {} }
      this._n++; if (now - this._t > 1000) { this.fps = this._n * 1000 / (now - this._t); this._n = 0; this._t = now; }
      if (f && f.length > 473) {
        const vw = v.videoWidth, vh = v.videoHeight, L = f[468], R = f[473];          // iris centres
        const d = Math.hypot((L.x - R.x) * vw, (L.y - R.y) * vh);
        const foc = (Math.max(vw, vh) / 2) / Math.tan(this.fov * Math.PI / 360);   // fov is across the camera's long side, whichever way the phone is held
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
  stop() { this.running = false; this.ok = false; if (this.stream) this.stream.getTracks().forEach(t => t.stop()); if (this.video) this.video.remove(); }
}

// On-screen diagnostics: what the tracker is doing, a small camera preview with your eyes marked,
// and any extra lines the page adds (for example the viewing position it draws from).
export function showDiagnostics(getTracker, extra) {
  const box = document.createElement('div');
  Object.assign(box.style, { position: 'fixed', left: '8px', top: '8px', zIndex: 9, background: 'rgba(0,0,0,.78)', color: '#bff', font: '12px/1.45 ui-monospace,monospace',
    padding: '8px 10px', borderRadius: '8px', maxWidth: '62vw', whiteSpace: 'pre-wrap', pointerEvents: 'none' });
  const cv = document.createElement('canvas'); cv.width = 160; cv.height = 120; Object.assign(cv.style, { display: 'block', position: 'static', inset: 'auto', width: '160px', height: '120px', marginTop: '6px', borderRadius: '4px', background: '#222', pointerEvents: 'none' });   // the pages style every canvas full-screen
  const txt = document.createElement('div'), close = document.createElement('div');
  close.textContent = '點這裏隱藏診斷'; Object.assign(close.style, { color: '#ffd47a', marginTop: '4px', pointerEvents: 'auto', padding: '6px 0' });
  box.append(txt, cv, close); document.body.appendChild(box);
  close.onclick = () => { box.remove(); clearInterval(timer); };
  const g = cv.getContext('2d');
  let lastTouch = '還沒有';
  addEventListener('pointerdown', e => { const t = e.target; lastTouch = (t.tagName || '?') + (t.id ? '#' + t.id : '') + ' (' + e.pointerType + ' ' + Math.round(e.clientX) + ',' + Math.round(e.clientY) + ')'; }, true);
  const timer = setInterval(() => {
    const t = getTracker(), L = [];
    L.push('程式：' + (window.HeadTrackerError ? '載入失敗 ' + window.HeadTrackerError : window.HeadTracker ? '已載入' : '載入中…'));
    if (!t) L.push('追蹤：未開啟（按「鏡頭追蹤」）');
    else {
      L.push('狀態：' + t.stage + (t.delegate ? '（' + t.delegate + '）' : ''));
      const v = t.video; L.push('鏡頭：' + (v && v.videoWidth ? v.videoWidth + '×' + v.videoHeight : '沒有畫面'));
      L.push('偵測：每秒 ' + t.fps.toFixed(1) + ' 次 · 人臉 ' + (t.faceNow ? '有' : '沒有'));
      if (t.raw) L.push(`頭（原始）：左右 ${t.raw.x.toFixed(0)} 上下 ${t.raw.y.toFixed(0)} 距離 ${t.raw.z.toFixed(0)} mm`);
      const P = t.pose; if (P) L.push(`頭（定中心後）：左右 ${P.x.toFixed(0)} 上下 ${P.y.toFixed(0)} mm · 已定中心 ${t.calibrated ? '是' : '否'}`);
      L.push('在用追蹤：' + (t.ok ? '是' : '否'));
      if (t.err) L.push('錯誤：' + t.err);
      if (v && v.videoWidth) {         // preview, mirrored like a selfie so it moves the way you do
        const sc = Math.min(160 / v.videoWidth, 120 / v.videoHeight), w = v.videoWidth * sc, h = v.videoHeight * sc, ox = (160 - w) / 2, oy = (120 - h) / 2;
        g.fillStyle = '#222'; g.fillRect(0, 0, 160, 120);
        g.save(); g.translate(160, 0); g.scale(-1, 1); g.drawImage(v, 160 - ox - w, oy, w, h); g.restore();
        if (t.eyes) { g.fillStyle = '#0f0'; for (const e of t.eyes) { g.beginPath(); g.arc(ox + (1 - e.x) * w, oy + e.y * h, 3, 0, 7); g.fill(); } }
        if (t.brightness >= 0) L.push('鏡頭亮度：' + t.brightness + '%' + (t.brightness < 3 ? '（幾乎全黑：房間太暗，或瀏覽器沒有給畫面）' : t.brightness < 15 ? '（太暗：開燈，或按「補光」）' : ''));
      }
    }
    L.push('最後觸摸：' + lastTouch);
    if (extra) L.push(...extra());
    txt.textContent = L.join('\n');
  }, 200);
  return box;
}
