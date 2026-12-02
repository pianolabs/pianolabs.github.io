import { db, onAuthChange, sheetUrl } from './db.js';
import { h, icon, empty, skeletons, failed, toast, confetti, LEVELS, levelName } from './ui.js';
import { Player, robotSvg } from './player.js';
import { Keyboard } from './keyboard.js';
import { setSound, setInstrument, playNote, audioCtx, toName } from './audio.js';
import { Mic } from './mic.js';
import { starsFor, points, level, todaySeconds, weekDays, stickers } from './progress.js';

const app = document.getElementById('app');
const TABS = [
  { id: 'home', key: 'home', icon: 'home', name: 'Home' },
  { id: 'bladmuziek', key: 'sheet', icon: 'music', name: 'Bladmuziek' },
  { id: 'leren', key: 'learn', icon: 'bulb', name: 'Leren' },
  { id: 'tutorials', key: 'tut', icon: 'movie', name: 'Tutorials' },
  { id: 'instellingen', key: 'set', icon: 'settings', name: 'Instellingen' },
];
const LEVEL_COLOR = { beginner: '#16C172', makkelijk: '#FFC21A', gemiddeld: '#FF7A1A', gevorderd: '#FF6FA8' };
const COVER_COLORS = ['#FF7A1A', '#16C172', '#2C5BFF', '#FF6FA8', '#141414', '#FF3B30'];
const AVATAR_COLORS = ['#FF3B30', '#FFC21A', '#16C172', '#2C5BFF', '#FF6FA8', '#FF7A1A'];

const state = { user: null, profile: null, pieces: null, lessons: null, progress: [], sessions: [], loadError: false, player: null, testMic: null, guess: null };
const setTab = key => { document.body.dataset.tab = key; };
const go = hash => { location.hash = hash; };
const star = (on, size = 20) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${on ? '#FFC21A' : 'none'}" stroke="#141414" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path d="M12 17.75l-6.172 3.245l1.179 -6.873l-5 -4.867l6.9 -1l3.086 -6.253l3.086 6.253l6.9 1l-5 4.867l1.179 6.873z"/></svg>`;
const starsHtml = (n, size) => [1, 2, 3].map(k => star(k <= n, size)).join('');

function applyProfile() {
  const p = state.profile || {};
  setSound(p.sound_on !== false);
  setInstrument(p.piano_sound || 'grand');
}

/* ---------- Splash ---------- */
function splash() {
  setTab('home');
  app.replaceChildren(h('main', { class: 'splash' }, [
    h('div', { class: 'splash-inner' }, [
      h('div', { class: 'brand' }, [h('span', { class: 'brand-word' }, 'PianoLabs'), h('img', { src: 'icon.svg', alt: '' })]),
      h('div', { class: 'spinner', role: 'status', 'aria-label': 'PianoLabs wordt geladen' }),
    ]),
  ]));
}

/* ---------- Auth ---------- */
function humanAuthError(e) {
  const m = (e?.message || '').toLowerCase();
  if (m.includes('invalid login')) return 'Dit e-mailadres en wachtwoord horen niet bij elkaar. Check ze en probeer het opnieuw.';
  if (m.includes('already registered') || m.includes('already been registered')) return 'Er is al een account met dit e-mailadres. Kies "Ik heb al een account" om in te loggen.';
  if (m.includes('at least')) return 'Kies een wachtwoord van minstens 6 tekens.';
  if (m.includes('not confirmed')) return 'Bevestig eerst je e-mailadres. Kijk in je mail (ook bij spam) voor de link.';
  if (m.includes('valid email') || m.includes('invalid email')) return 'Dat e-mailadres klopt niet helemaal. Kijk even of er een typfout in zit.';
  if (m.includes('rate') || m.includes('too many')) return 'Even rustig aan: je hebt het te vaak geprobeerd. Wacht een minuutje.';
  if (m.includes('fetch') || m.includes('network')) return 'Ik kan de server niet bereiken. Check je internet.';
  return 'Er ging iets mis. Probeer het nog een keer.';
}

function authArt() {
  return h('div', { class: 'auth-art', 'aria-hidden': 'true' }, [
    h('div', { class: 'teacher' }, [h('div', { html: robotSvg('#2a2a2a', '#ffffff', 'happy') }), h('div', { class: 'bubble' }, 'Hoi, ik ben Bas. Ik leer je piano spelen, ook als je geen piano hebt.')]),
    h('div', { class: 'bars' }, ['#FF3B30', '#FF7A1A', '#FFC21A', '#16C172', '#2C5BFF', '#FF6FA8'].map((c, i) => h('i', { style: `background:${c};height:${[60, 84, 48, 100, 72, 36][i]}%;animation-delay:${i * 0.08}s` }))),
  ]);
}

function authView(mode = 'signup') {
  setTab('home');
  const isSignup = mode === 'signup';
  const msg = h('div', { role: 'alert' });
  const name = h('input', { class: 'input', id: 'f-name', autocomplete: 'nickname' });
  const email = h('input', { class: 'input', id: 'f-mail', type: 'email', autocomplete: 'email' });
  const pass = h('input', { class: 'input', id: 'f-pass', type: 'password', autocomplete: isSignup ? 'new-password' : 'current-password' });
  const submit = h('button', { class: 'btn', type: 'submit' }, isSignup ? 'Account maken' : 'Inloggen');
  const show = (text, ok) => msg.replaceChildren(h('p', { class: `msg${ok ? ' ok' : ''}` }, text));
  const reset = () => { submit.disabled = false; submit.textContent = isSignup ? 'Account maken' : 'Inloggen'; };

  const form = h('form', {
    novalidate: true,
    onsubmit: async e => {
      e.preventDefault();
      if (isSignup && !name.value.trim()) return show('Vul je naam in, dan weet Bas hoe hij je moet noemen.');
      if (!email.value.includes('@')) return show('Vul je e-mailadres in.');
      if (pass.value.length < 6) return show('Kies een wachtwoord van minstens 6 tekens.');
      submit.disabled = true;
      submit.textContent = isSignup ? 'Account maken...' : 'Inloggen...';
      try {
        if (isSignup) {
          const res = await db.signUp(name.value.trim(), email.value.trim(), pass.value);
          if (!res.session) { show(`Bijna klaar. Ik heb een mail gestuurd naar ${email.value.trim()}. Klik op de link in die mail en log daarna in.`, true); return reset(); }
          await enter(res.session?.user || res.user);
        } else {
          const res = await db.signIn(email.value.trim(), pass.value);
          await enter(res.user);
        }
      } catch (err) { show(humanAuthError(err)); reset(); }
    },
  }, [
    h('h1', {}, isSignup ? 'Welkom bij PianoLabs' : 'Fijn dat je er weer bent'),
    isSignup ? h('div', { class: 'field' }, [h('label', { for: 'f-name' }, 'Je naam'), name]) : null,
    h('div', { class: 'field' }, [h('label', { for: 'f-mail' }, 'E-mailadres'), email]),
    h('div', { class: 'field' }, [h('label', { for: 'f-pass' }, 'Wachtwoord'), pass, h('span', { class: 'hint' }, 'Minstens 6 tekens')]),
    msg,
    h('div', { class: 'actions' }, [
      submit,
      h('button', { class: 'btn line', type: 'button', onclick: () => authView(isSignup ? 'login' : 'signup') }, isSignup ? 'Ik heb al een account' : 'Ik wil een nieuw account'),
    ]),
    !isSignup ? h('button', {
      class: 'linkbtn', type: 'button',
      onclick: async () => {
        if (!email.value.includes('@')) return show('Vul eerst je e-mailadres in, dan stuur ik je een link.');
        try { await db.resetPassword(email.value.trim()); show('Check je mail. Daar staat een link om een nieuw wachtwoord te kiezen.', true); }
        catch (err) { show(humanAuthError(err)); }
      },
    }, 'Wachtwoord vergeten?') : null,
  ]);

  app.replaceChildren(h('main', { class: 'auth view' }, [
    h('div', { class: 'auth-left' }, [h('div', { class: 'auth-logo' }, ['PianoLabs', h('img', { src: 'icon.svg', alt: '' })]), form]),
    authArt(),
  ]));
  (isSignup ? name : email).focus();
}

