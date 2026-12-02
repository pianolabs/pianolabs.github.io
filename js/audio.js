// Notes, piano sound (real samples with a synth fallback)
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLATS = { 'C#': 'Db', 'D#': 'Eb', 'F#': 'Gb', 'G#': 'Ab', 'A#': 'Bb' };
const NL = { C: 'do', D: 're', E: 'mi', F: 'fa', G: 'sol', A: 'la', B: 'si' };
const SAMPLE_BASE = 'https://cdn.jsdelivr.net/gh/gleitz/midi-js-soundfonts@gh-pages/FluidR3_GM/acoustic_grand_piano-mp3/';

export function toMidi(note) {
  const m = /^([A-G]#?)(-?\d)$/.exec(note);
  if (!m) return null;
  return (Number(m[2]) + 1) * 12 + NAMES.indexOf(m[1]);
}
export function toName(midi) {
  return NAMES[midi % 12] + (Math.floor(midi / 12) - 1);
}
export function isBlack(midi) { return NAMES[midi % 12].includes('#'); }
export function solfege(note) {
  const letter = note[0];
  return NL[letter] + (note[1] === '#' ? ' kruis' : '');
}
export function freqToMidi(f) { return Math.round(69 + 12 * Math.log2(f / 440)); }

let ctx = null;
let enabled = true;
const buffers = new Map();
const pending = new Map();

export function audioCtx() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
export function setSound(on) { enabled = on; }
let instrument = 'grand';
export function setInstrument(name) { instrument = name || 'grand'; }

function electric(midi, dur) {
  const c = audioCtx();
  const f = 440 * Math.pow(2, (midi - 69) / 12);
  const t = c.currentTime;
  const g = c.createGain();
  g.connect(c.destination);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.25, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(dur, 0.4) + 1.2);
  const trem = c.createOscillator();
  const tremGain = c.createGain();
  trem.frequency.value = 5;
  tremGain.gain.value = 0.06;
  trem.connect(tremGain).connect(g.gain);
  [[1, 'sine', 1], [2, 'sine', 0.25], [4, 'triangle', 0.05]].forEach(([h, type, v]) => {
    const o = c.createOscillator();
    const og = c.createGain();
    o.type = type; o.frequency.value = f * h; og.gain.value = v;
    o.connect(og).connect(g);
    o.start(t); o.stop(t + Math.max(dur, 0.4) + 1.3);
  });
  trem.start(t); trem.stop(t + Math.max(dur, 0.4) + 1.3);
}

function toy(midi, dur) {
  const c = audioCtx();
  const f = 440 * Math.pow(2, (midi - 69) / 12);
  const t = c.currentTime;
  const g = c.createGain();
  g.connect(c.destination);
  g.gain.setValueAtTime(0.12, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(dur, 0.5) + 0.25);
  const o = c.createOscillator();
  o.type = 'square'; o.frequency.value = f * 2;
  o.connect(g);
  o.start(t); o.stop(t + Math.min(dur, 0.5) + 0.3);
}

function loadSample(midi) {
  if (buffers.has(midi)) return Promise.resolve(buffers.get(midi));
  if (pending.has(midi)) return pending.get(midi);
  const n = toName(midi);
  const file = (FLATS[n.slice(0, -1)] || n.slice(0, -1)) + n.slice(-1);
  const p = fetch(SAMPLE_BASE + file + '.mp3')
    .then(r => { if (!r.ok) throw new Error('sample'); return r.arrayBuffer(); })
    .then(b => audioCtx().decodeAudioData(b))
    .then(buf => { buffers.set(midi, buf); return buf; })
    .catch(() => { buffers.set(midi, null); return null; });
  pending.set(midi, p);
  return p;
}
export function preload(notes) {
  notes.forEach(n => { const m = typeof n === 'number' ? n : toMidi(n); if (m != null) loadSample(m); });
}

function synth(midi, dur) {
  const c = audioCtx();
  const f = 440 * Math.pow(2, (midi - 69) / 12);
  const g = c.createGain();
  g.connect(c.destination);
  const t = c.currentTime;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.3, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(dur, 0.4) + 0.8);
  [1, 2, 3, 4].forEach((h, i) => {
    const o = c.createOscillator();
    const og = c.createGain();
    o.type = i === 0 ? 'triangle' : 'sine';
    o.frequency.value = f * h;
    og.gain.value = [1, 0.4, 0.15, 0.08][i];
    o.connect(og).connect(g);
    o.start(t);
    o.stop(t + Math.max(dur, 0.4) + 1);
  });
}

export async function playNote(note, dur = 0.6) {
  if (!enabled) return;
  const midi = typeof note === 'number' ? note : toMidi(note);
  if (midi == null) return;
  if (instrument === 'electric') return electric(midi, dur);
  if (instrument === 'toy') return toy(midi, dur);
  const c = audioCtx();
  const buf = buffers.has(midi) ? buffers.get(midi) : await Promise.race([loadSample(midi), new Promise(r => setTimeout(() => r(undefined), 250))]);
  if (!buf) return synth(midi, dur);
  const src = c.createBufferSource();
  const g = c.createGain();
  src.buffer = buf;
  const t = c.currentTime;
  g.gain.setValueAtTime(0.9, t);
  g.gain.setTargetAtTime(0.0001, t + Math.max(dur, 0.3), 0.25);
  src.connect(g).connect(c.destination);
  src.start(t);
  src.stop(t + Math.max(dur, 0.3) + 1.5);
}
