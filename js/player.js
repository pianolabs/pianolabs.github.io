// Lesson and tutorial player: robot teacher, demo playback, play-along check
import { Keyboard, rangeFor } from './keyboard.js';
import { toMidi, playNote, preload, solfege } from './audio.js';
import { Mic } from './mic.js';
import { h, toast, confetti } from './ui.js';

export const ROBOT_SVG = `
<svg class="robot" viewBox="0 0 112 128" aria-hidden="true">
  <g class="head">
    <line x1="56" y1="4" x2="56" y2="18" stroke="#141414" stroke-width="4" stroke-linecap="round"/>
    <circle cx="56" cy="6" r="6" fill="#ffd400"/>
    <rect x="14" y="18" width="84" height="66" rx="20" fill="#fff"/>
    <rect x="24" y="30" width="64" height="40" rx="12" fill="#141414"/>
    <rect class="eye" x="38" y="40" width="10" height="14" rx="5" fill="#ffd400"/>
    <rect class="eye" x="64" y="40" width="10" height="14" rx="5" fill="#ffd400"/>
    <rect class="mouth" x="46" y="60" width="20" height="5" rx="2.5" fill="#ff3333"/>
    <rect x="4" y="40" width="10" height="22" rx="5" fill="#141414"/>
    <rect x="98" y="40" width="10" height="22" rx="5" fill="#141414"/>
  </g>
  <rect x="30" y="90" width="52" height="34" rx="12" fill="#fff"/>
  <rect x="40" y="98" width="8" height="18" rx="2" fill="#141414"/>
  <rect x="52" y="98" width="8" height="18" rx="2" fill="#141414"/>
  <rect x="64" y="98" width="8" height="18" rx="2" fill="#141414"/>
</svg>`;

const sleep = ms => new Promise(r => setTimeout(r, ms));

export class Player {
  // item: { id, type: 'lesson'|'piece', title, steps: [{say, notes, tempo}] }
  constructor(root, { item, mode, startStep = 0, onSave, onExit }) {
    this.root = root;
    this.item = item;
    this.mode = mode;
    this.steps = item.steps?.length ? item.steps : [{ say: 'Deze les heeft nog geen stappen.', notes: [] }];
    this.i = Math.min(startStep, this.steps.length - 1);
    this.onSave = onSave;
    this.onExit = onExit;
    this.started = Date.now();
    this.alive = true;
    const all = this.steps.flatMap(s => s.notes || []);
    this.range = rangeFor(all.length ? all : ['C4', 'B4']);
    preload(all);
    this.build();
    this.showStep();
  }

  build() {
    this.bubble = h('div', { class: 'bubble', role: 'status', 'aria-live': 'polite' });
    this.robotWrap = h('div', { html: ROBOT_SVG });
    this.dots = h('div', { class: 'steps-dots', 'aria-hidden': 'true' },
      this.steps.map(() => h('i')));
    this.notesLine = h('div', { class: 'notes-line' });
    this.kbEl = h('div');
    this.btnDemo = h('button', { class: 'btn dark small', onclick: () => this.demo() }, [h('i', { class: 'ti ti-player-play sm' }), 'Laat het zien']);
    this.btnTry = h('button', { class: 'btn small', onclick: () => this.listen() }, [h('i', { class: 'ti ti-hand-finger sm' }), 'Nu ik']);
    this.btnNext = h('button', { class: 'btn dark small', onclick: () => this.next() }, ['Volgende stap', h('i', { class: 'ti ti-arrow-right sm' })]);
    this.meter = h('span', { class: 'mic-meter', hidden: this.mode !== 'microphone' }, [h('i', { class: 'ti ti-microphone sm' }), h('b', {}, [h('i')]), 'Ik luister']);
    this.root.replaceChildren(h('div', { class: 'player' }, [
      h('div', { class: 'teacher' }, [this.robotWrap, this.bubble]),
      h('div', { class: 'player-bar' }, [this.dots, this.meter]),
      this.notesLine,
      this.kbEl,
      h('div', { class: 'player-bar' }, [this.btnDemo, this.btnTry, this.btnNext]),
    ]));
    this.kb = new Keyboard(this.kbEl, { ...this.range, onPress: m => this.input(m, 'key') });
    if (this.mode === 'microphone') this.startMic();
  }

  async startMic() {
    this.mic = new Mic({
      onNote: m => {
        const show = this.kb.has(m) ? m : this.closestOnKeyboard(m);
        if (show != null) this.kb.flash(show, 'down', 260);
        this.input(m, 'mic');
      },
      onLevel: v => { const bar = this.meter.querySelector('b i'); if (bar) bar.style.width = `${Math.round(v * 100)}%`; },
    });
    try {
      await this.mic.start();
    } catch {
      this.mode = 'keyboard';
      this.meter.hidden = true;
      toast('Ik kan je microfoon niet gebruiken. Geef toestemming in je browser, of speel met je toetsenbord.');
    }
  }
  closestOnKeyboard(m) {
    for (let o = -48; o <= 48; o += 12) if (this.kb.has(m + o)) return m + o;
    return null;
  }