function newPasswordView() {
  setTab('home');
  const msg = h('div', { role: 'alert' });
  const pass = h('input', { class: 'input', id: 'f-new', type: 'password', autocomplete: 'new-password' });
  app.replaceChildren(h('main', { class: 'auth view' }, [
    h('div', { class: 'auth-left' }, [h('form', {
      novalidate: true,
      onsubmit: async e => {
        e.preventDefault();
        if (pass.value.length < 6) return msg.replaceChildren(h('p', { class: 'msg' }, 'Kies een wachtwoord van minstens 6 tekens.'));
        try {
          await db.updatePassword(pass.value);
          const s = await db.session();
          toast('Je nieuwe wachtwoord is bewaard.');
          if (s?.user) enter(s.user); else authView('login');
        } catch (err) { msg.replaceChildren(h('p', { class: 'msg' }, humanAuthError(err))); }
      },
    }, [h('h1', {}, 'Kies een nieuw wachtwoord'), h('div', { class: 'field' }, [h('label', { for: 'f-new' }, 'Nieuw wachtwoord'), pass]), msg, h('div', { class: 'actions' }, [h('button', { class: 'btn', type: 'submit' }, 'Bewaar wachtwoord')])])]),
    authArt(),
  ]));
  pass.focus();
}

/* ---------- Data ---------- */
async function loadAll() {
  state.loadError = false;
  try {
    const uid = state.user.id;
    const [pieces, lessons, progress, sessions] = await Promise.all([db.pieces(), db.lessons(), db.progress(uid), db.sessions(uid)]);
    Object.assign(state, { pieces, lessons, progress, sessions });
  } catch { state.loadError = true; }
}
const progressOf = (type, id) => state.progress.find(p => p.item_type === type && p.item_id === id);

async function saveProgress(type, item, { step, status, stars = 0 }) {
  const prev = progressOf(type, item.id);
  const row = {
    user_id: state.user.id, item_type: type, item_id: item.id,
    step,
    status: prev?.status === 'done' ? 'done' : status,
    best_score: Math.max(stars, prev?.best_score || 0),
  };
  const i = state.progress.indexOf(prev);
  if (i >= 0) state.progress.splice(i, 1);
  state.progress.unshift({ ...row, updated_at: new Date().toISOString() });
  try { await db.saveProgress(row); } catch { toast('Je voortgang is niet opgeslagen. Check je internet.'); }
}

async function updateProfile(patch, quiet) {
  Object.assign(state.profile, patch);
  applyProfile();
  try { state.profile = { ...state.profile, ...(await db.updateProfile(state.profile.id, patch)) }; }
  catch { if (!quiet) toast('Opslaan lukte niet. Probeer het nog een keer.'); }
}

async function logPractice(type, id, seconds) {
  if (seconds < 10) return;
  state.sessions.push({ seconds, created_at: new Date().toISOString() });
  try {
    await db.addSession({ user_id: state.user.id, item_type: type, item_id: id, seconds });
    const today = new Date().toLocaleDateString('sv-SE');
    const p = state.profile;
    if (p.last_practice !== today) {
      const yesterday = new Date(Date.now() - 864e5).toLocaleDateString('sv-SE');
      await updateProfile({ streak: p.last_practice === yesterday ? (p.streak || 0) + 1 : 1, last_practice: today }, true);
    }
  } catch { /* best effort */ }
}

/* ---------- Shell ---------- */
async function enter(user) {
  state.user = user;
  splash();
  try { state.profile = await db.profile(user.id); }
  catch { state.profile = { id: user.id, display_name: user.email?.split('@')[0] || '', play_mode: 'keyboard', sound_on: true, streak: 0 }; }
  state.profile = { color: '#FFC21A', daily_goal: 10, piano_sound: 'grand', bas_voice: false, finger_colors: true, ...state.profile };
  applyProfile();
  await loadAll();
  if (!location.hash) location.hash = '#home'; else route();
}

function dock(activeKey) {
  const pill = h('span', { class: 'dock-pill', 'aria-hidden': 'true' });
  const nav = h('nav', { class: 'dock', 'aria-label': 'Hoofdmenu' }, [pill, ...TABS.map(t => h('button', {
    type: 'button', 'aria-label': t.name, 'aria-current': t.key === activeKey ? 'page' : null, onclick: () => go('#' + t.id),
  }, [icon(t.icon), h('span', { class: 'tip' }, t.name)]))]);
  const prev = document.querySelector('.dock-pill')?.style.transform;
  if (prev) pill.style.transform = prev;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const btn = nav.querySelector('[aria-current="page"]');
    if (btn) pill.style.transform = `translateX(${btn.offsetLeft - 8}px)`;
    pill.style.left = '8px';
  }));
  return nav;
}

function cleanup() {
  if (state.player) { state.player.destroy(); state.player = null; }
  state.testMic?.stop(); state.testMic = null;
  if (state.guess) { state.guess.stop(); state.guess = null; }
}

