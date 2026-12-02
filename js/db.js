// Data layer: Supabase (live) or an in-memory mock (?mock=1, for testing)
const SUPABASE_URL = 'https://ylvnwhlrusgjnamyqrpv.supabase.co';
const SUPABASE_KEY = 'sb_publishable_h9NtcE85icIRzhuDtyVEgA_xnBWwtPU';
const MOCK = new URLSearchParams(location.search).has('mock');

let sb = null;
async function client() {
  if (!sb) {
    const { createClient } = await import('@supabase/supabase-js');
    sb = createClient(SUPABASE_URL, SUPABASE_KEY);
  }
  return sb;
}

export function sheetUrl(path) {
  if (!path) return null;
  if (/^https?:/.test(path)) return path;
  return `${SUPABASE_URL}/storage/v1/object/public/sheets/${encodeURIComponent(path)}`;
}

function check({ data, error }) {
  if (error) throw error;
  return data;
}

const live = {
  async session() {
    const c = await client();
    const { data } = await c.auth.getSession();
    return data.session;
  },
  async signUp(name, email, password) {
    const c = await client();
    return check(await c.auth.signUp({
      email, password,
      options: { data: { display_name: name }, emailRedirectTo: location.origin + location.pathname },
    }));
  },
  async signIn(email, password) {
    const c = await client();
    return check(await c.auth.signInWithPassword({ email, password }));
  },
  async resetPassword(email) {
    const c = await client();
    return check(await c.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname }));
  },
  async updatePassword(password) {
    const c = await client();
    return check(await c.auth.updateUser({ password }));
  },
  async signOut() {
    const c = await client();
    await c.auth.signOut();
  },
  async profile(uid) {
    const c = await client();
    return check(await c.from('profiles').select('*').eq('id', uid).single());
  },
  async updateProfile(uid, patch) {
    const c = await client();
    return check(await c.from('profiles').update(patch).eq('id', uid).select().single());
  },
  async pieces() {
    const c = await client();
    return check(await c.from('pieces').select('*').order('created_at', { ascending: false }));
  },
  async lessons() {
    const c = await client();
    return check(await c.from('lessons').select('*').order('order_index'));
  },
  async progress(uid) {
    const c = await client();
    return check(await c.from('progress').select('*').eq('user_id', uid).order('updated_at', { ascending: false }));
  },
  async saveProgress(row) {
    const c = await client();
    return check(await c.from('progress').upsert({ ...row, updated_at: new Date().toISOString() }));
  },
  async sessions(uid) {
    const c = await client();
    const since = new Date(Date.now() - 7 * 864e5).toISOString();
    return check(await c.from('practice_sessions').select('seconds,created_at').eq('user_id', uid).gte('created_at', since));
  },
  async addSession(row) {
    const c = await client();
    return check(await c.from('practice_sessions').insert(row));
  },
};

// Mock data so the UI can be tested without a network
const mockState = {
  user: null,
  profile: { id: 'u1', display_name: 'Jim', play_mode: 'keyboard', sound_on: true, is_admin: true, streak: 3, last_practice: null, color: '#FFC21A', daily_goal: 10, piano_sound: 'grand', bas_voice: false, finger_colors: true },
  pieces: [],
  lessons: [],
  progress: [],
  sessions: [],
};
const mock = {
  async session() { return mockState.user ? { user: mockState.user } : null; },
  async signUp(name, email) { mockState.user = { id: 'u1', email }; mockState.profile.display_name = name; return { user: mockState.user, session: { user: mockState.user } }; },
  async signIn(email) { mockState.user = { id: 'u1', email }; return { user: mockState.user }; },
  async resetPassword() { return {}; },
  async updatePassword() { return {}; },
  async signOut() { mockState.user = null; },
  async profile() { return { ...mockState.profile }; },
  async updateProfile(uid, patch) { Object.assign(mockState.profile, patch); return { ...mockState.profile }; },
  async pieces() { return mockState.pieces; },
  async lessons() { return mockState.lessons; },
  async progress() { return mockState.progress; },
  async saveProgress(row) {
    const i = mockState.progress.findIndex(p => p.item_type === row.item_type && p.item_id === row.item_id);
    const r = { ...row, updated_at: new Date().toISOString() };
    if (i >= 0) mockState.progress[i] = r; else mockState.progress.unshift(r);
  },
  async sessions() { return mockState.sessions; },
  async addSession(row) { mockState.sessions.push({ ...row, created_at: new Date().toISOString() }); },
};

export const db = MOCK ? mock : live;
export const isMock = MOCK;
export { mockState };

export async function onAuthChange(cb) {
  if (MOCK) return;
  const c = await client();
  c.auth.onAuthStateChange((event, session) => cb(event, session));
}
