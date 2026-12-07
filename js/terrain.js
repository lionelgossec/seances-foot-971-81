// Mode terrain : chrono qui survit à la navigation, au rechargement et au verrouillage du téléphone
import { db } from './store.js';

const KEY = 'sf-terrain';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
export const saved = () => read();
export function save(T) { try { localStorage.setItem(KEY, JSON.stringify({ sid: T.sid, i: T.i, end: T.end, left: T.left, run: T.run, at: Date.now() })); } catch { } }
export function clear() { try { localStorage.removeItem(KEY); } catch { } }

/* Rattrape le temps écoulé pendant que l'appli était fermée ou le téléphone verrouillé */
export function catchUp(T, list) {
  if (!T.run) return 0;
  let jumped = 0;
  while (T.i < list.length && Date.now() >= T.end) {
    T.i++; jumped++;
    if (T.i < list.length) T.end += list[T.i].dur * 60000;
  }
  if (T.i >= list.length) { T.run = false; T.left = 0; }
  else T.left = Math.max(0, Math.ceil((T.end - Date.now()) / 1000));
  return jumped;
}

/* Son et vibration */
let ac = null;
export function unlockAudio() { try { ac = ac || new AudioContext(); ac.resume(); } catch { } }
export function beep(times = 3, freq = 880) {
  try { ac = ac || new AudioContext(); for (let k = 0; k < times; k++) { const d = k * 0.3, o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = freq; o.connect(g); g.connect(ac.destination); g.gain.setValueAtTime(.3, ac.currentTime + d); o.start(ac.currentTime + d); o.stop(ac.currentTime + d + .2); } } catch { }
  try { navigator.vibrate && navigator.vibrate(times > 1 ? [300, 120, 300] : [150]); } catch { }
}

/* Écran de verrouillage : une piste audio quasi silencieuse rend la séance visible
   dans « lecture en cours », avec le bloc en titre et la barre de temps restant. */
let audio = null;
function silentWav() {
  const sr = 8000, n = sr * 2, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, (i % 2 ? 1 : -1), true);
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}
export function lockScreen(on, info) {
  const ms = navigator.mediaSession;
  if (!on) { if (audio) { audio.pause(); } if (ms) { ms.metadata = null; try { ms.setPositionState(); } catch { } ms.playbackState = 'none'; } return; }
  if (db.settings.lockScreen === false || !ms || typeof MediaMetadata === 'undefined') return;
  try {
    if (!audio) { audio = new Audio(silentWav()); audio.loop = true; audio.volume = 0.01; }
    if (audio.paused) audio.play().catch(() => { });
    ms.metadata = new MediaMetadata({ title: info.title, artist: info.sub, album: 'Séances Foot', artwork: [{ src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }] });
    ms.playbackState = info.run ? 'playing' : 'paused';
    if (info.dur > 0) ms.setPositionState({ duration: info.dur, position: Math.max(0, Math.min(info.dur, info.dur - info.left)), playbackRate: info.run ? 1 : 0.0001 });
  } catch { }
}
export function mediaHandlers(h) {
  const ms = navigator.mediaSession; if (!ms) return;
  const set = (a, f) => { try { ms.setActionHandler(a, f); } catch { } };
  set('play', h.play); set('pause', h.pause); set('nexttrack', h.next); set('previoustrack', h.prev);
}

/* Lecture des groupes collés depuis Groupes Foot : « Groupe 1 : Léo, Inès… » */
export function parseGroups(txt = '') {
  const out = {};
  String(txt).split(/\n+/).forEach(l => { const m = l.match(/^\s*(?:groupe|gr\.?|g)\s*(\d+)\s*[:\-–—]\s*(.+)$/i); if (m) out[+m[1]] = m[2].trim(); });
  return out;
}
