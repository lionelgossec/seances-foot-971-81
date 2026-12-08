// Mode terrain : chrono qui survit à la navigation, au rechargement et au verrouillage du téléphone
import { db } from './store.js';

const KEY = 'sf-terrain';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
export const saved = () => read();
export function save(T) { try { localStorage.setItem(KEY, JSON.stringify({ sid: T.sid, ends: T.ends, paused: T.paused, pausedAt: T.pausedAt, planned: T.planned, manual: !!T.manual, at: Date.now() })); } catch { } }
export function clear() { try { localStorage.removeItem(KEY); } catch { } }

/* Signaux : coup de sifflet (fichier audio, plus fort et joué même en arrière-plan),
   vibration (Android), annonce vocale et flash plein écran */
let ac = null, ready = false;
const SND = {};
function wav(parts) {
  const sr = 22050, total = parts.reduce((t, p) => t + p.d, 0), n = Math.floor(sr * total), buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  let k = 0;
  for (const p of parts) {
    const m = Math.floor(sr * p.d);
    for (let i = 0; i < m && k < n; i++, k++) {
      const t = i / sr, env = p.f ? Math.min(1, i / 300, (m - i) / 300) : 0;
      // sifflet : fréquence aiguë avec trille (roulement de la bille)
      const f = p.f * (1 + 0.035 * Math.sin(2 * Math.PI * 38 * t));
      const x = Math.sin(2 * Math.PI * f * t) * 0.75 + Math.sin(4 * Math.PI * f * t) * 0.18;
      v.setInt16(44 + k * 2, Math.max(-1, Math.min(1, x * env)) * 32000, true);
    }
  }
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}
function sounds() {
  if (SND.rot) return;
  SND.rot = wav([{ f: 2900, d: .55 }, { f: 0, d: .18 }, { f: 2900, d: .55 }, { f: 0, d: .18 }, { f: 2900, d: 1.1 }]);
  SND.warn = wav([{ f: 2400, d: .25 }, { f: 0, d: .15 }, { f: 2400, d: .25 }]);
  SND.unlock = wav([{ f: 0, d: .05 }]);
}
export const audioReady = () => ready;
export function unlockAudio() {
  sounds();
  try { ac = ac || new AudioContext(); ac.resume(); } catch { }
  if (!ready) { try { const a = new Audio(SND.unlock); a.volume = 1; a.play().then(() => { ready = true; }).catch(() => { }); } catch { } try { speechSynthesis.speak(new SpeechSynthesisUtterance(' ')); } catch { } }
}
function playSnd(name) { sounds(); try { const a = new Audio(SND[name]); a.volume = 1; a.play().catch(() => fallback()); } catch { fallback(); } }
function fallback() { try { ac = ac || new AudioContext(); for (let k = 0; k < 3; k++) { const d = k * 0.35, o = ac.createOscillator(), g = ac.createGain(); o.type = 'square'; o.frequency.value = 2900; o.connect(g); g.connect(ac.destination); g.gain.setValueAtTime(.6, ac.currentTime + d); o.start(ac.currentTime + d); o.stop(ac.currentTime + d + .28); } } catch { } }
export function speak(text) {
  if (db.settings.voice === false || !text) return;
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = 'fr-FR'; u.rate = 1; u.volume = 1; speechSynthesis.speak(u); } catch { }
}
export function alarm(kind, text) {
  playSnd(kind === 'warn' ? 'warn' : 'rot');
  try { navigator.vibrate && navigator.vibrate(kind === 'warn' ? [300, 150, 300] : [800, 200, 800, 200, 1200]); } catch { }
  if (text) setTimeout(() => speak(text), kind === 'warn' ? 900 : 3000);
  if (kind !== 'warn') { document.body.classList.add('alarm'); clearTimeout(alarm.t); alarm.t = setTimeout(() => document.body.classList.remove('alarm'), 8000); }
}
export function beep(times = 3) { alarm(times > 1 ? 'rot' : 'warn'); }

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
