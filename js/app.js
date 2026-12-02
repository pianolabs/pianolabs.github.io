import { db, onAuthChange, sheetUrl } from './db.js';
import { h, icon, empty, skeletons, failed, toast, LEVELS, levelName } from './ui.js';
import { Player, ROBOT_SVG } from './player.js';
import { setSound, playNote, audioCtx } from './audio.js';
import { Mic } from './mic.js';
import { toName } from './audio.js';

const app = document.getElementById('app');
const TABS = [
  { id: 'home', icon: 'home', name: 'Home' },
  { id: 'bladmuziek', icon: 'music', name: 'Bladmuziek' },
  { id: 'leren', icon: 'bulb', name: 'Leren' },
  { id: 'tutorials', icon: 'movie', name: 'Tutorials' },
  { id: 'instellingen', icon: 'settings', name: 'Instellingen' },
];

const state = { user: null, profile: null, pieces: null, lessons: null, progress: [], sessions: [], loadError: false, player: null };

/* ---------- Splash ---------- */
function splash() {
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

function authView(mode = 'signup') {
  const isSignup = mode === 'signup';
  const msg = h('div', { role: 'alert' });
  const name = h('input', { class: 'input', id: 'f-name', autocomplete: 'nickname', required: isSignup });
  const email = h('input', { class: 'input', id: 'f-mail', type: 'email', autocomplete: 'email', required: true });
  const pass = h('input', { class: 'input', id: 'f-pass', type: 'password', autocomplete: isSignup ? 'new-password' : 'current-password', minlength: 6, required: true });
  const submit = h('button', { class: 'btn', type: 'submit' }, isSignup ? 'Account maken' : 'Inloggen');
  const show = (text, ok) => msg.replaceChildren(h('p', { class: `msg${ok ? ' ok' : ''}` }, text));

  const form = h('form', {
    novalidate: true,
    onsubmit: async e => {
      e.preventDefault();
      if (isSignup && !name.value.trim()) return show('Vul je naam in, dan weet ik hoe ik je moet noemen.');
      if (!email.value.includes('@')) return show('Vul je e-mailadres in.');
      if (pass.value.length < 6) return show('Kies een wachtwoord van minstens 6 tekens.');
      submit.disabled = true;
      submit.textContent = isSignup ? 'Account maken...' : 'Inloggen...';
      try {
        if (isSignup) {
          const res = await db.signUp(name.value.trim(), email.value.trim(), pass.value);
          if (!res.session) {
            show(`Bijna klaar. Ik heb een mail gestuurd naar ${email.value.trim()}. Klik op de link in die mail en log daarna in.`, true);
            submit.disabled = false; submit.textContent = 'Account maken';
            return;
          }
          await enter(res.session?.user || res.user);
        } else {
          const res = await db.signIn(email.value.trim(), pass.value);
          await enter(res.user);
        }
      } catch (err) {
        show(humanAuthError(err));
        submit.disabled = false;
        submit.textContent = isSignup ? 'Account maken' : 'Inloggen';
      }
    },
  }, [
    isSignup ? h('div', { class: 'field' }, [h('label', { for: 'f-name' }, 'Je naam'), name]) : null,
    h('div', { class: 'field' }, [h('label', { for: 'f-mail' }, 'E-mailadres'), email]),
    h('div', { class: 'field' }, [h('label', { for: 'f-pass' }, 'Wachtwoord'), pass]),
    msg,
    h('div', { class: 'actions' }, [
      h('button', { class: 'btn ghost', type: 'button', onclick: () => authView(isSignup ? 'login' : 'signup') }, isSignup ? 'Ik heb al een account' : 'Ik wil een nieuw account'),
      submit,
    ]),
    !isSignup ? h('button', {
      class: 'linkbtn', type: 'button', style: 'justify-self:start',
      onclick: async () => {
        if (!email.value.includes('@')) return show('Vul eerst je e-mailadres in, dan stuur ik je een link.');
        try { await db.resetPassword(email.value.trim()); show('Check je mail. Daar staat een link om een nieuw wachtwoord te kiezen.', true); }
        catch (err) { show(humanAuthError(err)); }
      },
    }, 'Wachtwoord vergeten?') : null,
  ]);

  app.replaceChildren(h('main', { class: 'auth view' }, [
    h('h1', {}, isSignup ? 'Welkom bij PianoLabs' : 'Fijn dat je er weer bent'),
    form,
  ]));
  (isSignup ? name : email).focus();
}

function newPasswordView() {
  const msg = h('div', { role: 'alert' });
  const pass = h('input', { class: 'input', id: 'f-new', type: 'password', autocomplete: 'new-password', minlength: 6 });
  app.replaceChildren(h('main', { class: 'auth view' }, [
    h('h1', {}, 'Kies een nieuw wachtwoord'),
    h('form', {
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
    }, [h('div', { class: 'field' }, [h('label', { for: 'f-new' }, 'Nieuw wachtwoord'), pass]), msg, h('div', { class: 'actions' }, [h('button', { class: 'btn', type: 'submit' }, 'Bewaar wachtwoord')])]),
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
  } catch {
    state.loadError = true;
  }
}

function progressOf(type, id) { return state.progress.find(p => p.item_type === type && p.item_id === id); }

async function saveProgress(type, item, { step, status }) {
  const prev = progressOf(type, item.id);
  const row = {
    user_id: state.user.id, item_type: type, item_id: item.id,
    step: Math.max(step, prev?.step || 0),
    status: prev?.status === 'done' ? 'done' : status,
    best_score: 0,
  };
  const i = state.progress.indexOf(prev);
  if (i >= 0) state.progress.splice(i, 1);
  state.progress.unshift({ ...row, updated_at: new Date().toISOString() });
  try { await db.saveProgress(row); } catch { toast('Je voortgang is niet opgeslagen. Check je internet.'); }
}

async function logPractice(type, id, seconds) {
  if (seconds < 10) return;
  state.sessions.push({ seconds, created_at: new Date().toISOString() });
  try {
    await db.addSession({ user_id: state.user.id, item_type: type, item_id: id, seconds });
    const today = new Date().toISOString().slice(0, 10);
    const p = state.profile;
    if (p.last_practice !== today) {
      const yesterday = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
      const streak = p.last_practice === yesterday ? p.streak + 1 : 1;
      state.profile = await db.updateProfile(p.id, { streak, last_practice: today });
    }
  } catch { /* practice log is best effort */ }
}

/* ---------- Shell ---------- */
async function enter(user) {
  state.user = user;
  splash();
  try {
    state.profile = await db.profile(user.id);
  } catch {
    state.profile = { id: user.id, display_name: user.email?.split('@')[0] || '', play_mode: 'keyboard', sound_on: true, streak: 0 };
  }
  setSound(state.profile.sound_on !== false);
  await loadAll();
  if (!location.hash) location.hash = '#home';
  route();
}

function dock(active) {
  const pill = h('span', { class: 'dock-pill', 'aria-hidden': 'true' });
  const nav = h('nav', { class: 'dock', 'aria-label': 'Hoofdmenu' }, [pill, ...TABS.map(t => h('button', {
    type: 'button', 'aria-label': t.name, 'aria-current': t.id === active ? 'page' : null,
    onclick: () => { location.hash = '#' + t.id; },
  }, [icon(t.icon), h('span', { class: 'tip' }, t.name)]))]);
  requestAnimationFrame(() => {
    const btn = nav.querySelector('[aria-current="page"]');
    if (btn) pill.style.transform = `translateX(${btn.offsetLeft}px)`;
  });
  return nav;
}

function shell(tab, title, content) {
  state.player?.destroy();
  state.player = null;
  state.testMic?.stop();
  state.testMic = null;
  const prevDock = app.querySelector('.dock');
  const d = dock(tab);
  if (prevDock) {
    // keep the pill sliding from where it was
    const prevPill = prevDock.querySelector('.dock-pill');
    d.querySelector('.dock-pill').style.transform = prevPill.style.transform;
  }
  app.replaceChildren(h('div', { class: 'shell' }, [
    h('header', { class: 'topbar' }, [h('h1', {}, title), d]),
    h('main', { class: 'view' }, content),
  ]));
  document.title = `${title} | PianoLabs`;
  window.scrollTo({ top: 0 });
}

function route() {
  if (!state.user) return;
  const [tab, id] = location.hash.slice(1).split('/');
  if (state.loadError) {
    return shell(tab || 'home', 'PianoLabs', [failed(async () => { await loadAll(); route(); })]);
  }
  switch (tab) {
    case 'bladmuziek': return id ? pieceView(id) : sheetsView();
    case 'leren': return id ? lessonView(id) : lessonsView();
    case 'tutorials': return id ? tutorialView(id) : tutorialsView();
    case 'instellingen': return settingsView();
    default: return homeView();
  }
}
window.addEventListener('hashchange', route);

/* ---------- Home ---------- */
function homeView() {
  const lessons = state.lessons || [];
  const doneLessons = lessons.filter(l => progressOf('lesson', l.id)?.status === 'done').length;
  const minutes = Math.round(state.sessions.reduce((a, s) => a + s.seconds, 0) / 60);
  const piecesPlayed = state.progress.filter(p => p.item_type === 'piece').length;

  const stats = h('div', { class: 'stats' }, [
    stat('Dagen op rij', state.profile.streak || 0),
    stat('Minuten deze week', minutes),
    stat('Lessen klaar', `${doneLessons}/${lessons.length}`),
    stat('Stukken geoefend', piecesPlayed),
  ]);

  const busy = state.progress.filter(p => p.status === 'started').slice(0, 3).map(p => {
    const item = p.item_type === 'lesson' ? lessons.find(l => l.id === p.item_id) : (state.pieces || []).find(x => x.id === p.item_id);
    if (!item) return null;
    const total = (p.item_type === 'lesson' ? item.steps : item.tutorial)?.length || 1;
    return h('button', { class: 'card', onclick: () => { location.hash = p.item_type === 'lesson' ? `#leren/${item.id}` : `#tutorials/${item.id}`; } }, [
      h('span', { class: 'tag' }, p.item_type === 'lesson' ? 'Les' : 'Tutorial'),
      h('h3', {}, item.title),
      h('div', { class: 'row' }, [`Stap ${Math.min(p.step + 1, total)} van ${total}`]),
      h('div', { class: 'bar' }, [h('i', { style: `width:${Math.round((p.step / total) * 100)}%` })]),
    ]);
  }).filter(Boolean);

  const nextLesson = lessons.find(l => progressOf('lesson', l.id)?.status !== 'done');
  const newest = (state.pieces || []).slice(0, 3);

  shell('home', `Welkom ${state.profile.display_name || ''}`.trim(), [
    h('section', { class: 'section' }, [stats]),
    h('section', { class: 'section' }, [
      h('div', { class: 'section-head' }, [h('h2', {}, 'Verder waar je was')]),
      busy.length ? h('div', { class: 'grid' }, busy) : empty({
        ico: 'player-play', title: 'Je bent nog nergens mee bezig',
        text: 'Zodra je een les of tutorial start, zie je hier waar je gebleven was.',
        action: nextLesson ? h('button', { class: 'btn small dark', onclick: () => { location.hash = `#leren/${nextLesson.id}`; } }, ['Start ', nextLesson.title]) : null,
      }),
    ]),
    nextLesson ? h('section', { class: 'section' }, [
      h('div', { class: 'section-head' }, [h('h2', {}, 'Je volgende les')]),
      h('div', { class: 'grid' }, [lessonCard(nextLesson, lessons.indexOf(nextLesson))]),
    ]) : null,
    h('section', { class: 'section' }, [
      h('div', { class: 'section-head' }, [h('h2', {}, 'Nieuw bij bladmuziek'), newest.length ? h('button', { class: 'linkbtn', onclick: () => { location.hash = '#bladmuziek'; } }, 'Alles bekijken') : null]),
      newest.length ? h('div', { class: 'grid' }, newest.map(pieceCard)) : empty({
        ico: 'music', title: 'Nog geen bladmuziek',
        text: 'Er komen binnenkort stukken bij. Elk stuk krijgt een niveau, een tutorial en een video.',
      }),
    ]),
  ]);
}
function stat(label, num) {
  return h('div', { class: 'stat' }, [h('span', { class: 'label' }, label), h('span', { class: 'num' }, String(num))]);
}

/* ---------- Bladmuziek ---------- */
let levelFilter = 'all';
function pieceCard(p) {
  const prog = progressOf('piece', p.id);
  return h('button', { class: 'card', onclick: () => { location.hash = `#bladmuziek/${p.id}`; } }, [
    h('span', { class: `tag${prog?.status === 'done' ? ' done' : ''}` }, prog?.status === 'done' ? 'Gespeeld' : levelName(p.level)),
    h('h3', {}, p.title),
    h('div', { class: 'row' }, [p.composer || 'Onbekende componist']),
  ]);
}

function sheetsView() {
  if (!state.pieces) return shell('bladmuziek', 'Bladmuziek', [skeletons(6)]);
  const list = state.pieces.filter(p => levelFilter === 'all' || p.level === levelFilter);
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Filter op niveau' },
    [{ id: 'all', name: 'Alles' }, ...LEVELS].map(l => h('button', {
      class: 'chip', 'aria-pressed': String(levelFilter === l.id),
      onclick: () => { levelFilter = l.id; sheetsView(); },
    }, l.name)));
  shell('bladmuziek', 'Bladmuziek', [
    chips,
    state.pieces.length === 0 ? empty({
      ico: 'music', title: 'Nog geen bladmuziek',
      text: 'Hier komen alle stukken te staan, van beginner tot gevorderd. Elk stuk krijgt ook een tutorial en een video van een echte pianist.',
    }) : list.length === 0 ? empty({
      ico: 'filter', title: `Nog niks op niveau ${levelName(levelFilter)}`,
      text: 'Kies een ander niveau, of kijk later nog eens.',
      action: h('button', { class: 'btn small dark', onclick: () => { levelFilter = 'all'; sheetsView(); } }, 'Laat alles zien'),
    }) : h('div', { class: 'grid' }, list.map(pieceCard)),
  ]);
}

function pieceView(id) {
  const p = state.pieces?.find(x => x.id === id);
  if (!p) return shell('bladmuziek', 'Bladmuziek', [empty({ ico: 'music-off', title: 'Dit stuk bestaat niet (meer)', text: 'Misschien is het weggehaald.', action: backBtn('#bladmuziek', 'Naar bladmuziek') })]);
  const url = sheetUrl(p.sheet_path);
  const isPdf = url && /\.pdf($|\?)/i.test(url);
  shell('bladmuziek', 'Bladmuziek', [
    backBtn('#bladmuziek', 'Alle bladmuziek'),
    h('div', { class: 'detail-head' }, [
      h('span', { class: 'tag' }, levelName(p.level)),
      h('h2', {}, p.title),
      p.composer ? h('p', { class: 'muted' }, p.composer) : null,
      p.description ? h('p', { class: 'lead' }, p.description) : null,
      h('div', { class: 'actions' }, [
        p.tutorial?.length || p.youtube_id ? h('button', { class: 'btn dark', onclick: () => { location.hash = `#tutorials/${p.id}`; } }, [icon('player-play'), 'Naar de tutorial']) : null,
        url ? h('a', { class: 'btn ghost', href: url, target: '_blank', rel: 'noopener' }, [icon('download'), 'Download bladmuziek']) : null,
      ]),
    ]),
    url ? h('div', { class: 'sheet' }, [isPdf ? h('iframe', { src: url, title: `Bladmuziek ${p.title}` }) : h('img', { src: url, alt: `Bladmuziek van ${p.title}`, loading: 'lazy' })])
      : empty({ ico: 'file-music', title: 'De bladmuziek komt eraan', text: 'Dit stuk heeft nog geen bestand. De tutorial kun je wel al spelen als die er is.' }),
  ]);
}

function backBtn(hash, text) {
  return h('button', { class: 'back', onclick: () => { location.hash = hash; } }, [icon('arrow-left', true), text]);
}

/* ---------- Leren ---------- */
function lessonCard(l, idx) {
  const prog = progressOf('lesson', l.id);
  const total = l.steps?.length || 1;
  return h('button', { class: 'card', onclick: () => { location.hash = `#leren/${l.id}`; } }, [
    h('span', { class: `tag${prog?.status === 'done' ? ' done' : ''}` }, prog?.status === 'done' ? 'Klaar' : `Les ${idx + 1}`),
    h('h3', {}, l.title),
    h('div', { class: 'row' }, [l.intro]),
    prog && prog.status !== 'done' ? h('div', { class: 'bar' }, [h('i', { style: `width:${Math.round((prog.step / total) * 100)}%` })]) : null,
  ]);
}

function lessonsView() {
  if (!state.lessons) return shell('leren', 'Leren', [skeletons(6)]);
  const lessons = state.lessons;
  shell('leren', 'Leren', [
    h('div', { class: 'teacher section' }, [h('div', { html: ROBOT_SVG }), h('div', { class: 'bubble' }, 'Hoi! Ik ben Bas. In elke les laat ik eerst iets zien, en daarna speel jij het na. Begin bij les 1.')]),
    lessons.length === 0 ? empty({ ico: 'bulb', title: 'De lessen worden klaargezet', text: 'Kom zo terug, dan staan je eerste lessen hier.' }) :
      LEVELS.map(lv => {
        const group = lessons.filter(l => l.level === lv.id);
        if (!group.length) return null;
        return h('section', { class: 'section' }, [
          h('div', { class: 'section-head' }, [h('h2', {}, lv.name)]),
          h('div', { class: 'grid' }, group.map(l => lessonCard(l, lessons.indexOf(l)))),
        ]);
      }),
  ]);
}

function modeChoice(onPick) {
  const current = state.profile.play_mode;
  const pick = mode => {
    if (mode !== current) db.updateProfile(state.profile.id, { play_mode: mode }).then(p => { state.profile = p; }).catch(() => {});
    state.profile.play_mode = mode;
    audioCtx();
    onPick(mode);
  };
  return h('div', { class: 'section' }, [
    h('h3', { style: 'margin-bottom:16px' }, 'Hoe speel je vandaag?'),
    h('div', { class: 'choice' }, [
      h('button', { class: 'card', onclick: () => pick('microphone') }, [
        icon('microphone'), h('h3', {}, 'Op mijn piano'),
        h('div', { class: 'row' }, 'Ik heb een piano of keyboard. De app luistert mee via je microfoon.'),
        current === 'microphone' ? h('span', { class: 'tag' }, 'Vorige keer') : null,
      ]),
      h('button', { class: 'card', onclick: () => pick('keyboard') }, [
        icon('keyboard'), h('h3', {}, 'Op mijn computer'),
        h('div', { class: 'row' }, 'Geen piano bij de hand. Je speelt met de toetsen A tot en met K, of je klikt op de toetsen.'),
        current === 'keyboard' ? h('span', { class: 'tag' }, 'Vorige keer') : null,
      ]),
    ]),
  ]);
}

function runPlayer(container, type, item, steps) {
  const prog = progressOf(type, item.id);
  const start = prog && prog.status !== 'done' ? Math.min(prog.step, steps.length - 1) : 0;
  container.replaceChildren(modeChoice(mode => {
    const p = new Player(container, {
      item: { id: item.id, title: item.title, steps },
      mode, startStep: start,
      onSave: r => saveProgress(type, item, r),
      onExit: () => { location.hash = type === 'lesson' ? '#leren' : `#tutorials`; },
    });
    state.player = p;
    const origDestroy = p.destroy.bind(p);
    p.destroy = () => { logPractice(type, item.id, p.seconds()); origDestroy(); };
  }));
}

function lessonView(id) {
  const l = state.lessons?.find(x => x.id === id);
  if (!l) return shell('leren', 'Leren', [empty({ ico: 'bulb-off', title: 'Deze les bestaat niet', text: 'Kies een les uit het overzicht.', action: backBtn('#leren', 'Naar de lessen') })]);
  const box = h('div');
  shell('leren', 'Leren', [
    backBtn('#leren', 'Alle lessen'),
    h('div', { class: 'detail-head' }, [h('span', { class: 'tag' }, `Les ${state.lessons.indexOf(l) + 1} · ${levelName(l.level)}`), h('h2', {}, l.title), h('p', { class: 'lead' }, l.intro)]),
    box,
  ]);
  runPlayer(box, 'lesson', l, l.steps || []);
}

/* ---------- Tutorials ---------- */
function tutorialsView() {
  if (!state.pieces) return shell('tutorials', 'Tutorials', [skeletons(6)]);
  const list = state.pieces.filter(p => p.tutorial?.length || p.youtube_id);
  shell('tutorials', 'Tutorials', [
    h('p', { class: 'lead section' }, 'Bij elk stuk: eerst speelt het toetsenbord een stukje voor, dan herhaal jij het. En je kijkt hoe een echte pianist het speelt.'),
    list.length ? h('div', { class: 'grid' }, list.map(p => {
      const prog = progressOf('piece', p.id);
      return h('button', { class: 'card', onclick: () => { location.hash = `#tutorials/${p.id}`; } }, [
        h('span', { class: `tag${prog?.status === 'done' ? ' done' : ''}` }, prog?.status === 'done' ? 'Klaar' : levelName(p.level)),
        h('h3', {}, p.title),
        h('div', { class: 'row' }, [p.youtube_id ? [icon('movie', true), ' Met video'] : null, p.tutorial?.length ? ` ${p.tutorial.length} stappen` : null].flat()),
      ]);
    })) : empty({ ico: 'movie', title: 'Nog geen tutorials', text: 'Zodra er bladmuziek bijkomt, maak ik er een tutorial bij met een video van een echte pianist.' }),
  ]);
}

function tutorialView(id) {
  const p = state.pieces?.find(x => x.id === id);
  if (!p) return shell('tutorials', 'Tutorials', [empty({ ico: 'movie-off', title: 'Deze tutorial bestaat niet', text: 'Kies er een uit het overzicht.', action: backBtn('#tutorials', 'Naar tutorials') })]);
  const box = h('div');
  shell('tutorials', 'Tutorials', [
    backBtn('#tutorials', 'Alle tutorials'),
    h('div', { class: 'detail-head' }, [h('span', { class: 'tag' }, levelName(p.level)), h('h2', {}, p.title), p.composer ? h('p', { class: 'muted' }, p.composer) : null]),
    p.youtube_id ? h('section', { class: 'section' }, [
      h('div', { class: 'section-head' }, [h('h3', {}, 'Zo klinkt het')]),
      h('div', { class: 'video' }, [h('iframe', {
        src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(p.youtube_id)}?rel=0`,
        title: `${p.title} gespeeld op piano`, allow: 'accelerometer; encrypted-media; picture-in-picture', allowfullscreen: true, loading: 'lazy',
      })]),
    ]) : null,
    h('section', { class: 'section' }, [
      h('div', { class: 'section-head' }, [h('h3', {}, 'Oefen stap voor stap')]),
      p.tutorial?.length ? box : empty({ ico: 'tools', title: 'De stappen komen eraan', text: 'Bekijk alvast de video. De oefenstappen voor dit stuk worden nog gemaakt.' }),
    ]),
  ]);
  if (p.tutorial?.length) runPlayer(box, 'piece', p, p.tutorial);
}

/* ---------- Instellingen ---------- */
function settingsView() {
  const p = state.profile;
  const nameIn = h('input', { class: 'input', id: 's-name', value: p.display_name || '', maxlength: 40 });
  const saveName = h('button', { class: 'btn small dark', onclick: async () => {
    const v = nameIn.value.trim();
    if (!v) return toast('Vul een naam in.');
    try { state.profile = await db.updateProfile(p.id, { display_name: v }); toast('Je naam is aangepast.'); }
    catch { toast('Opslaan lukte niet. Probeer het nog een keer.'); }
  } }, 'Bewaar naam');

  const seg = (opts, value, onChange) => {
    const wrap = h('div', { class: 'seg', role: 'group' });
    const draw = v => wrap.replaceChildren(...opts.map(o => h('button', {
      type: 'button', 'aria-pressed': String(o.id === v),
      onclick: () => { draw(o.id); onChange(o.id); },
    }, [icon(o.icon, true), o.name])));
    draw(value);
    return wrap;
  };
  const savePatch = async patch => {
    Object.assign(state.profile, patch);
    try { state.profile = await db.updateProfile(p.id, patch); } catch { toast('Opslaan lukte niet. Probeer het nog een keer.'); }
  };

  const micOut = h('span', { class: 'muted' });
  const micBtn = h('button', { class: 'btn small', onclick: async () => {
    if (state.testMic) { state.testMic.stop(); state.testMic = null; micBtn.lastChild.textContent = 'Test je microfoon'; micOut.textContent = ''; return; }
    state.testMic = new Mic({ onNote: m => { micOut.textContent = `Ik hoor een ${toName(m).replace(/\d/, '')}`; } });
    try { await state.testMic.start(); micBtn.lastChild.textContent = 'Stop de test'; micOut.textContent = 'Speel een toets op je piano...'; }
    catch { state.testMic = null; micOut.textContent = 'Geen toegang tot je microfoon. Sta het toe in je browser.'; }
  } }, [icon('microphone', true), h('span', {}, 'Test je microfoon')]);

  shell('instellingen', 'Instellingen', [
    h('div', { class: 'settings' }, [
      h('section', { class: 'setting' }, [
        h('span', { class: 'label' }, 'Account'),
        h('div', { class: 'field' }, [h('label', { for: 's-name' }, 'Je naam'), nameIn]),
        h('div', {}, saveName),
        h('p', { class: 'muted' }, `Ingelogd als ${state.user.email || ''}`),
      ]),
      h('section', { class: 'setting' }, [
        h('span', { class: 'label' }, 'Speelmanier'),
        seg([{ id: 'keyboard', name: 'Computer', icon: 'keyboard' }, { id: 'microphone', name: 'Piano met microfoon', icon: 'microphone' }], p.play_mode, v => savePatch({ play_mode: v })),
        h('p', { class: 'muted' }, 'Je kunt dit ook bij elke les opnieuw kiezen.'),
        h('div', { class: 'actions', style: 'margin-top:0' }, [micBtn, micOut]),
      ]),
      h('section', { class: 'setting' }, [
        h('span', { class: 'label' }, 'Geluid'),
        seg([{ id: 'on', name: 'Aan', icon: 'volume' }, { id: 'off', name: 'Uit', icon: 'volume-off' }], p.sound_on === false ? 'off' : 'on', v => {
          setSound(v === 'on'); savePatch({ sound_on: v === 'on' }); if (v === 'on') playNote('C5');
        }),
      ]),
      h('section', { class: 'setting' }, [
        h('span', { class: 'label' }, 'Spelen met je toetsenbord'),
        h('p', { class: 'muted' }, 'Witte toetsen: A S D F G H J K L. Zwarte toetsen: W E T Y U O P. De A is de C.'),
      ]),
      h('div', {}, h('button', { class: 'btn dark', onclick: async () => { await db.signOut(); location.hash = ''; state.user = null; authView('login'); } }, [icon('logout'), 'Uitloggen'])),
    ]),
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