function shell(key, title, sub, content) {
  cleanup();
  setTab(key);
  app.replaceChildren(h('div', { class: 'shell' }, [
    h('header', { class: 'topbar' }, [h('div', {}, [h('h1', {}, title), sub ? h('p', { class: 'sub' }, sub) : null]), dock(key)]),
    h('main', { class: 'view' }, content),
  ]));
  document.title = `${title} | PianoLabs`;
  window.scrollTo({ top: 0 });
}

function playShell(key, content) {
  cleanup();
  setTab(key);
  app.replaceChildren(h('div', { class: 'shell' }, [h('main', { class: 'view' }, content)]));
  window.scrollTo({ top: 0 });
}

function route() {
  if (!state.user) return;
  const [tab, id, sub] = location.hash.slice(1).split('/');
  if (state.loadError) return shell('home', 'PianoLabs', null, [failed(async () => { await loadAll(); route(); })]);
  switch (tab) {
    case 'bladmuziek': return id ? pieceView(id) : sheetsView();
    case 'leren': return id === 'raden' ? guessView() : id ? lessonView(id) : lessonsView();
    case 'tutorials': return id ? (sub === 'oefen' ? practicePiece(id) : tutorialView(id)) : tutorialsView();
    case 'instellingen': return settingsView();
    default: return homeView();
  }
}
window.addEventListener('hashchange', route);

/* ---------- Home ---------- */
function goalRing(sec, goalMin) {
  const C = 289;
  const frac = Math.min(1, sec / 60 / goalMin);
  const svg = `<svg class="ring" width="112" height="112" viewBox="0 0 112 112" role="img" aria-label="${Math.floor(sec / 60)} van ${goalMin} minuten"><circle cx="56" cy="56" r="46" fill="none" stroke="#FFD9D6" stroke-width="14"/><circle class="fill" cx="56" cy="56" r="46" fill="none" stroke="#FF3B30" stroke-width="14" stroke-linecap="round" stroke-dasharray="0 ${C}" transform="rotate(-90 56 56)"/><text x="56" y="64" text-anchor="middle" font-family="Anton, sans-serif" font-size="26" fill="#141414">${Math.floor(sec / 60)}/${goalMin}</text></svg>`;
  const el = h('div', { html: svg });
  requestAnimationFrame(() => requestAnimationFrame(() => { el.querySelector('.fill')?.setAttribute('stroke-dasharray', `${Math.max(0.01, frac * C)} ${C}`); }));
  return el;
}

function coverFor(p, k) {
  const col = COVER_COLORS[k % COVER_COLORS.length];
  const light = col === '#2C5BFF' || col === '#FF3B30' || col === '#141414';
  return h('div', { class: `cover${light ? ' light' : ''}`, style: `background:${col}`, html: `<i></i><i></i><i></i><i></i><i></i><svg class="note" viewBox="0 0 24 28" aria-hidden="true"><ellipse cx="8" cy="22" rx="6" ry="4.5" fill="${light ? '#fff' : '#141414'}" transform="rotate(-20 8 22)"/><rect x="12.4" y="2" width="2.4" height="20" fill="${light ? '#fff' : '#141414'}"/></svg>` });
}

function pieceCard(p, k, target) {
  const prog = progressOf('piece', p.id);
  return h('a', { class: 'card', href: target || `#bladmuziek/${p.id}` }, [
    coverFor(p, k),
    h('span', { class: `tag lv-${p.level}` }, levelName(p.level)),
    h('span', { class: 'mid' }, p.title),
    h('span', { class: 'small' }, p.composer || 'Onbekende componist'),
    prog?.status === 'done' ? h('span', { class: 'stars', html: starsHtml(prog.best_score, 18) }) : null,
  ]);
}

function stickerEl(s) {
  return h('div', { class: `sticker${s.got ? '' : ' locked'}${s.fresh ? ' new' : ''}` }, [
    h('b', { style: s.got ? `background:${s.color};color:${s.light ? '#fff' : '#141414'}` : '' }, [icon(s.got ? s.icon : 'lock')]),
    s.name,
  ]);
}

