// On-screen piano keyboard with computer-keyboard and mouse/touch input
import { toMidi, toName, isBlack, playNote } from './audio.js';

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
    const wrap = document.createElement('div');
    wrap.className = 'keys-wrap';
    const keys = document.createElement('div');
    keys.className = 'keys';
    keys.setAttribute('role', 'group');
    keys.setAttribute('aria-label', 'Pianotoetsen');
    const whites = [];
    for (let m = this.low; m <= this.high; m++) if (!isBlack(m)) whites.push(m);
    const W = whites.length;
    for (let m = this.low; m <= this.high; m++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.midi = m;
      const kbIdx = m - this.base;
      const kb = kbIdx >= 0 && kbIdx < KEYMAP.length ? KEYMAP[kbIdx].toUpperCase() : '';
      const name = toName(m);
      b.setAttribute('aria-label', name);
      if (isBlack(m)) {
        b.className = 'bkey';
        const prevWhite = whites.indexOf(m - 1);
        b.style.left = `calc(${((prevWhite + 1) / W) * 100}% - 2.1%)`;
        b.innerHTML = kb ? `<span class="kb">${kb}</span>` : '';
      } else {
        b.className = 'wkey';
        b.innerHTML = `${kb ? `<span class="kb">${kb}</span>` : ''}<span>${name.startsWith('C') ? name : name.slice(0, -1)}</span>`;
      }
      b.addEventListener('pointerdown', e => { e.preventDefault(); this.trigger(m); });
      keys.appendChild(b);
      this.keys.set(m, b);
    }
    wrap.appendChild(keys);
    this.el.replaceChildren(wrap);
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
    this.flash(m, 'down', 260);
    this.onPress?.(m);
  }
  flash(m, cls, ms = 300) {
    const k = this.keys.get(m);
    if (!k) return;
    k.classList.add(cls);
    clearTimeout(k['_t' + cls]);
    k['_t' + cls] = setTimeout(() => k.classList.remove(cls), ms);
  }
  hint(m) {
    this.keys.forEach(k => k.classList.remove('hint'));
    if (m != null) this.keys.get(m)?.classList.add('hint');
  }
  has(m) { return this.keys.has(m); }
  destroy() { window.removeEventListener('keydown', this.onKeyDown); }
}

export function rangeFor(notes) {
  const ms = notes.map(n => toMidi(n)).filter(m => m != null);
  let lo = Math.min(...ms, toMidi('C4'));
  let hi = Math.max(...ms, toMidi('B4'));
  while (isBlack(lo) || lo % 12 !== 0) lo--;
  while (isBlack(hi) || hi % 12 !== 11) hi++;
  return { low: toName(lo), high: toName(hi), base: toName(Math.max(lo, Math.min(toMidi('C4'), hi - 11))) };
}
