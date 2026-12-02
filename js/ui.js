// Small DOM helpers and shared UI pieces
export function h(tag, attrs = {}, children = []) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'hidden') el.hidden = !!v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of [].concat(children)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function icon(name, small) {
  return h('i', { class: `ti ti-${name}${small ? ' sm' : ''}`, 'aria-hidden': 'true' });
}

export function empty({ ico, title, text, action }) {
  return h('div', { class: 'empty' }, [
    icon(ico),
    h('div', {}, [h('h3', {}, title), h('p', {}, text), action || null]),
  ]);
}

export function skeletons(n = 3) {
  return h('div', { class: 'grid' }, Array.from({ length: n }, () => h('div', { class: 'skeleton', 'aria-hidden': 'true' })));
}

export function failed(retry) {
  return empty({
    ico: 'wifi-off',
    title: 'Dit lukt even niet',
    text: 'Ik kon de gegevens niet ophalen. Check je internet en probeer het nog een keer.',
    action: h('button', { class: 'btn small', onclick: retry }, [icon('refresh', true), 'Probeer opnieuw']),
  });
}

let toastT;
export function toast(text) {
  document.querySelector('.toast')?.remove();
  const t = h('div', { class: 'toast', role: 'status' }, text);
  document.body.append(t);
  clearTimeout(toastT);
  toastT = setTimeout(() => t.remove(), 4200);
}

export function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = h('canvas', { class: 'confetti' });
  document.body.append(c);
  const x = c.getContext('2d');
  c.width = innerWidth; c.height = innerHeight;
  const colors = ['#FF3B30', '#FF7A1A', '#FFC21A', '#16C172', '#2C5BFF', '#ffffff', '#141414'];
  const bits = Array.from({ length: 160 }, () => ({
    x: Math.random() * c.width, y: -20 - Math.random() * c.height * 0.5,
    w: 6 + Math.random() * 6, h: 10 + Math.random() * 8,
    vy: 3 + Math.random() * 4, vx: -2 + Math.random() * 4, r: Math.random() * 6, vr: -0.2 + Math.random() * 0.4,
    col: colors[Math.floor(Math.random() * colors.length)],
  }));
  const end = Date.now() + 2600;
  (function frame() {
    x.clearRect(0, 0, c.width, c.height);
    bits.forEach(b => {
      b.x += b.vx; b.y += b.vy; b.r += b.vr;
      x.save(); x.translate(b.x, b.y); x.rotate(b.r); x.fillStyle = b.col; x.fillRect(-b.w / 2, -b.h / 2, b.w, b.h); x.restore();
    });
    if (Date.now() < end) requestAnimationFrame(frame); else c.remove();
  })();
}

export const LEVELS = [
  { id: 'beginner', name: 'Beginner' },
  { id: 'makkelijk', name: 'Makkelijk' },
  { id: 'gemiddeld', name: 'Gemiddeld' },
  { id: 'gevorderd', name: 'Gevorderd' },
];
export const levelName = id => LEVELS.find(l => l.id === id)?.name || id;

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