function homeView() {
  const lessons = state.lessons || [];
  const p = state.profile;
  const sec = todaySeconds(state.sessions);
  const goal = p.daily_goal || 10;
  const left = Math.max(0, Math.ceil(goal - sec / 60));
  const pts = points(state.progress);
  const lv = level(pts);
  const all = stickers(state);
  const got = all.filter(s => s.got);
  const shown = [...got, ...all.filter(s => !s.got)].slice(0, 6);

  const busy = state.progress.filter(x => x.status === 'started').slice(0, 2).map(x => {
    const isLesson = x.item_type === 'lesson';
    const item = isLesson ? lessons.find(l => l.id === x.item_id) : (state.pieces || []).find(y => y.id === x.item_id);
    if (!item) return null;
    const total = (isLesson ? item.steps : item.tutorial)?.length || 1;
    const href = isLesson ? `#leren/${item.id}` : `#tutorials/${item.id}/oefen`;
    return h('a', { class: `card go-card ${isLesson ? 'c-green' : 'c-blue'}`, href }, [
      h('div', { class: 'thumb', html: isLesson ? robotSvg('#141414', '#16C172', 'happy') : '<i class="ti ti-player-play" style="color:#2C5BFF"></i>' }),
      h('div', { class: 'grow' }, [
        h('span', { class: `tag${isLesson ? '' : ' white'}` }, isLesson ? `Les ${lessons.indexOf(item) + 1}` : 'Tutorial'),
        h('span', { class: 'mid' }, item.title),
        h('div', { class: 'bar' }, [h('i', { style: `width:${Math.round((Math.min(x.step, total) / total) * 100)}%` })]),
        h('span', { class: 'small' }, `Stap ${Math.min(x.step + 1, total)} van ${total}`),
      ]),
      h('span', { class: `btn ${isLesson ? '' : 'white'}` }, 'Verder'),
    ]);
  }).filter(Boolean);
  const nextLesson = lessons.find((l, k) => progressOf('lesson', l.id)?.status !== 'done' && (k === 0 || progressOf('lesson', lessons[k - 1].id)?.status === 'done'));

  shell('home', `Hoi ${p.display_name || ''}`.trim(), left > 0 ? `Nog ${left} ${left === 1 ? 'minuut' : 'minuten'} en je dagdoel is binnen.` : 'Je dagdoel is binnen. Lekker gespeeld!', [
    h('div', { class: 'grid-3' }, [
      h('div', { class: 'card goal' }, [goalRing(sec, goal), h('div', { style: 'display:flex;flex-direction:column;gap:4px' }, [h('span', { class: 'label' }, 'Dagdoel'), h('span', { class: 'mid' }, `${Math.floor(sec / 60)} minuten`), h('span', { class: 'small' }, `van de ${goal} vandaag`)])]),
      h('div', { class: 'card c-yellow' }, [
        h('div', { style: 'display:flex;align-items:center;gap:12px' }, [h('i', { class: 'ti ti-flame', style: 'color:#FF3B30', 'aria-hidden': 'true' }), h('span', { class: 'big' }, `${p.streak || 0} ${(p.streak || 0) === 1 ? 'dag' : 'dagen'}`)]),
        h('span', { class: 'small' }, 'op rij geoefend'),
        h('div', { class: 'week', 'aria-label': 'Dagen deze week' }, weekDays(state.sessions).map(d => h('span', { class: d.on ? 'on' : '' }, d.l))),
      ]),
      h('div', { class: 'card c-pink' }, [
        h('span', { class: 'label' }, 'Jouw niveau'),
        h('span', { class: 'big' }, `Niveau ${lv.lv}`),
        h('div', { class: 'bar', style: 'height:16px' }, [h('i', { style: `width:${lv.into}%` })]),
        h('span', { class: 'small' }, `${lv.into} van 100 punten. Nog ${100 - lv.into} tot niveau ${lv.lv + 1}.`),
      ]),
    ]),
    h('section', { class: 'section' }, [
      h('h2', {}, 'Verder waar je was'),
      busy.length ? h('div', { class: 'grid-2' }, busy) : empty({
        ico: 'player-play', title: 'Je bent nog nergens mee bezig',
        text: 'Zodra je een les of tutorial start, zie je hier waar je gebleven was.',
        action: nextLesson ? h('a', { class: 'btn small', href: `#leren/${nextLesson.id}` }, `Start ${nextLesson.title}`) : null,
      }),
    ]),
    h('section', { class: 'section' }, [
      h('div', { class: 'section-head' }, [h('h2', {}, 'Je stickers'), h('span', { class: 'small', style: 'font-weight:600' }, `${got.length} van ${all.length} verdiend`)]),
      h('div', { class: 'stickers' }, shown.map(stickerEl)),
    ]),
    h('section', { class: 'section' }, [
      h('div', { class: 'section-head' }, [h('h2', {}, 'Nieuw bij bladmuziek'), (state.pieces || []).length ? h('a', { class: 'small', href: '#bladmuziek', style: 'font-weight:600' }, 'Alles bekijken') : null]),
      (state.pieces || []).length ? h('div', { class: 'grid-3' }, state.pieces.slice(0, 3).map((x, k) => pieceCard(x, k))) : empty({ ico: 'music', title: 'Nog geen bladmuziek', text: 'Er komen binnenkort stukken bij. Elk stuk krijgt een niveau, een tutorial en een video.' }),
    ]),
  ]);
}

/* ---------- Bladmuziek ---------- */
let levelFilter = 'all';
let query = '';
function sheetsView() {
  if (!state.pieces) return shell('sheet', 'Bladmuziek', null, [skeletons(6)]);
  const all = state.pieces;
  const gridBox = h('div');
  const draw = () => {
    const l = all.filter(p => (levelFilter === 'all' || p.level === levelFilter) && (!query || `${p.title} ${p.composer}`.toLowerCase().includes(query)));
    gridBox.replaceChildren(l.length ? h('div', { class: 'grid-3' }, l.map(p => pieceCard(p, all.indexOf(p)))) : empty({
      ico: 'filter', title: query ? `Niks gevonden voor "${query}"` : `Nog niks op niveau ${levelName(levelFilter)}`,
      text: 'Probeer een ander woord of niveau. Er komen steeds nieuwe stukken bij.',
      action: h('button', { class: 'btn small', onclick: () => { levelFilter = 'all'; query = ''; sheetsView(); } }, 'Laat alles zien'),
    }));
  };
  const search = h('input', { 'aria-label': 'Zoek een stuk', placeholder: 'Zoek op titel of componist', value: query, oninput: e => { query = e.target.value.trim().toLowerCase(); draw(); } });
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Filter op niveau' }, [{ id: 'all', name: 'Alles' }, ...LEVELS].map(l => h('button', {
    class: 'chip', 'aria-pressed': String(levelFilter === l.id),
    style: levelFilter !== l.id && LEVEL_COLOR[l.id] && l.id !== 'makkelijk' ? `background:${LEVEL_COLOR[l.id]}` : '',
    onclick: () => { levelFilter = l.id; sheetsView(); },
  }, l.name)));
  const featured = all.find(p => p.level === 'gemiddeld' && p.tutorial?.length) || all[0];
  shell('sheet', 'Bladmuziek', 'Elk stuk heeft een niveau, een tutorial en een video.', all.length === 0 ? [empty({
    ico: 'music', title: 'Nog geen bladmuziek', text: 'Hier komen alle stukken te staan, van beginner tot gevorderd. Elk stuk krijgt een tutorial en een video van een echte pianist.',
  })] : [
    h('div', { class: 'rows' }, [h('label', { class: 'search' }, [icon('search'), search]), chips]),
    featured && levelFilter === 'all' && !query ? h('a', { class: 'feature', href: `#tutorials/${featured.id}` }, [
      coverFor(featured, all.indexOf(featured)),
      h('div', { style: 'flex:1 1 320px;display:flex;flex-direction:column;gap:8px' }, [h('span', { class: 'label', style: 'color:#FFC21A' }, 'Aanrader van Bas'), h('span', { class: 'big' }, featured.title), h('span', {}, `${featured.composer} · ${levelName(featured.level)} · ${(featured.tutorial || []).length} stappen in de tutorial`)]),
      h('span', { class: 'btn yellow' }, 'Oefen dit stuk'),
    ]) : null,
    gridBox,
  ]);
  draw();
}

function backLink(hash, text) { return h('a', { class: 'back', href: hash }, [icon('arrow-left', true), text]); }

