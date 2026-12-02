// Speeltijd: robot teacher, falling-note lane, finger colours, play-along check
import { Keyboard, rangeFor } from './keyboard.js';
import { toMidi, playNote, preload } from './audio.js';
import { Mic } from './mic.js';
import { h, icon, toast } from './ui.js';
import { fingersFor, FINGER_COLORS, FINGER_NAMES } from './progress.js';

export function robotSvg(face = '#2a2a2a', body = '#ffffff', mood = 'talk') {
  const mouth = mood === 'happy'
    ? '<path class="mouth" d="M44 56 q12 12 24 0 z" fill="#FF3B30"/>'
    : '<rect class="mouth" x="44" y="58" width="24" height="8" rx="4" fill="#FF3B30"/>';
  const eyes = mood === 'happy'
    ? '<path d="M36 48 q7 -8 14 0" stroke="#FFC21A" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M62 48 q7 -8 14 0" stroke="#FFC21A" stroke-width="4" fill="none" stroke-linecap="round"/>'
    : '<rect class="eye" x="38" y="40" width="10" height="14" rx="5" fill="#FFC21A"/><rect class="eye" x="64" y="40" width="10" height="14" rx="5" fill="#FFC21A"/>';
  return `<svg class="robot" viewBox="0 0 112 128" aria-hidden="true">
  <g class="head"><line x1="56" y1="4" x2="56" y2="18" stroke="${body}" stroke-width="4" stroke-linecap="round"/><circle cx="56" cy="6" r="6" fill="#FFC21A"/>
  <rect x="14" y="18" width="84" height="66" rx="20" fill="${body}"/><rect x="24" y="30" width="64" height="40" rx="12" fill="${face}"/>${eyes}${mouth}
  <rect x="4" y="40" width="10" height="22" rx="5" fill="${body}"/><rect x="98" y="40" width="10" height="22" rx="5" fill="${body}"/></g>
  <rect x="30" y="90" width="52" height="34" rx="12" fill="${body}"/><rect x="40" y="98" width="8" height="18" rx="2" fill="${face}"/><rect x="52" y="98" width="8" height="18" rx="2" fill="${face}"/><rect x="64" y="98" width="8" height="18" rx="2" fill="${face}"/></svg>`;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
const LETTER = n => n.replace(/\d/, '').replace('#', 'is').replace(/^Eis$/, 'F').replace(/^Bis$/, 'C');

export class Player {
  constructor(root, opts) {
    Object.assign(this, opts);
    this.root = root;
    this.steps = opts.item.steps?.length ? opts.item.steps : [{ say: 'Hier zijn nog geen stappen voor.', notes: [] }];
    this.i = Math.min(opts.startStep || 0, this.steps.length - 1);
    this.speed = opts.speed || 1;
    this.started = Date.now();
    this.mistakes = 0;
    this.totalNotes = this.steps.reduce((a, s) => a + (s.notes?.length || 0), 0);
    this.combo = 0;
    this.alive = true;
    const all = this.steps.flatMap(s => s.notes || []);
    this.range = rangeFor(all.length ? all : ['C4']);
    preload(all);
    this.build();
    this.showStep();
  }

  build() {
    const stop = h('button', { class: 'pill line', onclick: () => this.onExit?.() }, [icon('x', true), 'Stoppen']);
    this.segs = h('div', { class: 'segs', 'aria-hidden': 'true' }, this.steps.map(() => h('i')));
    const speedSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Snelheid' });
    const drawSpeed = () => speedSeg.replaceChildren(...[[0.65, 'Langzaam'], [1, 'Normaal']].map(([v, n]) => h('button', {
      'aria-pressed': String(this.speed === v), onclick: () => { this.speed = v; drawSpeed(); },
    }, n)));
    drawSpeed();
    this.meterBars = Array.from({ length: 4 }, () => h('i'));
    this.modePill = this.mode === 'microphone'
      ? h('span', { class: 'pill' }, [icon('microphone', true), 'Ik luister', h('span', { class: 'meter' }, this.meterBars)])
      : h('span', { class: 'pill' }, [icon('keyboard', true), 'Computertoetsen']);

    this.robot = h('div', { html: robotSvg() });
    this.bubble = h('div', { class: 'bubble', role: 'status', 'aria-live': 'polite' });
    this.comboEl = h('div', { class: 'combo' }, [h('span', { class: 'big' }, 'x0'), h('span', { class: 'label' }, 'goed op rij')]);

    this.lane = h('div', { class: 'lane' });
    this.kbEl = h('div');
    const stage = h('div', { class: 'stage' }, [h('div', { class: 'stage-inner' }, [this.lane, this.kbEl])]);

    this.btnDemo = h('button', { class: 'btn yellow', onclick: () => this.demo() }, [icon('player-play', true), 'Laat het zien']);
    this.btnTry = h('button', { class: 'btn green', onclick: () => this.listen() }, [icon('hand-finger', true), 'Nu ik']);
    this.btnAgain = h('button', { class: 'btn line', onclick: () => this.listen(true) }, [icon('repeat', true), 'Herhaal dit stukje']);
    this.btnNext = h('button', { class: 'btn white', onclick: () => this.next() }, [h('span', {}, 'Volgende stap'), icon('arrow-right', true)]);

    this.root.replaceChildren(h('div', { class: 'play' }, [
      h('div', { class: 'play-top' }, [stop, h('div', { class: 'play-title' }, [h('span', { class: 'mid' }, this.item.title), this.segs]), speedSeg, this.modePill]),
      h('div', { class: 'teacher' }, [this.robot, this.bubble, this.comboEl]),
      stage,
      h('div', { class: 'rows' }, [this.btnDemo, this.btnTry, this.btnAgain, this.btnNext]),
    ]));
    this.kb = new Keyboard(this.kbEl, { ...this.range, onPress: m => this.input(m, 'key') });
    // lane columns line up with white keys
    this.kb.whites.forEach((_, i) => this.lane.append(h('i', { class: 'col', style: `left:${(i / this.kb.whites.length) * 100}%` })));
    this.lane.append(h('i', { class: 'hit' }));
    if (this.mode === 'microphone') this.startMic();
  }

  async startMic() {
    this.mic = new Mic({
      onNote: m => {
        let show = m;
        if (!this.kb.has(show)) for (let o = -48; o <= 48; o += 12) if (this.kb.has(m + o)) { show = m + o; break; }
        this.kb.flash(show, 'down', 200);
        this.input(m, 'mic');
      },
      onLevel: v => this.meterBars.forEach((b, i) => { b.style.height = `${4 + Math.max(0, v * 16 - i * 2)}px`; }),
    });
    try { await this.mic.start(); }
    catch {
      this.mode = 'keyboard';
      this.modePill.replaceChildren(icon('keyboard', true), 'Computertoetsen');
      toast('Ik kan je microfoon niet gebruiken. Sta hem toe in je browser, of speel met je toetsenbord.');
    }
  }

  say(text) {
    this.bubble.textContent = text;
    this.bubble.style.animation = 'none'; void this.bubble.offsetWidth; this.bubble.style.animation = '';
    const r = this.robot.firstElementChild;
    r.classList.add('talking');
    clearTimeout(this.talkT);
    this.talkT = setTimeout(() => r.classList.remove('talking'), Math.min(4000, 400 + text.length * 35));
    if (this.basVoice && 'speechSynthesis' in window) {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'nl-NL';
      u.rate = 1.05;
      speechSynthesis.speak(u);
    }
  }

  setCombo(n) {
    this.combo = n;
    this.comboEl.firstChild.textContent = `x${n}`;
    this.comboEl.classList.remove('bump'); void this.comboEl.offsetWidth;
    if (n > 0) this.comboEl.classList.add('bump');
  }

  get step() { return this.steps[this.i]; }

  showStep() {
    const s = this.step;
    this.pos = 0;
    this.stepMistakes = 0;
    this.listening = false;
    this.done = !(s.notes && s.notes.length);
    this.fingers = fingersFor(s.notes || [], s.fingers);
    [...this.segs.children].forEach((d, k) => { d.className = k < this.i ? 'done' : k === this.i ? 'on' : ''; });
    this.btnDemo.hidden = this.btnTry.hidden = this.btnAgain.hidden = this.done;
    this.btnNext.disabled = !this.done;
    this.btnNext.firstChild.textContent = this.i === this.steps.length - 1 ? 'Afronden' : 'Volgende stap';
    this.buildBlocks();
    this.kb.want(null);
    this.say(s.say || 'Klaar voor de volgende stap?');
    this.onStep?.(this.i);
  }

  buildBlocks() {
    this.lane.querySelectorAll('.blk').forEach(b => b.remove());
    const s = this.step;
    this.blocks = (s.notes || []).map((n, k) => {
      const m = toMidi(n);
      const g = this.kb.geometry(m);
      const f = this.fingers[k];
      const col = this.fingerColors ? FINGER_COLORS[f] : '#FFC21A';
      const len = 40 + Math.min(3, s.beats?.[k] || 1) * 24;
      const b = h('div', { class: `blk${this.fingerColors && (f === 1 || f === 5) ? ' light' : ''}`, style: `left:calc(${g.left}% + 3px);width:calc(${g.width}% - 6px);height:${len}px;background:${col}` }, LETTER(n));
      b._len = len;
      this.lane.append(b);
      return b;
    });
    this.layout();
  }

  // Stack the coming notes above the yellow line; the next note sits on the line.
  layout() {
    let y = 4;
    this.blocks.forEach((b, k) => {
      if (k < this.pos) { b.classList.add('gone'); return; }
      b.classList.remove('gone');
      b.style.bottom = `${y}px`;
      y += b._len + 8;
    });
  }

  async demo() {
    if (this.playing) return;
    const s = this.step;
    this.playing = true;
    this.listening = false;
    this.kb.want(null);
    this.btnDemo.disabled = this.btnTry.disabled = this.btnAgain.disabled = true;
    this.pos = 0;
    this.layout();
    const beat = 60000 / ((s.tempo || 90) * this.speed);
    await sleep(300);
    for (let k = 0; k < s.notes.length && this.alive; k++) {
      const m = toMidi(s.notes[k]);
      const len = (s.beats?.[k] || 1) * beat;
      playNote(m, len / 1000);
      this.kb.glow(m, this.fingerColors ? this.fingers[k] : 3, len * 0.85);
      this.pos = k + 1;
      this.layout();
      await sleep(len);
    }
    this.playing = false;
    this.btnDemo.disabled = this.btnTry.disabled = this.btnAgain.disabled = false;
    if (this.alive) this.listen();
  }

  listen(restart) {
    if (this.done && !restart) return;
    if (restart) { this.done = false; this.stepMistakes = 0; }
    this.pos = 0;
    this.listening = true;
    this.layout();
    this.markNext();
    this.say(this.mode === 'microphone'
      ? 'Nu jij! Speel de noot op je piano als het blokje op de gele lijn staat. Ik luister mee.'
      : 'Nu jij! Speel de noot die op de gele lijn staat. De kleur laat zien welke vinger je gebruikt.');
  }

  markNext() {
    const n = this.step.notes[this.pos];
    if (n == null) return this.kb.want(null);
    this.kb.want(toMidi(n), this.fingers[this.pos], this.fingerColors);
  }

  input(m, source) {
    if (!this.listening || this.playing || this.done || !this.step.notes?.length) return;
    const want = toMidi(this.step.notes[this.pos]);
    const ok = source === 'mic' ? m % 12 === want % 12 : m === want;
    if (ok) {
      this.setCombo(this.combo + 1);
      this.pos++;
      this.layout();
      if (this.pos >= this.step.notes.length) return this.stepDone();
      this.markNext();
    } else {
      this.mistakes++;
      this.stepMistakes++;
      this.setCombo(0);
      if (source === 'key') this.kb.flash(m, 'wrong', 300);
      if (this.stepMistakes === 2) {
        const n = this.step.notes[this.pos];
        const f = this.fingers[this.pos];
        this.say(`Bijna! De volgende is de ${LETTER(n)}. Gebruik je ${FINGER_NAMES[f]}, die toets heeft een geel randje.`);
      }
    }
  }

  stepDone() {
    this.listening = false;
    this.done = true;
    this.kb.want(null);
    const praise = this.stepMistakes === 0 ? ['Foutloos, top!', 'Precies goed!', 'Helemaal goed in een keer!'] : ['Gelukt! Goed volgehouden.', 'Goed gedaan, je hebt het.'];
    this.say(praise[Math.floor(Math.random() * praise.length)]);
    this.btnNext.disabled = false;
  }

  next() {
    if (!this.done) return;
    if (this.i < this.steps.length - 1) { this.i++; this.showStep(); return; }
    this.onFinish?.({ mistakes: this.mistakes, total: this.totalNotes, seconds: this.seconds() });
  }

  seconds() { return Math.round((Date.now() - this.started) / 1000); }

  destroy() {
    this.alive = false;
    this.kb.destroy();
    this.mic?.stop();
    if ('speechSynthesis' in window) speechSynthesis.cancel();
  }
}
