// Stars, points, level, stickers, week and finger numbers
import { toMidi } from './audio.js';

export const FINGER_COLORS = ['', '#FF3B30', '#FF7A1A', '#FFC21A', '#16C172', '#2C5BFF'];
export const FINGER_NAMES = ['', 'duim', 'wijsvinger', 'middelvinger', 'ringvinger', 'pink'];

export function starsFor(mistakes, total) {
  if (mistakes <= Math.max(1, Math.floor(total * 0.05))) return 3;
  if (mistakes <= Math.max(4, Math.floor(total * 0.2))) return 2;
  return 1;
}

export function points(progress) {
  return progress.reduce((sum, p) => sum + (p.status === 'done' ? 10 + 10 * (p.best_score || 1) : 0), 0);
}
export function level(pts) {
  const lv = Math.floor(pts / 100) + 1;
  return { lv, into: pts % 100, need: 100 };
}

const DAY = 864e5;
const dayKey = d => new Date(d).toLocaleDateString('sv-SE');
export function todaySeconds(sessions) {
  const today = dayKey(Date.now());
  return sessions.filter(s => dayKey(s.created_at) === today).reduce((a, s) => a + s.seconds, 0);
}
export function weekDays(sessions) {
  const now = new Date();
  const dow = (now.getDay() + 6) % 7; // 0 = maandag
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dow);
  const played = new Set(sessions.map(s => dayKey(s.created_at)));
  return ['M', 'D', 'W', 'D', 'V', 'Z', 'Z'].map((l, i) => ({ l, on: played.has(dayKey(monday.getTime() + i * DAY)) }));
}

export function stickers(state) {
  const { progress, lessons = [], profile } = state;
  const doneL = progress.filter(p => p.item_type === 'lesson' && p.status === 'done');
  const doneP = progress.filter(p => p.item_type === 'piece' && p.status === 'done');
  const slugDone = slug => { const l = lessons.find(x => x.slug === slug); return l && doneL.some(p => p.item_id === l.id); };
  const beginners = lessons.filter(l => l.level === 'beginner');
  const streak = profile?.streak || 0;
  return [
    { id: 'first', name: 'Eerste les', icon: 'star', color: '#FFC21A', got: doneL.length >= 1 },
    { id: 'perfect', name: 'Drie sterren', icon: 'check', color: '#16C172', got: progress.some(p => p.status === 'done' && p.best_score >= 3) },
    { id: 'piece', name: 'Eerste stuk', icon: 'music', color: '#2C5BFF', got: doneP.length >= 1, light: true },
    { id: 'streak3', name: '3 dagen op rij', icon: 'flame', color: '#FF7A1A', got: streak >= 3 },
    { id: 'streak5', name: '5 dagen op rij', icon: 'flame', color: '#FF6FA8', got: streak >= 5 },
    { id: 'streak7', name: 'Een hele week', icon: 'calendar-check', color: '#FF3B30', got: streak >= 7, light: true },
    { id: 'black', name: 'Zwarte toetsen', icon: 'keyboard', color: '#141414', got: slugDone('zwarte-toetsen'), light: true },
    { id: 'beginner', name: 'Alle beginnerslessen', icon: 'school', color: '#16C172', got: beginners.length > 0 && beginners.every(l => doneL.some(p => p.item_id === l.id)) },
    { id: 'five', name: '5 lessen', icon: 'trophy', color: '#FFC21A', got: doneL.length >= 5 },
    { id: 'all', name: 'Alle lessen', icon: 'crown', color: '#FF6FA8', got: lessons.length > 0 && doneL.length >= lessons.length },
    { id: 'pieces3', name: '3 stukken', icon: 'playlist', color: '#2C5BFF', got: doneP.length >= 3, light: true },
    { id: 'beethoven', name: 'Beethoven', icon: 'ear', color: '#FF7A1A', got: doneP.some(p => (state.pieces || []).find(x => x.id === p.item_id && /beethoven/i.test(x.composer))) },
  ];
}

const WHITE = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];
const whiteIdx = m => Math.floor(m / 12) * 7 + WHITE[m % 12];

// Simple right-hand fingering: start with the thumb on the lowest note and shift the hand when needed.
export function fingersFor(notes, given) {
  if (given && given.length === notes.length) return given;
  const ms = notes.map(toMidi);
  if (!ms.length) return [];
  let anchor = whiteIdx(Math.min(...ms.slice(0, 5)));
  return ms.map(m => {
    const w = whiteIdx(m);
    if (w < anchor) anchor = w;
    if (w - anchor > 4) anchor = w - 4;
    return w - anchor + 1;
  });
}