function pieceView(id) {
  const p = state.pieces?.find(x => x.id === id);
  if (!p) return shell('sheet', 'Bladmuziek', null, [empty({ ico: 'music-off', title: 'Dit stuk bestaat niet (meer)', text: 'Misschien is het weggehaald.', action: h('a', { class: 'btn small', href: '#bladmuziek' }, 'Naar bladmuziek') })]);
  const url = sheetUrl(p.sheet_path);
  const isPdf = url && /\.pdf($|\?)/i.test(url);
  shell('sheet', p.title, p.composer, [
    h('div', { class: 'section' }, [
      backLink('#bladmuziek', 'Alle bladmuziek'),
      h('span', { class: `tag lv-${p.level}` }, levelName(p.level)),
      p.description ? h('p', { class: 'lead' }, p.description) : null,
      h('div', { class: 'actions' }, [
        p.tutorial?.length || p.youtube_id ? h('a', { class: 'btn', href: `#tutorials/${p.id}` }, [icon('player-play', true), 'Naar de tutorial']) : null,
        url ? h('a', { class: 'btn line', href: url, target: '_blank', rel: 'noopener' }, [icon('download', true), 'Download bladmuziek']) : null,
      ]),
    ]),
    url ? h('div', { class: 'sheet' }, [isPdf ? h('iframe', { src: url, title: `Bladmuziek ${p.title}` }) : h('img', { src: url, alt: `Bladmuziek van ${p.title}`, loading: 'lazy' })])
      : empty({ ico: 'file-music', title: 'De bladmuziek komt eraan', text: 'Dit stuk heeft nog geen bestand. De tutorial kun je wel al spelen als die er is.' }),
  ]);
}

/* ---------- Leren ---------- */
function lessonsView() {
  if (!state.lessons) return shell('learn', 'Leren', null, [skeletons(4)]);
  const lessons = state.lessons;
  const isDone = l => progressOf('lesson', l.id)?.status === 'done';
  const unlocked = k => k === 0 || isDone(lessons[k - 1]);
  const nowIdx = lessons.findIndex((l, k) => !isDone(l) && unlocked(k));
  const offs = [24, 160, 280, 160];
  const path = [];
  LEVELS.forEach(lv => {
    const group = lessons.filter(l => l.level === lv.id);
    if (!group.length) return;
    const doneN = group.filter(isDone).length;
    const open = unlocked(lessons.indexOf(group[0]));
    path.push(h('span', { class: 'tag', style: `background:${open ? '#141414' : LEVEL_COLOR[lv.id]};color:${open ? '#fff' : '#141414'};padding:8px 16px;font-size:15px;margin-top:16px` }, `${lv.name} · ${open ? `${doneN} van ${group.length} klaar` : 'nog op slot'}`));
    group.forEach(l => {
      const k = lessons.indexOf(l);
      const prog = progressOf('lesson', l.id);
      const cls = isDone(l) ? 'done' : k === nowIdx ? 'now' : unlocked(k) ? 'done' : 'locked';
      const isNow = k === nowIdx;
      const dot = h('span', { class: 'dot', html: isDone(l) ? '<i class="ti ti-check"></i>' : isNow ? '<i class="ti ti-player-play" style="font-size:24px"></i>' : '<i class="ti ti-lock"></i>' });
      const node = h(cls === 'locked' ? 'div' : 'a', {
        class: `node ${cls}`, style: `margin-left:${offs[k % offs.length]}px`,
        href: cls === 'locked' ? null : `#leren/${l.id}`, 'aria-label': cls === 'locked' ? `${l.title}, nog op slot` : null,
      }, [dot, h('span', { style: 'display:flex;flex-direction:column;gap:4px' }, [
        h('span', { class: 'name' }, `${k + 1}. ${l.title}`),
        isDone(l) ? h('span', { class: 'stars', html: starsHtml(prog.best_score || 1, 20) }) : isNow ? h('span', { class: 'small' }, `${l.intro} · ${(l.steps || []).length} stappen`) : null,
        isNow ? h('span', { class: 'btn small', style: 'align-self:flex-start' }, prog ? 'Verder' : 'Start les') : null,
      ])]);
      path.push(node);
    });
  });
  const doneCount = lessons.filter(isDone).length;
  const basText = lessons.length === 0 ? 'De lessen worden klaargezet. Kom zo terug!'
    : doneCount === 0 ? 'Hoi! Ik ben Bas. Begin bij les 1. Ik laat eerst iets zien, en daarna speel jij het na.'
      : doneCount === lessons.length ? 'Wauw, je hebt alle lessen gehaald! Probeer nu een stuk bij Bladmuziek.'
        : `Goed bezig! Je hebt ${doneCount} van de ${lessons.length} lessen gehaald. Op naar les ${nowIdx + 1}.`;

  shell('learn', 'Leren', 'Volg het pad. Elke les maakt de volgende open.', [
    h('div', { class: 'learn-wrap' }, [
      h('div', { class: 'path' }, lessons.length ? path : [empty({ ico: 'bulb', title: 'De lessen worden klaargezet', text: 'Kom zo terug, dan staan je eerste lessen hier.' })]),
      h('aside', { class: 'side' }, [
        h('div', { class: 'card' }, [h('div', { html: robotSvg('#141414', '#16C172', 'happy') }), h('p', {}, basText), h('span', { class: 'label' }, 'Bas, je leraar')]),
        h('div', { class: 'card c-ink' }, [
          h('span', { class: 'label', style: 'color:#16C172' }, 'Snel oefenen'),
          h('span', { class: 'mid' }, 'Noten raden'),
          h('p', { class: 'small' }, 'Bas speelt een noot, jij zoekt de toets. Twee minuten, en het telt mee voor je dagdoel.'),
          h('a', { class: 'btn green small', href: '#leren/raden' }, 'Speel 2 minuten'),
        ]),
      ]),
    ]),
  ]);
}

function modeChoice(onPick) {
  const current = state.profile.play_mode;
  const pick = mode => {
    if (mode !== current) updateProfile({ play_mode: mode }, true);
    audioCtx();
    onPick(mode);
  };
  return h('div', { class: 'section' }, [
    h('h2', {}, 'Hoe speel je vandaag?'),
    h('div', { class: 'grid-2', style: 'max-width:760px' }, [
      h('button', { class: 'card c-green', onclick: () => pick('microphone') }, [icon('microphone'), h('span', { class: 'mid' }, 'Op mijn piano'), h('span', { class: 'small' }, 'Ik heb een piano of keyboard. De app luistert mee via je microfoon.'), current === 'microphone' ? h('span', { class: 'tag' }, 'Vorige keer') : null]),
      h('button', { class: 'card c-yellow', onclick: () => pick('keyboard') }, [icon('keyboard'), h('span', { class: 'mid' }, 'Op mijn computer'), h('span', { class: 'small' }, 'Geen piano bij de hand. Speel met de toetsen A tot en met K, of klik op de toetsen.'), current === 'keyboard' ? h('span', { class: 'tag' }, 'Vorige keer') : null]),
    ]),
  ]);
}

