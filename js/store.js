// Données : stockage local d'abord (hors ligne), synchronisation Supabase si configurée
import { SEED } from './seed.js';

const KEY = 'sf-data-v1', KEYS = 'sf-keys', SUPA = 'sf-supa';
const SUPA_LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
const now = () => new Date().toISOString();
const read = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { console.warn('Stockage plein ?', e); } };

const DEFAULT_SETTINGS = {
  slots: [
    { jour: 2, debut: '18:30', fin: '19:45', freq: 1, match: false },
    { jour: 6, debut: '10:00', fin: '11:30', freq: 1, match: true }
  ],
  pauses: [{ nom: 'Vacances de Noël', debut: '2026-12-19', fin: '2027-01-03' }],
  defaults: { eff: 40, educ: 5, at: 4, wd: 10, trans: 5, matchMin: 15, ech: 'Activation', themes: [], mat: ['Plots', 'Chasubles', 'Petits buts', 'Ballons'] },
  ai: { provider: 'openai', models: { openai: 'gpt-6-luna', gemini: 'gemini-3.8-flash' } },
  updated_at: null
};

export const db = read(KEY, null) || {
  exercises: SEED.map(e => ({ ...e, updated_at: '2026-12-06T00:00:00.000Z', _dirty: true })),
  sessions: [],
  settings: { ...DEFAULT_SETTINGS, updated_at: now(), _dirty: true },
  meta: { lastPull: null }
};
db.settings = { ...DEFAULT_SETTINGS, ...db.settings, defaults: { ...DEFAULT_SETTINGS.defaults, ...(db.settings || {}).defaults }, ai: { ...DEFAULT_SETTINGS.ai, ...(db.settings || {}).ai, models: { ...DEFAULT_SETTINGS.ai.models, ...((db.settings || {}).ai || {}).models } } };

const listeners = new Set();
export const onChange = f => listeners.add(f);
const emit = () => listeners.forEach(f => f());

export function save() { write(KEY, db); }
export const exercises = () => db.exercises.filter(e => !e.deleted);
export const sessions = () => db.sessions.filter(s => !s.deleted);
export const getEx = id => db.exercises.find(e => e.id === id && !e.deleted);
export const getSession = id => db.sessions.find(s => s.id === id && !s.deleted);

export function put(coll, obj) {
  const list = db[coll], i = list.findIndex(x => x.id === obj.id);
  const rec = { ...obj, updated_at: now(), _dirty: true };
  if (i >= 0) list[i] = rec; else list.push(rec);
  save(); schedule(); return rec;
}
export function remove(coll, id) {
  const r = db[coll].find(x => x.id === id);
  if (r) { r.deleted = true; r.updated_at = now(); r._dirty = true; save(); schedule(); }
}
export function setSettings(patch) {
  Object.assign(db.settings, patch, { updated_at: now(), _dirty: true });
  save(); schedule();
}

/* Clés API : uniquement sur cet appareil, jamais synchronisées */
export const keys = read(KEYS, { openai: '', gemini: '' });
export const saveKeys = () => write(KEYS, keys);

