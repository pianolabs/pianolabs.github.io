// Microphone note detection (one note at a time)
import { audioCtx, freqToMidi } from './audio.js';

function detectPitch(buf, rate) {
  const n = buf.length;
  let rms = 0;
  for (let i = 0; i < n; i++) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / n);
  if (rms < 0.012) return { freq: -1, rms };

  let r1 = 0, r2 = n - 1;
  const thr = 0.2;
  for (let i = 0; i < n / 2; i++) if (Math.abs(buf[i]) < thr) { r1 = i; break; }
  for (let i = 1; i < n / 2; i++) if (Math.abs(buf[n - i]) < thr) { r2 = n - i; break; }
  const b = buf.slice(r1, r2);
  const len = b.length;
  const c = new Float32Array(len);
  for (let i = 0; i < len; i++) for (let j = 0; j < len - i; j++) c[i] += b[j] * b[j + i];
  let d = 0;
  while (d < len - 1 && c[d] > c[d + 1]) d++;
  let max = -1, pos = -1;
  for (let i = d; i < len; i++) if (c[i] > max) { max = c[i]; pos = i; }
  if (pos <= 0) return { freq: -1, rms };
  const x1 = c[pos - 1], x2 = c[pos], x3 = c[pos + 1] ?? x2;
  const a = (x1 + x3 - 2 * x2) / 2, bb = (x3 - x1) / 2;
  const t0 = a ? pos - bb / (2 * a) : pos;
  return { freq: rate / t0, rms };
}

export class Mic {
  constructor({ onNote, onLevel }) {
    this.onNote = onNote;
    this.onLevel = onLevel;
    this.running = false;
  }
  async start() {
    const c = audioCtx();
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    const src = c.createMediaStreamSource(this.stream);
    this.analyser = c.createAnalyser();
    this.analyser.fftSize = 2048;
    src.connect(this.analyser);
    this.buf = new Float32Array(this.analyser.fftSize);
    this.running = true;
    this.last = null; this.count = 0; this.fired = null; this.prevRms = 0;
    this.loop();
  }
  loop() {
    if (!this.running) return;
    this.analyser.getFloatTimeDomainData(this.buf);
    const { freq, rms } = detectPitch(this.buf, audioCtx().sampleRate);
    this.onLevel?.(Math.min(1, rms * 8));
    const onset = rms > this.prevRms * 1.6 && rms > 0.02;
    this.prevRms = rms * 0.7 + this.prevRms * 0.3;
    if (freq > 25 && freq < 4200) {
      const m = freqToMidi(freq);
      if (m === this.last) this.count++; else { this.last = m; this.count = 1; }
      if (onset && this.fired === m) this.fired = null;
      if (this.count >= 3 && this.fired !== m) { this.fired = m; this.onNote?.(m); }
    } else if (rms < 0.012) {
      this.fired = null; this.last = null; this.count = 0;
    }
    this.raf = requestAnimationFrame(() => this.loop());
  }
  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.stream?.getTracks().forEach(t => t.stop());
    this.onLevel?.(0);
  }
}