function runPlayer(type, item, steps, backHash) {
  const box = h('div');
  playShell('play', [h('div', { class: 'section' }, [backLink(backHash, 'Terug'), h('h1', {}, item.title)]), box]);
  const prog = progressOf(type, item.id);
  const start = prog && prog.status !== 'done' ? Math.min(prog.step, steps.length - 1) : 0;
  const before = stickers(state).filter(s => s.got).map(s => s.id);
  box.replaceChildren(modeChoice(mode => {
    const pl = new Player(box, {
      item: { id: item.id, title: item.title, steps }, mode, startStep: start,
      fingerColors: state.profile.finger_colors !== false, basVoice: !!state.profile.bas_voice,
      onStep: i => { if (i > 0) saveProgress(type, item, { step: i, status: 'started' }); },
      onExit: () => go(backHash),
      onFinish: res => finish(type, item, res, before, backHash),
    });
    state.player = pl;
    box.previousElementSibling.hidden = true;
    const orig = pl.destroy.bind(pl);
    pl.destroy = () => { logPractice(type, item.id, pl.seconds()); orig(); };
  }));
}

async function finish(type, item, res, before, backHash) {
  const stars = starsFor(res.mistakes, res.total);
  const prevBest = progressOf(type, item.id)?.best_score || 0;
  const wasDone = progressOf(type, item.id)?.status === 'done';
  await saveProgress(type, item, { step: 0, status: 'done', stars });
  if (state.player) { const p = state.player; state.player = null; p.destroy(); }
  const earned = wasDone ? Math.max(0, (stars - prevBest) * 10) : 10 + stars * 10;
  const fresh = stickers(state).filter(s => s.got && !before.includes(s.id));
  const lessons = state.lessons || [];
  const nextL = type === 'lesson' ? lessons[lessons.indexOf(lessons.find(l => l.id === item.id)) + 1] : null;
  const t = res.seconds;
  playShell('done', [
    h('div', { class: 'done-wrap' }, [
      h('div', { class: 'done-main' }, [
        h('span', { class: 'tag' }, type === 'lesson' ? `Les ${lessons.findIndex(l => l.id === item.id) + 1} · ${item.title}` : item.title),
        h('h1', {}, type === 'lesson' ? 'Les klaar!' : 'Stuk gespeeld!'),
        h('div', { class: 'done-stars', html: starsHtml(stars, 72), role: 'img', 'aria-label': `${stars} van 3 sterren` }),
        h('p', { style: 'font-size:22px;max-width:40ch' }, stars === 3 ? 'Drie sterren: je speelde bijna alles in een keer goed.' : stars === 2 ? 'Twee sterren! Nog een paar foutjes, probeer het nog eens voor drie.' : 'Gehaald! Speel het nog een keer, dan gaat het vast nog beter.'),
        h('div', { class: 'stat-row' }, [
          h('div', { class: 'card' }, [h('span', { class: 'label' }, 'Punten'), h('span', { class: 'big' }, `+${earned}`)]),
          h('div', { class: 'card' }, [h('span', { class: 'label' }, 'Foutjes'), h('span', { class: 'big' }, String(res.mistakes))]),
          h('div', { class: 'card' }, [h('span', { class: 'label' }, 'Tijd'), h('span', { class: 'big' }, `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`)]),
        ]),
        h('div', { class: 'actions' }, [
          nextL ? h('a', { class: 'btn', href: `#leren/${nextL.id}` }, ['Naar les ', String(lessons.indexOf(nextL) + 1), icon('arrow-right', true)]) : h('a', { class: 'btn', href: backHash }, ['Terug', icon('arrow-right', true)]),
          h('button', { class: 'btn line', onclick: () => route() }, 'Nog een keer'),
        ]),
      ]),
      h('div', { class: 'done-side' }, [
        h('div', { html: robotSvg('#141414', '#ffffff', 'happy').replace('class="robot"', 'class="robot" style="width:200px;height:228px"') }),
        ...fresh.map(s => h('div', { class: 'card c-ink', style: 'flex-direction:row;align-items:center;gap:16px' }, [stickerEl({ ...s, fresh: true }), h('div', {}, [h('span', { class: 'label', style: 'color:#FF6FA8' }, 'Nieuwe sticker'), h('div', { class: 'mid' }, s.name)])])),
      ]),
    ]),
  ]);
  confetti();
}

function lessonView(id) {
  const lessons = state.lessons || [];
  const l = lessons.find(x => x.id === id);
  if (!l) return shell('learn', 'Leren', null, [empty({ ico: 'bulb-off', title: 'Deze les bestaat niet', text: 'Kies een les uit het overzicht.', action: h('a', { class: 'btn small', href: '#leren' }, 'Naar de lessen') })]);
  const k = lessons.indexOf(l);
  if (k > 0 && progressOf('lesson', lessons[k - 1].id)?.status !== 'done') {
    return shell('learn', 'Leren', null, [empty({ ico: 'lock', title: 'Deze les is nog op slot', text: `Haal eerst les ${k}: ${lessons[k - 1].title}.`, action: h('a', { class: 'btn small', href: `#leren/${lessons[k - 1].id}` }, `Naar les ${k}`) })]);
  }
  runPlayer('lesson', l, l.steps || [], '#leren');
}