  say(text) {
    this.bubble.textContent = text;
    this.bubble.style.animation = 'none';
    void this.bubble.offsetWidth;
    this.bubble.style.animation = '';
    const robot = this.robotWrap.firstElementChild;
    robot.classList.add('talking');
    clearTimeout(this.talkT);
    this.talkT = setTimeout(() => robot.classList.remove('talking'), Math.min(4000, 400 + text.length * 35));
  }

  get step() { return this.steps[this.i]; }

  showStep() {
    const s = this.step;
    this.pos = 0;
    this.mistakes = 0;
    this.listening = false;
    this.done = !(s.notes && s.notes.length);
    [...this.dots.children].forEach((d, i) => { d.className = i < this.i ? 'done' : i === this.i ? 'on' : ''; });
    this.notesLine.replaceChildren(...(s.notes || []).map(n => h('span', { class: 'note-chip' }, n.replace(/\d/, ''))));
    this.notesLine.hidden = !(s.notes && s.notes.length);
    this.btnDemo.hidden = this.btnTry.hidden = this.done;
    this.btnNext.disabled = !this.done;
    this.btnNext.firstChild.textContent = this.i === this.steps.length - 1 ? 'Afronden' : 'Volgende stap';
    this.kb.hint(null);
    this.say(s.say || 'Klaar voor de volgende stap?');
  }

  async demo() {
    const s = this.step;
    if (this.playing) return;
    this.playing = true;
    this.listening = false;
    this.kb.hint(null);
    this.btnDemo.disabled = this.btnTry.disabled = true;
    const beat = 60000 / (s.tempo || 90);
    const chips = [...this.notesLine.children];
    for (let k = 0; k < s.notes.length && this.alive; k++) {
      const m = toMidi(s.notes[k]);
      const len = (s.beats?.[k] || 1) * beat;
      chips.forEach(c => c.classList.remove('now'));
      chips[k]?.classList.add('now');
      playNote(m, len / 1000);
      this.kb.flash(m, 'demo', len * 0.85);
      await sleep(len);
    }
    chips.forEach(c => c.classList.remove('now'));
    this.playing = false;
    this.btnDemo.disabled = this.btnTry.disabled = false;
    if (this.alive) this.listen();
  }

  listen() {
    if (this.done) return;
    this.pos = 0;
    this.listening = true;
    [...this.notesLine.children].forEach(c => c.classList.remove('ok', 'now'));
    this.markNext();
    this.say(this.mode === 'microphone'
      ? 'Nu jij. Speel het na op je piano, ik luister mee.'
      : 'Nu jij. Speel het na met je toetsenbord of klik op de toetsen.');
  }

  markNext() {
    const chips = [...this.notesLine.children];
    chips.forEach(c => c.classList.remove('now'));
    chips[this.pos]?.classList.add('now');
    const want = toMidi(this.step.notes[this.pos]);
    this.kb.hint(this.mistakes >= 2 ? want : null);
  }

  input(m, source) {
    if (!this.listening || this.playing || this.done) return;
    const want = toMidi(this.step.notes[this.pos]);
    const ok = source === 'mic' ? m % 12 === want % 12 : m === want;
    if (ok) {
      this.notesLine.children[this.pos]?.classList.add('ok');
      this.pos++;
      if (this.pos >= this.step.notes.length) return this.stepDone();
      this.markNext();
    } else {
      this.mistakes++;
      if (source === 'key') this.kb.flash(m, 'wrong', 300);
      if (this.mistakes === 2) this.say(`Bijna. De volgende noot is ${this.step.notes[this.pos].replace(/\d/, '')} (${solfege(this.step.notes[this.pos])}). Ik laat de toets oplichten.`);
      this.markNext();
    }
  }

  stepDone() {
    this.listening = false;
    this.done = true;
    this.kb.hint(null);
    [...this.notesLine.children].forEach(c => c.classList.remove('now'));
    const praise = this.mistakes === 0 ? ['Foutloos, top!', 'Precies goed!', 'Helemaal goed in een keer!'] : ['Gelukt! Goed volgehouden.', 'Goed gedaan, je hebt het.'];
    this.say(praise[Math.floor(Math.random() * praise.length)]);
    this.btnNext.disabled = false;
    this.onSave?.({ step: this.i + 1, status: 'started' });
  }

  async next() {
    if (!this.done) return;
    if (this.i < this.steps.length - 1) {
      this.i++;
      this.showStep();
      return;
    }
    this.finish();
  }

  finish() {
    confetti();
    this.say(`Je hebt "${this.item.title}" afgerond. Goed bezig!`);
    this.btnNext.disabled = true;
    this.btnDemo.hidden = this.btnTry.hidden = true;
    [...this.dots.children].forEach(d => { d.className = 'done'; });
    this.onSave?.({ step: this.steps.length, status: 'done' });
    const back = h('button', { class: 'btn dark small', onclick: () => this.onExit?.() }, [h('i', { class: 'ti ti-arrow-left sm' }), 'Terug naar het overzicht']);
    this.btnNext.replaceWith(back);
  }

  seconds() { return Math.round((Date.now() - this.started) / 1000); }

  destroy() {
    this.alive = false;
    this.kb.destroy();
    this.mic?.stop();
  }
}
