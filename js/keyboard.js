// On-screen piano keyboard with computer-keyboard and mouse/touch input
import { toMidi, toName, isBlack, playNote } from './audio.js';
import { FINGER_COLORS } from './progress.js';

const KEYMAP = ['a', 'w', 's', 'e', 'd', 'f', 't', 'g', 'y', 'h', 'u', 'j', 'k', 'o', 'l', 'p', ';', "'"];

export class Keyboard {
  constructor(el, { low = 'C4', high = 'B5', base = 'C4', onPress } = {}) {
    this.el = el;
    this.low = toMidi(low);
    this.high = toMidi(high);
    this.base = toMidi(base);
    this.onPress = onPress;
    this.keys = new Map();
    this.render();
    this.onKeyDown = e => this.handleKey(e);
    window.addEventListener('keydown', this.onKeyDown);
  }
  render() {
    const keys = document.createElement('div');
    keys.className = 'keys';
    keys.setAttribute('role', 'group');
    keys.setAttribute('aria-label', 'Pianotoetsen');
    const whites = [];
    for (let m = this.low; m <= this.high; m++) if (!isBlack(m)) whites.push(m);
    this.whites = whites;
    const W = whites.length;
    for (let m = this.low; m <= this.high; m++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.midi = m;
      const kbIdx = m - this.base;
      const kb = kbIdx >= 0 && kbIdx < KEYMAP.length ? KEYMAP[kbIdx].toUpperCase() : '';
      const name = toName(m);
      b.setAttribute('aria-label', name);
      const fing = document.createElement('span');
      fing.className = 'fing';
      fing.hidden = true;
      const kbEl = document.createElement('span');
      kbEl.className = 'kb';
      kbEl.textContent = kb;
      if (isBlack(m)) {
        b.className = 'bkey';
        const prev = whites.indexOf(m - 1);
        const w = (1 / W) * 100 * 0.62;
        b.style.left = `calc(${((prev + 1) / W) * 100 - w / 2}% - 2px)`;
        b.style.width = `${w}%`;
        b.append(fing, kbEl);
      } else {
        b.className = 'wkey';
        const label = document.createElement('span');
        label.textContent = name.startsWith('C') ? name : name.slice(0, -1);
        b.append(fing, kbEl, label);
      }
      b.addEventListener('pointerdown', e => { e.preventDefault(); this.trigger(m); });
      keys.appendChild(b);
      this.keys.set(m, b);
    }
    this.keysEl = keys;
    this.el.replaceChildren(keys);
  }
  // Horizontal position of a key in % of the keyboard width (for the falling notes lane)
  geometry(m) {
    const W = this.whites.length;
    if (!isBlack(m)) {
      const i = this.whites.indexOf(m);
      return { left: (i / W) * 100, width: (1 / W) * 100 };
    }
    const prev = this.whites.indexOf(m - 1);
    const w = (1 / W) * 100 * 0.62;
    return { left: ((prev + 1) / W) * 100 - w / 2, width: w };
  }
  handleKey(e) {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    const i = KEYMAP.indexOf(e.key.toLowerCase());
    if (i < 0) return;
    const m = this.base + i;
    if (m < this.low || m > this.high) return;
    e.preventDefault();
    this.trigger(m);
  }
  trigger(m, { sound = true } = {}) {
    if (sound) playNote(m);
    this.flash(m, 'down', 200);
    this.onPress?.(m);
  }
  flash(m, cls, ms = 300) {
    const k = this.keys.get(m);
    if (!k) return;
    k.classList.add(cls);
    clearTimeout(k['_t' + cls]);
    k['_t' + cls] = setTimeout(() => k.classList.remove(cls), ms);
  }
  // Light a key in its finger colour for a moment (demo playback)
  glow(m, finger, ms) {
    const k = this.keys.get(m);
    if (!k) return;
    const col = FINGER_COLORS[finger] || '#FFC21A';
    k.style.background = col;
    k.style.color = finger === 1 || finger === 5 ? '#fff' : '#141414';
    clearTimeout(k._glow);
    k._glow = setTimeout(() => { k.style.background = ''; k.style.color = ''; }, ms);
  }
  // Mark the key to play next, with its finger number
  want(m, finger, showFinger = true) {
    this.keys.forEach(k => { k.classList.remove('want'); const f = k.querySelector('.fing'); f.hidden = true; });
    if (m == null) return;
    const k = this.keys.get(m);
    if (!k) return;
    k.classList.add('want');
    if (showFinger && finger) {
      const f = k.querySelector('.fing');
      f.textContent = finger;
      f.style.background = FINGER_COLORS[finger];
      f.style.color = finger === 1 || finger === 5 ? '#fff' : '#141414';
      f.hidden = false;
    }
  }
  has(m) { return this.keys.has(m); }
  destroy() { window.removeEventListener('keydown', this.onKeyDown); }
}

export function rangeFor(notes) {
  const ms = notes.map(n => toMidi(n)).filter(m => m != null);
  let lo = Math.min(...ms, toMidi('C4'));
  let hi = Math.max(...ms, toMidi('B5'));
  while (lo % 12 !== 0) lo--;
  while (hi % 12 !== 11) hi++;
  return { low: toName(lo), high: toName(hi), base: 'C4' };
}