/* ---------- Noten raden ---------- */
function guessView() {
  const NOTES = ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4'];
  const kbBox = h('div', { class: 'stage' }, [h('div', { class: 'stage-inner' })]);
  const bubble = h('div', { class: 'bubble' }, 'Ik speel een noot. Welke toets is het? Klik of speel hem.');
  const scoreEl = h('span', { class: 'big', style: 'color:#FFC21A' }, '0');
  const timeEl = h('span', { class: 'mid' }, '2:00');
  const startBtn = h('button', { class: 'btn yellow' }, [icon('player-play', true), 'Start']);
  const againBtn = h('button', { class: 'btn line' }, [icon('repeat', true), 'Speel de noot nog eens']);
  playShell('play', [
    h('div', { class: 'section' }, [backLink('#leren', 'Terug naar Leren'), h('h1', {}, 'Noten raden')]),
    h('div', { class: 'teacher' }, [h('div', { html: robotSvg() }), bubble, h('div', { class: 'combo' }, [scoreEl, h('span', { class: 'label' }, 'goed'), timeEl])]),
    kbBox,
    h('div', { class: 'rows' }, [startBtn, againBtn]),
  ]);
  let target = null, score = 0, running = false, endAt = 0, timer = null, started = 0;
  const kb = new Keyboard(kbBox.firstChild, { low: 'C4', high: 'B4', base: 'C4', onPress: m => {
    if (!running || target == null) return;
    if (m === target) { score++; scoreEl.textContent = String(score); bubble.textContent = 'Goed zo! Volgende...'; target = null; setTimeout(nextNote, 600); }
    else { bubble.textContent = `Niet deze. Luister nog eens.`; kb.flash(m, 'wrong', 300); setTimeout(() => playNote(target), 300); }
  } });
  const nextNote = () => { if (!running) return; target = toMidiSafe(NOTES[Math.floor(Math.random() * NOTES.length)]); playNote(target, 0.8); bubble.textContent = 'Welke noot was dit?'; };
  const stop = () => {
    running = false; clearInterval(timer);
    const secs = Math.round((Date.now() - started) / 1000);
    if (started) logPractice(null, null, secs);
    started = 0;
    kb.destroy();
  };
  state.guess = { stop };
  startBtn.onclick = () => {
    audioCtx();
    running = true; score = 0; scoreEl.textContent = '0'; started = Date.now(); endAt = Date.now() + 120000;
    startBtn.hidden = true;
    timer = setInterval(() => {
      const left = Math.max(0, Math.round((endAt - Date.now()) / 1000));
      timeEl.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
      if (left === 0) { bubble.textContent = `Klaar! Je had er ${score} goed. Druk op Start om het nog eens te proberen.`; running = false; clearInterval(timer); const secs = Math.round((Date.now() - started) / 1000); logPractice(null, null, secs); started = 0; startBtn.hidden = false; }
    }, 250);
    nextNote();
  };
  againBtn.onclick = () => { if (target != null) playNote(target, 0.8); };
}
const toMidiSafe = n => { const m = /^([A-G]#?)(\d)$/.exec(n); return (Number(m[2]) + 1) * 12 + ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'].indexOf(m[1]); };

/* ---------- Tutorials ---------- */
function tutorialsView() {
  if (!state.pieces) return shell('tut', 'Tutorials', null, [skeletons(6)]);
  const list = state.pieces.filter(p => p.tutorial?.length || p.youtube_id);
  shell('tut', 'Tutorials', 'Kijk hoe een echte pianist het speelt, en oefen het daarna stukje voor stukje.', [
    list.length ? h('div', { class: 'grid-3' }, list.map(p => pieceCard(p, state.pieces.indexOf(p), `#tutorials/${p.id}`)))
      : empty({ ico: 'movie', title: 'Nog geen tutorials', text: 'Zodra er bladmuziek bijkomt, komt er een tutorial bij met een video van een echte pianist.' }),
  ]);
}

function tutorialView(id) {
  const p = state.pieces?.find(x => x.id === id);
  if (!p) return shell('tut', 'Tutorials', null, [empty({ ico: 'movie-off', title: 'Deze tutorial bestaat niet', text: 'Kies er een uit het overzicht.', action: h('a', { class: 'btn small', href: '#tutorials' }, 'Naar tutorials') })]);
  const prog = progressOf('piece', p.id);
  const steps = (p.tutorial || []);
  const parts = steps.map((s, k) => ({ s, k })).filter(x => x.s.notes?.length);
  const reached = prog?.status === 'done' ? Infinity : (prog?.step || 0);
  const url = sheetUrl(p.sheet_path);
  shell('tut', p.title, p.composer, [
    h('div', { class: 'section' }, [backLink('#tutorials', 'Alle tutorials'), h('span', { class: `tag lv-${p.level}` }, levelName(p.level))]),
    h('div', { class: 'tut-top' }, [
      h('div', { class: 'tut-video' }, p.youtube_id ? [
        h('div', { class: 'video' }, [h('iframe', { src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(p.youtube_id)}?rel=0`, title: `${p.title} gespeeld op piano`, allow: 'accelerometer; encrypted-media; picture-in-picture', allowfullscreen: true, loading: 'lazy' })]),
        h('span', { class: 'small' }, 'Kijk eerst hoe een echte pianist het speelt. Daarna oefen je het stukje voor stukje.'),
      ] : [empty({ ico: 'movie-off', title: 'Nog geen video', text: 'De video voor dit stuk komt eraan. Je kunt wel al oefenen.' })]),
      parts.length ? h('div', { class: 'parts' }, [
        h('span', { class: 'mid' }, 'Stukjes'),
        ...parts.map((x, n) => {
          const done = x.k < reached;
          const now = !done && (n === 0 || parts[n - 1].k < reached);
          return h('div', { class: `part${done ? ' done' : now ? ' now' : ''}` }, [
            h('span', { class: 'n', html: done ? '<i class="ti ti-check sm"></i>' : now ? '<i class="ti ti-player-play sm"></i>' : String(n + 1) }),
            h('span', { style: 'display:flex;flex-direction:column' }, [h('span', { style: 'font-weight:600' }, `${n + 1}. ${x.s.say.split('.')[0].slice(0, 48)}`), h('span', { class: 'small' }, done ? 'Gehaald' : now ? 'Hier ben je' : `${x.s.notes.length} noten`)]),
          ]);
        }),
        h('a', { class: 'btn', href: `#tutorials/${p.id}/oefen`, style: 'align-self:flex-start;margin-top:8px' }, [icon('player-play', true), prog ? 'Verder oefenen' : 'Start met oefenen']),
      ]) : null,
    ]),
    url ? h('section', { class: 'section' }, [h('h2', {}, 'Bladmuziek'), h('div', { class: 'sheet' }, [h('img', { src: url, alt: `Bladmuziek van ${p.title}`, loading: 'lazy' })])]) : null,
  ]);
}

function practicePiece(id) {
  const p = state.pieces?.find(x => x.id === id);
  if (!p || !p.tutorial?.length) return go(`#tutorials/${id}`);
  runPlayer('piece', p, p.tutorial, `#tutorials/${p.id}`);
}

/* ---------- Instellingen ---------- */
function settingsView() {
  const p = state.profile;
  const avatar = h('span', { class: 'avatar', style: `background:${p.color}` }, (p.display_name || '?').slice(0, 1).toUpperCase());
  const nameIn = h('input', { class: 'input', id: 's-name', value: p.display_name || '', maxlength: 40 });
  const swatches = h('div', { class: 'swatches', role: 'group', 'aria-label': 'Kies jouw kleur' });
  const drawSw = () => swatches.replaceChildren(...AVATAR_COLORS.map(c => h('button', {
    'aria-label': `Kleur ${c}`, 'aria-pressed': String(p.color === c), style: `background:${c}`,
    onclick: () => { avatar.style.background = c; updateProfile({ color: c }); drawSw(); },
  })));
  drawSw();

  const options = h('div', { class: 'grid-2' });
  const drawOpt = () => options.replaceChildren(
    h('button', { class: 'option', 'aria-pressed': String(p.play_mode === 'microphone'), onclick: () => { updateProfile({ play_mode: 'microphone' }); drawOpt(); } }, [icon('microphone'), h('span', { class: 'mid', style: 'font-size:22px' }, 'Piano met microfoon'), h('span', { class: 'small' }, p.play_mode === 'microphone' ? 'Gekozen' : 'De app luistert mee')]),
    h('button', { class: 'option', 'aria-pressed': String(p.play_mode !== 'microphone'), onclick: () => { updateProfile({ play_mode: 'keyboard' }); drawOpt(); } }, [icon('keyboard'), h('span', { class: 'mid', style: 'font-size:22px' }, 'Computertoetsen'), h('span', { class: 'small' }, p.play_mode !== 'microphone' ? 'Gekozen' : 'A tot en met K')]),
  );
  drawOpt();

  const micOut = h('span', { class: 'small' });
  const micBtn = h('button', { class: 'btn white small' }, [icon('microphone', true), h('span', {}, 'Test je microfoon')]);
  micBtn.onclick = async () => {
    if (state.testMic) { state.testMic.stop(); state.testMic = null; micBtn.lastChild.textContent = 'Test je microfoon'; micOut.textContent = ''; return; }
    state.testMic = new Mic({ onNote: m => { micOut.textContent = `Ik hoor een ${toName(m).replace(/\d/, '').replace('#', 'is')}`; } });
    try { await state.testMic.start(); micBtn.lastChild.textContent = 'Stop de test'; micOut.textContent = 'Speel een toets op je piano...'; }
    catch { state.testMic = null; micOut.textContent = 'Geen toegang tot je microfoon. Sta het toe in je browser.'; }
  };

  const goals = h('div', { class: 'goal-chips chips', role: 'group', 'aria-label': 'Dagdoel' });
  const drawGoals = () => goals.replaceChildren(...[5, 10, 15, 20].map(m => h('button', { 'aria-pressed': String(p.daily_goal === m), onclick: () => { updateProfile({ daily_goal: m }); drawGoals(); } }, `${m} min`)));
  drawGoals();

  const soundSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Pianoklank', style: 'align-self:flex-start' });
  const drawSound = () => soundSeg.replaceChildren(...[['grand', 'Vleugel'], ['electric', 'Elektrisch'], ['toy', 'Speelgoed']].map(([v, n]) => h('button', {
    'aria-pressed': String((p.piano_sound || 'grand') === v),
    onclick: () => { updateProfile({ piano_sound: v }); drawSound(); audioCtx(); ['C4', 'E4', 'G4'].forEach((x, k) => setTimeout(() => playNote(x, 0.4), k * 180)); },
  }, n)));
  drawSound();

  const toggle = (label, hint, key) => {
    const sw = h('button', { class: 'switch', role: 'switch', 'aria-checked': String(p[key] !== false && !!p[key]), 'aria-label': label });
    sw.onclick = () => { const v = sw.getAttribute('aria-checked') !== 'true'; sw.setAttribute('aria-checked', String(v)); updateProfile({ [key]: v }); if (key === 'bas_voice' && v && 'speechSynthesis' in window) { const u = new SpeechSynthesisUtterance('Hoi, ik ben Bas!'); u.lang = 'nl-NL'; speechSynthesis.speak(u); } };
    return h('div', { class: 'toggle-row' }, [h('div', { style: 'display:flex;flex-direction:column' }, [h('span', { style: 'font-weight:600' }, label), h('span', { class: 'small' }, hint)]), sw]);
  };

  shell('set', 'Instellingen', null, [
    h('div', { class: 'settings-grid' }, [
      h('section', { class: 'panel' }, [
        h('span', { class: 'label', style: 'color:#FF6FA8' }, 'Account'),
        h('div', { style: 'display:flex;align-items:center;gap:16px' }, [avatar, h('div', {}, [h('div', { class: 'mid' }, p.display_name || ''), h('div', { class: 'small' }, state.user.email || '')])]),
        h('span', { style: 'font-weight:600;font-size:15px' }, 'Jouw kleur'),
        swatches,
        h('div', { class: 'field' }, [h('label', { for: 's-name' }, 'Je naam'), nameIn]),
        h('button', { class: 'btn white small', style: 'align-self:flex-start', onclick: async () => {
          const v = nameIn.value.trim();
          if (!v) return toast('Vul een naam in.');
          await updateProfile({ display_name: v });
          avatar.textContent = v.slice(0, 1).toUpperCase();
          toast('Je naam is aangepast.');
        } }, 'Bewaar naam'),
      ]),
      h('section', { class: 'panel' }, [
        h('span', { class: 'label', style: 'color:#16C172' }, 'Speelmanier'),
        options,
        h('p', { class: 'small' }, 'Je kunt dit ook bij elke les opnieuw kiezen.'),
        h('div', { class: 'actions' }, [micBtn, micOut]),
      ]),
      h('section', { class: 'panel' }, [
        h('span', { class: 'label', style: 'color:#FFC21A' }, 'Dagdoel'),
        h('p', {}, 'Hoeveel minuten wil je elke dag spelen?'),
        goals,
      ]),
      h('section', { class: 'panel' }, [
        h('span', { class: 'label', style: 'color:#7FA0FF' }, 'Geluid'),
        h('span', { style: 'font-weight:600;font-size:15px' }, 'Pianoklank'),
        soundSeg,
        toggle('Geluid aan', 'Zet uit als je stil wilt oefenen', 'sound_on'),
        toggle('Bas praat hardop', 'Bas leest zijn uitleg voor', 'bas_voice'),
        toggle('Vingerkleuren op de toetsen', 'Zet uit als je het zonder wilt proberen', 'finger_colors'),
      ]),
    ]),
    h('section', { class: 'panel' }, [
      h('span', { class: 'label' }, 'Spelen met je toetsenbord'),
      h('p', { class: 'small' }, 'Witte toetsen: A S D F G H J K L. Zwarte toetsen: W E T Y U O P. De A is de C.'),
    ]),
    h('div', {}, h('button', { class: 'btn red', onclick: async () => { await db.signOut(); state.user = null; history.replaceState(null, '', location.pathname); authView('login'); } }, [icon('logout', true), 'Uitloggen'])),
  ]);
}

/* ---------- Start ---------- */
async function start() {
  splash();
  const minWait = new Promise(r => setTimeout(r, 700));
  let session = null;
  try { session = await db.session(); } catch { /* offline */ }
  await minWait;
  onAuthChange((event, s) => {
    if (event === 'SIGNED_IN' && s?.user && !state.user) enter(s.user);
    if (event === 'PASSWORD_RECOVERY') newPasswordView();
  });
  if (session?.user) enter(session.user); else authView('signup');
}
start();