/* ---------- Supabase ---------- */
// Projet Supabase de Lionel (clé publique, protégée par les règles d'accès de la base)
const SUPA_DEFAULT = { url: 'https://uejllmtroinveuycglly.supabase.co', anon: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVlamxsbXRyb2ludmV1eWNnbGx5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY1NzY1NDAsImV4cCI6MjExMjE1MjU0MH0.2NQtVgzhfzEoT4d3mK8Cc9YhmVbKD8Ei44QoaN5ZM3g' };
const savedSupa = read(SUPA, null);
export const supaConf = savedSupa && savedSupa.url ? savedSupa : { ...SUPA_DEFAULT };
export const sync = { client: null, user: null, status: 'local', error: '' };
let timer = null;
const schedule = () => { clearTimeout(timer); timer = setTimeout(() => syncNow(), 1500); };

export async function initSupabase() {
  if (!supaConf.url || !supaConf.anon) { sync.status = 'local'; return; }
  try {
    const { createClient } = await import(SUPA_LIB);
    sync.client = createClient(supaConf.url, supaConf.anon, { auth: { persistSession: true, detectSessionInUrl: true } });
    const { data } = await sync.client.auth.getSession();
    sync.user = data.session ? data.session.user : null;
    sync.client.auth.onAuthStateChange((_e, s) => { sync.user = s ? s.user : null; if (sync.user) syncNow(); emit(); });
    sync.status = sync.user ? 'connecté' : 'non connecté';
    if (sync.user) await syncNow();
  } catch (e) { sync.status = 'hors ligne'; sync.error = String(e.message || e); }
  emit();
}
export function saveSupaConf(url, anon) { supaConf.url = url.trim(); supaConf.anon = anon.trim(); write(SUPA, supaConf); }
export async function login(email) {
  if (!sync.client) await initSupabase();
  if (!sync.client) throw new Error('Supabase non configuré');
  const { error } = await sync.client.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname } });
  if (error) throw error;
}
export async function logout() { if (sync.client) await sync.client.auth.signOut(); sync.user = null; sync.status = 'non connecté'; emit(); }

const strip = o => { const { _dirty, ...r } = o; return r; };
export async function syncNow() {
  if (!sync.client || !sync.user || !navigator.onLine) { if (sync.client && !navigator.onLine) sync.status = 'hors ligne'; return; }
  sync.status = 'synchronisation…'; emit();
  try {
    const uidU = sync.user.id;
    for (const coll of ['exercises', 'sessions']) {
      const dirty = db[coll].filter(r => r._dirty);
      if (dirty.length) {
        const { error } = await sync.client.from(coll).upsert(dirty.map(r => ({ id: r.id, user_id: uidU, data: strip(r), deleted: !!r.deleted, updated_at: r.updated_at })));
        if (error) throw error;
        dirty.forEach(r => delete r._dirty);
      }
    }
    if (db.settings._dirty) {
      const { error } = await sync.client.from('settings').upsert({ user_id: uidU, data: strip(db.settings), updated_at: db.settings.updated_at });
      if (error) throw error;
      delete db.settings._dirty;
    }
    const since = db.meta.lastPull || '1970-01-01T00:00:00Z', pulledAt = now();
    for (const coll of ['exercises', 'sessions']) {
      const { data, error } = await sync.client.from(coll).select('id,data,deleted,updated_at').gt('updated_at', since);
      if (error) throw error;
      for (const row of data) {
        const local = db[coll].find(x => x.id === row.id);
        if (!local || row.updated_at > local.updated_at) {
          const rec = { ...(row.data || {}), id: row.id, deleted: row.deleted, updated_at: row.updated_at };
          if (local) Object.assign(local, rec); else db[coll].push(rec);
        }
      }
    }
    const { data: st } = await sync.client.from('settings').select('data,updated_at').gt('updated_at', since).maybeSingle();
    if (st && (!db.settings.updated_at || st.updated_at > db.settings.updated_at)) Object.assign(db.settings, st.data, { updated_at: st.updated_at });
    db.meta.lastPull = pulledAt; save();
    sync.status = 'à jour'; sync.error = '';
  } catch (e) { sync.status = 'erreur'; sync.error = String(e.message || e); }
  emit();
}
addEventListener('online', () => syncNow());

/* Sauvegarde complète */
export const exportAll = () => JSON.stringify({ exercises: db.exercises.map(strip), sessions: db.sessions.map(strip), settings: strip(db.settings) }, null, 1);
export function importAll(txt) {
  const o = JSON.parse(txt);
  if (!Array.isArray(o.exercises)) throw new Error('Fichier non reconnu');
  for (const coll of ['exercises', 'sessions']) (o[coll] || []).forEach(r => {
    const i = db[coll].findIndex(x => x.id === r.id);
    const rec = { ...r, _dirty: true, updated_at: now() };
    if (i >= 0) db[coll][i] = rec; else db[coll].push(rec);
  });
  if (o.settings) Object.assign(db.settings, o.settings, { _dirty: true, updated_at: now() });
  save(); schedule();
}
