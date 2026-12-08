// Séances Foot : interface
import * as st from './store.js';
import { db, put, remove, getSession, exercises, sessions, uid, keys, sync } from './store.js';
import { timing, blocks, occurrences, rulePlan, recentIds, labelDate, fromMin, toMin, isoDate, slotDur, normalizeExercise } from './logic.js';
import { schemaSVG, mountEditor, schemaPNG } from './editor.js';
import { hasAI, aiSession, aiExercise, aiConvert, aiRefine, testAI, DEFAULT_MODELS } from './ai.js';
import { ic } from './icons.js';
import * as TR from './terrain.js';

export const APP_VERSION = '2.1';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const JOURS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
const BASE_THEMES = ['Motricité', 'Conduite', 'Passe', 'Contrôle', 'Tir', 'Duel', 'Jeu collectif'];
const ECH_TYPES = ['Activation', 'Relais sans ballon', 'Relais avec ballon', 'Ludique'];
const AT_TYPES = ['Technique', 'Ludique'];
const MAT = ['Plots', 'Chasubles', 'Petits buts', 'Piquets', 'Cerceaux', 'Ballons'];
const LIM = { eff: [4, 80, 1], educ: [1, 12, 1], at: [1, 6, 1], duree: [30, 150, 5], wd: [5, 25, 1], trans: [0, 10, 1], dat: [0, 25, 1], matchMin: [5, 30, 1], exduree: [3, 30, 1] };
const LABELS = { eff: 'enfants', educ: 'éducateurs', at: 'ateliers', duree: 'minutes', wd: 'minutes', trans: 'minutes', dat: 'minutes', matchMin: 'minutes', exduree: 'minutes' };
const TITLES = { exercices: 'Exercices', exercice: 'Fiche exercice', exedit: 'Exercice', exia: 'Assistant IA', import: 'Importer un fichier', seances: 'Séances', demande: 'Nouvelle séance', proposition: 'Proposition', seance: 'Séance', terrain: 'Mode terrain', reglages: 'Réglages' };
const TABS = ['exercices', 'seances', 'reglages'];

const iaInit = (mode = 'decrire') => ({ mode, ex: null, chat: [], img: null, txt: '', busy: false });
const S = { view: 'exercices', p: {}, tab: 'exercices', q: '', filter: 'Tous', draft: null, exDraft: null, busy: '', ia: iaInit(), tools: null };
const themes = () => [...new Set([...BASE_THEMES, ...exercises().map(e => e.theme).filter(Boolean)])];
const toValidate = () => exercises().filter(e => e.statut === 'a_valider');
/* Un exercice supprimé reste lisible dans les séances qui l'utilisent */
const getEx = id => db.exercises.find(e => e.id === id && !e.deleted);
const exAny = id => db.exercises.find(e => e.id === id);
/* Éducateurs : un par atelier, repris de la liste des Réglages */
const educList = () => db.settings.educs || [];
const educOf = (d, id) => ((d.plan && d.plan.educs) || {})[id] || '';
function assignEducs(plan) {
  const list = educList(), cur = plan.educs || {}, used = new Set(plan.ats.map(id => cur[id]).filter(Boolean)), out = {};
  let k = 0;
  plan.ats.forEach(id => { if (cur[id]) out[id] = cur[id]; else { while (k < list.length && used.has(list[k])) k++; if (k < list.length) { out[id] = list[k]; used.add(list[k]); k++; } } });
  plan.educs = out; return plan;
}
const usedIn = id => sessions().filter(s => s.plan && (s.plan.echId === id || s.plan.ats.includes(id))).length;

/* ---------- brouillons gardés sur l'appareil ---------- */
const DK = 'sf-drafts';
try { const d = JSON.parse(localStorage.getItem(DK) || '{}'); S.draft = d.draft || null; S.exDraft = d.exDraft || null; } catch { }
let dT = null;
const flushDrafts = () => { clearTimeout(dT); try { localStorage.setItem(DK, JSON.stringify({ draft: S.draft, exDraft: S.exDraft })); } catch { } };
const saveDrafts = () => { clearTimeout(dT); dT = setTimeout(flushDrafts, 300); };
addEventListener('pagehide', flushDrafts); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushDrafts(); });

/* ---------- messages d'erreur compréhensibles ---------- */
function plain(e) {
  const m = String((e && e.message) || e || '');
  if (/failed to fetch|networkerror|load failed|network|offline|dynamically imported module/i.test(m)) return 'Pas de connexion internet pour le moment. Réessaie quand tu as du réseau.';
  if (/rate limit|email.*(limit|seconds)/i.test(m)) return 'Trop de demandes de lien : attends quelques minutes avant de réessayer.';
  if (/invalid.*email|email.*invalid/i.test(m)) return 'Adresse e-mail non valide.';
  return m || 'Une erreur est survenue.';
}

/* ---------- navigation (le bouton retour du téléphone fonctionne) ---------- */
function go(view, p = {}, replace = false) {
  if (S.view === 'terrain' && view !== 'terrain') leaveTerrain();
  S.view = view; S.p = p; if (TABS.includes(view)) S.tab = view;
  history[replace ? 'replaceState' : 'pushState']({ view, p }, '');
  render(); scrollTo(0, 0);
}
addEventListener('popstate', e => {
  if (S.view === 'terrain') leaveTerrain();
  if (S.after) { const a = S.after; S.after = null; go(a.view, a.p); return; }
  const s = e.state || { view: 'exercices', p: {} }; S.view = s.view; S.p = s.p || {}; if (TABS.includes(S.view)) S.tab = S.view; render();
});

function toast(m, opt = {}) {
  document.querySelectorAll('.toast').forEach(t => t.remove());
  const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status');
  t.innerHTML = `<span>${esc(m)}</span>${opt.undo ? '<button type="button" class="undo">Annuler</button>' : ''}`;
  document.body.append(t);
  const timer = setTimeout(() => t.remove(), opt.undo ? 6000 : opt.long ? 4200 : 2400);
  if (opt.undo) t.querySelector('.undo').addEventListener('click', () => { clearTimeout(timer); t.remove(); opt.undo(); });
}

/* ---------- fenêtres (dialog natif : Échap, focus, arrière-plan inerte) ---------- */
function sheet(html, label, onClick, role = 'dialog') {
  const prev = document.activeElement, d = document.createElement('dialog');
  d.className = 'sheet'; d.setAttribute('aria-label', label); if (role !== 'dialog') d.setAttribute('role', role);
  d.innerHTML = `<div class="sheet-in">${html}</div>`;
  document.body.append(d); d.showModal();
  const close = () => { d.close(); };
  d.addEventListener('close', () => { d.remove(); if (prev && prev.focus) prev.focus(); });
  d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-close]')) return close(); onClick && onClick(e, close); });
  const f = d.querySelector('[autofocus], input, .btn'); if (f) f.focus();
  return { d, close };
}
function confirmBox(msg, ok, { yes = 'Supprimer', detail = '', danger = true } = {}) {
  sheet(`<h2 class="sh-t">${esc(msg)}</h2>${detail ? `<p class="mute" style="margin:0 0 14px">${esc(detail)}</p>` : ''}<div class="grid2"><button class="btn alt" data-close autofocus>Annuler</button><button class="btn ${danger ? 'dangerb' : ''}" data-yes>${esc(yes)}</button></div>`, msg,
    (e, close) => { if (e.target.closest('[data-yes]')) { close(); ok(); } }, 'alertdialog');
}

/* ---------- composants ---------- */
const stepper = (label, path, unit = '', auto) => {
  const v = getPath(path), empty = auto && !v;
  return `<div><span class="lab" id="l-${path.replace(/\./g, '-')}">${label}</span><div class="step"><button type="button" data-a="dec" data-path="${path}" aria-label="${label} : moins">−</button>
  <input class="num" type="number" inputmode="numeric" data-path="${path}" value="${empty ? '' : v}" placeholder="${auto || ''}" aria-labelledby="l-${path.replace(/\./g, '-')}">${unit && !empty ? `<span class="unit">${unit}</span>` : ''}
  <button type="button" data-a="inc" data-path="${path}" aria-label="${label} : plus">+</button></div></div>`;
};
const chips = (list, sel, a, multi) => `<div class="chips">${list.map(t => `<button type="button" class="chip" data-a="${a}" data-v="${esc(t)}" aria-pressed="${multi ? sel.includes(t) : sel === t}">${esc(t)}</button>`).join('')}</div>`;
const sw = (on, a, label, extra = '') => `<button type="button" class="sw" role="switch" aria-checked="${!!on}" aria-label="${label}" data-a="${a}" ${extra}></button>`;
const pill = t => `<span class="pill">${esc(t)}</span>`;
const exCard = e => `<div class="card excard"><button class="ex" data-a="openEx" data-id="${e.id}">${schemaSVG(e.sch, e.terrain, '', 'Schéma : ' + esc(e.nom))}<div><h3>${esc(e.nom)}</h3><div class="meta">${pill(e.theme)}${e.statut === 'a_valider' ? ' <span class="pill warnp">À valider</span>' : ''}<span class="mute">${esc(e.type)} · <span class="nw">${e.duree} min</span></span></div><p class="clip">${esc(e.cons)}</p></div></button></div>`;

function getPath(path) { const [root, ...ks] = path.split('.'); let o = root === 'settings' ? db.settings : root === 'ex' ? S.exDraft : S.draft; for (const k of ks) o = o?.[k]; return o; }
function setPath(path, v) {
  const [root, ...ks] = path.split('.'); let o = root === 'settings' ? db.settings : root === 'ex' ? S.exDraft : S.draft;
  const last = ks.pop(); for (const k of ks) o = o[k];
  const key = last === 'duree' && root === 'ex' ? 'exduree' : last, lk = LIM[key] || [0, 999, 1], r = Math.round(v);
  const c = Math.min(lk[1], Math.max(lk[0], r));
  if (c !== r && !(key === 'dat' && r === 0)) toast(r > lk[1] ? `Maximum ${lk[1]} ${LABELS[key] || ''}` : `Minimum ${lk[0]} ${LABELS[key] || ''}`);
  o[last] = c;
  if (root === 'settings') st.setSettings({}); else saveDrafts();
}
/* Répartition des enfants : « 10 » ou « 10 ou 11 » */
const perGroup = (eff, zones) => { if (!zones) return '0'; const lo = Math.floor(eff / zones), hi = Math.ceil(eff / zones); return lo === hi ? String(lo) : `${lo} ou ${hi}`; };
const ateliersLabel = (n, tm) => tm.extra ? (n > 1 ? `${n - 1} × ${tm.d} + ${tm.d + tm.extra}` : `${tm.d + tm.extra}`) : `${n} × ${tm.d}`;

/* ---------- vues ---------- */
const V = {};

V.exercices = () => {
  const q = S.q.toLowerCase(), nv = toValidate().length;
  const list = exercises().filter(e => (S.filter === 'Tous' || (S.filter === 'À valider' ? e.statut === 'a_valider' : e.cat === S.filter))
    && (!q || (e.nom + ' ' + e.theme + ' ' + e.type + ' ' + e.cons).toLowerCase().includes(q))).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  const group = (title, l) => l.length ? `<h2 class="h2 sec">${title} <span class="cnt">${l.length}</span></h2><div class="exgrid">${l.map(exCard).join('')}</div>` : '';
  const ex = S.exDraft;
  const body = !list.length ? `<div class="card mute">${S.filter === 'À valider' ? "Rien à valider. Les exercices créés par l'IA, par la veille ou depuis Claude arrivent ici." : 'Aucun exercice ne correspond.'}</div>`
    : S.filter === 'Tous' ? group('À valider', list.filter(e => e.statut === 'a_valider')) + group('Échauffements', list.filter(e => e.cat === 'Échauffement' && e.statut !== 'a_valider')) + group('Ateliers', list.filter(e => e.cat === 'Atelier' && e.statut !== 'a_valider'))
      : group(S.filter === 'À valider' ? 'À valider' : S.filter === 'Atelier' ? 'Ateliers' : 'Échauffements', list);
  return `${ex ? `<div class="card resume"><div class="sp"><b>Exercice en cours de modification</b><div class="mute">${esc(ex.nom || 'Sans nom')}</div></div><div class="row"><button class="btn sm" data-a="resumeEx">Reprendre</button><button class="link danger" data-a="dropEx">Abandonner</button></div></div>` : ''}
  <div class="toolbar"><input type="search" id="q" placeholder="Rechercher un exercice ou un thème" value="${esc(S.q)}" aria-label="Rechercher un exercice" aria-keyshortcuts="/">
  <button class="btn acc newex" data-a="newMenu">${ic('plus')}Nouvel exercice</button></div>
  <div class="chips" style="margin-bottom:6px" role="group" aria-label="Filtrer">${['Tous', 'Échauffement', 'Atelier', 'À valider'].map(t => `<button class="chip" data-a="filter" data-v="${t}" aria-pressed="${S.filter === t}">${t}${t === 'À valider' && nv ? ` <b class="badge">${nv}</b>` : ''}</button>`).join('')}</div>
  ${body}`;
};

V.exercice = () => {
  const e = getEx(S.p.id); if (!e) return '<div class="card mute">Exercice introuvable.</div>';
  return `${e.statut === 'a_valider' ? `<div class="card valid"><b>À valider</b><div class="mute" style="margin:2px 0 10px">${e.source ? 'Source : ' + esc(e.source) : 'Proposé automatiquement.'}</div><div class="grid2"><button class="btn" data-a="validate" data-id="${e.id}">Ajouter à ma bibliothèque</button><button class="btn alt" data-a="reject" data-id="${e.id}">Rejeter</button></div></div>` : ''}
  <div class="two"><div class="col-a">${schemaSVG(e.sch, e.terrain, 'pitch-big')}</div><div class="col-b">
  <div class="card"><h2 class="ttl">${esc(e.nom)}</h2><dl><dt>Type</dt><dd>${esc(e.cat)} · ${esc(e.type)}</dd><dt>Thème</dt><dd>${esc(e.theme)}</dd><dt>Durée</dt><dd>${e.duree} min</dd><dt>Joueurs</dt><dd>${esc(e.joueurs) || '—'}</dd><dt>Matériel</dt><dd>${esc(e.mat) || '—'}</dd></dl></div>
  <div class="card"><h3 class="ct">Organisation et consignes</h3><p class="pre">${esc(e.cons) || '—'}</p></div>
  ${e.var ? `<div class="card"><h3 class="ct">Variantes</h3><p class="pre">${esc(e.var)}</p></div>` : ''}
  <div class="grid2"><button class="btn" data-a="editEx" data-id="${e.id}">Modifier</button><button class="btn alt" data-a="dupEx" data-id="${e.id}">Dupliquer</button>
  <button class="btn alt" data-a="printEx" data-id="${e.id}">PDF / imprimer</button><button class="btn alt" data-a="pngEx" data-id="${e.id}">Image du schéma</button></div>
  <button class="link danger" data-a="delEx" data-id="${e.id}">${ic('trash')}Supprimer l'exercice</button></div></div>`;
};

V.exedit = () => {
  const e = S.exDraft; if (!e) return '<div class="card mute">Aucun exercice en cours.</div>';
  const types = e.cat === 'Échauffement' ? ECH_TYPES : AT_TYPES;
  return `<div class="two"><div class="col-a sticky"><div id="editor" class="f"></div></div><div class="col-b">
  <div class="f"><label for="fnom">Nom</label><input type="text" id="fnom" data-field="nom" value="${esc(e.nom)}" placeholder="Ex. : Le loup ballon"></div>
  <div class="f"><span class="lab">Catégorie</span>${chips(['Échauffement', 'Atelier'], e.cat, 'exCat')}</div>
  <div class="f"><span class="lab">Type</span>${chips(types, e.type, 'exType')}</div>
  <div class="f"><span class="lab">Thème</span>${chips(themes(), e.theme, 'exTheme')}</div>
  <div class="grid2 f">${stepper('Durée', 'ex.duree', 'min')}<div><label for="fj">Joueurs</label><input type="text" id="fj" data-field="joueurs" value="${esc(e.joueurs)}" placeholder="4 à 10"></div></div>
  <div class="f"><label for="fm">Matériel</label><input type="text" id="fm" data-field="mat" value="${esc(e.mat)}" placeholder="Plots, ballons…"></div>
  <div class="f"><label for="fc">Organisation et consignes</label><textarea id="fc" data-field="cons" rows="5">${esc(e.cons)}</textarea></div>
  <div class="f"><label for="fv">Variantes</label><textarea id="fv" data-field="var" rows="3">${esc(e.var)}</textarea></div>
  <button class="btn acc" data-a="saveEx">Enregistrer l'exercice</button>
  <p class="mute" style="text-align:center">Tes modifications sont gardées tant que tu n'as pas enregistré.</p></div></div>`;
};

V.exia = () => {
  if (!hasAI()) return `<div class="card"><div class="alert">L'assistant IA n'est pas encore activé : il faut ajouter ta clé OpenAI ou Gemini dans Réglages.</div><button class="btn alt" data-a="go" data-v="reglages">Ouvrir les réglages</button></div>`;
  const ia = S.ia, busy = ia.busy ? 'disabled' : '', tg = ia.target, oldEx = tg && tg.oldId ? exAny(tg.oldId) : null;
  const banner = tg ? `<div class="card head"><b>Pour ta séance</b><div>${tg.mode === 'add' ? 'Nouvel atelier à ajouter' : `Remplacer « ${esc(oldEx ? oldEx.nom : '')} »`} · ${esc(tg.cat)}. L'IA tient compte des thèmes, du nombre d'enfants et du matériel.</div></div>` : '';
  if (!ia.ex) return `${banner}${chips(['Décrire un exercice', 'Importer un exercice'], ia.mode === 'importer' ? 'Importer un exercice' : 'Décrire un exercice', 'iaMode')}
  <div class="card" style="margin-top:12px">${ia.mode === 'importer'
    ? `<p style="margin-top:0">Colle le texte d'un exercice trouvé ailleurs (site, PDF, message, Claude…) ou ajoute la photo d'une fiche. L'IA le met au format de l'appli, schéma compris.</p>
      <label for="aitxt" class="vh">Texte de l'exercice</label><textarea id="aitxt" rows="6" placeholder="Colle ici le texte de l'exercice">${esc(ia.txt || '')}</textarea>
      <label class="btn alt sm filebtn" style="margin-top:10px">${ic('camera')}${ia.img ? 'Changer la photo' : 'Ajouter une photo de fiche'}<input type="file" id="aiimg" accept="image/*" hidden></label>
      ${ia.img ? `<div class="row" style="margin-top:8px"><img src="${ia.img}" alt="Photo de la fiche" class="thumb"><button class="link danger" data-a="iaNoImg">Retirer la photo</button></div>` : ''}`
    : `<p style="margin-top:0">Décris l'exercice voulu. L'IA prépare la fiche et le schéma, puis tu l'affines en discutant avec elle.</p>
      <label for="aiph" class="vh">Description de l'exercice</label><textarea id="aiph" rows="3" placeholder="${tg ? 'Facultatif : précise ce que tu veux, ou laisse vide pour une proposition adaptée' : 'Ex. : jeu de conduite avec opposition pour 8 joueurs, peu de matériel'}">${esc(ia.txt || '')}</textarea>`}
    <div style="margin-top:12px"><button class="btn" data-a="iaStart" ${busy}>${ia.busy ? 'L\'IA prépare la fiche…' : ia.mode === 'importer' ? 'Mettre au format de l\'appli' : 'Créer l\'exercice'}</button></div></div>`;
  const e = ia.ex;
  return `${banner}<div class="two"><div class="col-a sticky">${schemaSVG(e.sch, e.terrain, 'pitch-big')}
  <div class="card"><h2 class="ttl">${esc(e.nom)}</h2><div class="mute" style="margin:-4px 0 8px">${esc(e.cat)} · ${esc(e.type)} · ${esc(e.theme)} · ${e.duree} min · ${esc(e.joueurs)}</div>
  <p class="pre"><b>Matériel :</b> ${esc(e.mat) || '—'}</p><p class="pre"><b>Consignes :</b> ${esc(e.cons)}</p>${e.var ? `<p class="pre"><b>Variante :</b> ${esc(e.var)}</p>` : ''}</div>
  </div><div class="col-b"><div class="chat" aria-live="polite">${ia.chat.map(m => `<div class="msg ${m.who}">${esc(m.text)}</div>`).join('')}${ia.busy ? '<div class="msg ai">L\'IA modifie l\'exercice…</div>' : ''}</div>
  <div class="chips" style="margin:10px 0">${['Plus simple', 'Plus ludique', 'Avec opposition', 'Pour 10 enfants', 'Ajoute une variante'].map(t => `<button class="chip" data-a="iaQuick" data-v="${t}" ${busy}>${t}</button>`).join('')}</div>
  <div class="ask"><textarea id="aimsg" rows="2" placeholder="Demande une modification : ajoute un défenseur, raccourcis les consignes…" aria-label="Demande une modification (Entrée pour envoyer)"></textarea><button class="btn" data-a="iaSend" ${busy} aria-label="Envoyer">${ic('send')}</button></div>
  <div class="stack" style="margin-top:14px">${tg ? `<button class="btn acc" data-a="iaUse" ${busy}>Utiliser dans la séance</button>` : `<button class="btn acc" data-a="iaSave" ${busy}>Ajouter à ma bibliothèque</button>`}
  <div class="grid2"><button class="btn alt" data-a="iaManual" ${busy}>Ajuster à la main</button><button class="btn alt" data-a="iaReset" ${busy}>Recommencer</button></div></div></div></div>`;
};

V.import = () => `<div class="card"><p style="margin-top:0">Colle ici un exercice ou une liste d'exercices au format JSON (par exemple préparés avec Claude). Ils arrivent dans « À valider ».</p>
  <label for="imp" class="vh">Texte JSON</label><textarea id="imp" rows="8" aria-describedby="imperr" placeholder='[{"nom":"…","cat":"Atelier","theme":"Passe","cons":"…"}]'></textarea>
  <p id="imperr" class="ferr" role="alert"></p>
  <div style="margin-top:12px"><button class="btn" data-a="doImport">Importer</button></div></div>
  <details class="more card"><summary>Voir le format attendu</summary><pre class="code">${esc(JSON.stringify({ nom: 'Nom', cat: 'Atelier', type: 'Technique', theme: 'Passe', duree: 10, joueurs: '4 à 10', mat: 'Plots, ballons', cons: 'Consignes', var: 'Variante', terrain: 'demi', source: 'https://…', sch: [{ t: 'j', x: 30, y: 40, c: 'a' }, { t: 'p', x: 50, y: 20 }, { t: 'b', x: 32, y: 44 }, { t: 'g', x: 50, y: 3 }, { t: 'f', x1: 32, y1: 40, x2: 50, y2: 22, k: 'passe' }] }, null, 1))}</pre>
  <button class="btn alt sm" data-a="copyFormat">Copier le format</button></details>`;

V.seances = () => {
  const oc = occurrences(db.settings.slots, db.settings.pauses, new Date(), 28, 4), all = sessions();
  const find = o => all.find(s => s.date === o.date && s.debut === o.debut);
  const today = isoDate(new Date()), live = TR.saved();
  const past = all.filter(s => s.date < today).sort((a, b) => (b.date + b.debut).localeCompare(a.date + a.debut));
  const futureLoose = all.filter(s => s.date >= today && !oc.some(o => o.date === s.date && o.debut === s.debut));
  const dr = S.draft && !S.draft.id ? S.draft : null;
  const fieldBtn = s => `<button class="btn acc" data-a="terrainS" data-id="${s.id}">${live && live.sid === s.id ? 'Reprendre le terrain' : 'Mode terrain'}</button>`;
  return `<h2 class="h2" style="margin-top:4px">Prochaines séances</h2>
  ${oc.length ? oc.map((o, i) => { const s = find(o), isDraft = dr && dr.date === o.date && dr.debut === o.debut; return `<div class="card${i === 0 ? ' next1' : ''}"><div class="row"><div class="sp"><b>${esc(labelDate(o.date))} · <span class="nw">${o.debut.replace(':', 'h')} – ${o.fin.replace(':', 'h')}</span></b><div class="mute">${o.duree} min · ${o.match ? 'avec match' : 'sans match'} · ${s ? '<b class="ok">prête</b>' : isDraft ? '<b class="warnt">brouillon en cours</b>' : 'à préparer'}</div></div></div>
    <div style="margin-top:10px">${s ? `<div class="grid2"><button class="btn alt" data-a="openS" data-id="${s.id}">Ouvrir</button>${fieldBtn(s)}</div>`
      : isDraft ? `<div class="grid2"><button class="btn acc" data-a="resumeDraft">Reprendre</button><button class="btn alt" data-a="dropDraft">Repartir de zéro</button></div>`
        : `<div class="row"><button class="btn ${i === 0 ? 'acc' : 'alt'} sm" data-a="prep" data-i="${i}">Préparer</button><button class="link" data-a="cancelOcc" data-i="${i}">Pas d'entraînement ce jour-là</button></div>`}</div></div>`; }).join('')
    : `<div class="card mute">Aucun créneau à venir. Ajoute tes créneaux dans Réglages.</div>`}
  ${futureLoose.map(s => `<div class="card"><div class="row"><div class="sp"><b>${esc(labelDate(s.date))} · ${s.debut.replace(':', 'h')}</b><div class="mute">Séance hors créneau · prête</div></div><button class="btn alt sm" data-a="openS" data-id="${s.id}">Ouvrir</button></div></div>`).join('')}
  <div class="row"><button class="link" data-a="go" data-v="reglages">Gérer les créneaux ›</button><span class="sp"></span><button class="link" data-a="fab">${ic('plus')}Séance hors créneau</button></div>
  <h2 class="h2">Historique</h2>
  ${past.length ? past.slice(0, 30).map(s => `<div class="card"><div class="row"><div class="sp"><b>${esc(labelDate(s.date))}</b> ${themesOf(s).map(pill).join(' ')}<div class="mute">${s.req.duree} min · ${s.req.eff} enfants · ${s.plan.ats.length} ateliers</div></div><div class="row"><button class="btn alt sm" data-a="openS" data-id="${s.id}">Ouvrir</button><button class="btn alt sm" data-a="redo" data-id="${s.id}">Refaire</button></div></div></div>`).join('') : '<div class="card mute">Les séances passées apparaîtront ici.</div>'}`;
};
const themesOf = s => s.req.themes.length ? s.req.themes : [...new Set([s.plan.echId, ...s.plan.ats].map(id => exAny(id)?.theme).filter(Boolean))];

function liveSummary(r) {
  const tm = timing(r, r.at), zones = r.at * (r.dup ? 2 : 1);
  return `<div class="card live" aria-live="polite"><b>Aperçu</b><div class="livegrid">
    <div><span>Échauffement</span><b>${r.wd} min</b></div><div><span>Ateliers</span><b>${ateliersLabel(r.at, tm)} min</b></div>
    <div><span>Match</span><b>${r.match ? Math.max(tm.m, 0) + ' min' : 'non'}</b></div><div><span>Par groupe</span><b>${perGroup(r.eff, zones)} enfants</b></div></div>
    ${tm.alerts.map(a => `<div class="alert">${esc(a)}</div>`).join('')}</div>`;
}

V.demande = () => {
  const d = S.draft; if (!d) return '<div class="card mute">Aucune séance en préparation.</div>';
  const r = d.req, echs = exercises().filter(e => e.cat === 'Échauffement' && e.statut !== 'a_valider');
  return `<div class="card head"><b>${esc(labelDate(d.date))} · ${d.debut.replace(':', 'h')}${d.fin ? ' – ' + d.fin.replace(':', 'h') : ''}</b><div>${db.settings.lastReq ? 'Réglages repris de ta dernière séance. Ajuste et valide.' : 'Valeurs par défaut. Ajuste et valide.'}</div></div>
  <div class="two"><div class="col-a">
  <div class="f"><label for="txt">Ta demande ${hasAI() ? '(l\'IA en tient compte)' : '(facultatif)'}</label><textarea id="txt" rows="2" placeholder="Ex. : passe et contrôle, beaucoup de jeu">${esc(r.texte)}</textarea></div>
  <div class="grid2 f">${stepper('Enfants', 'draft.req.eff')}${stepper('Durée', 'draft.req.duree', 'min')}${stepper('Éducateurs', 'draft.req.educ')}${stepper('Ateliers', 'draft.req.at')}</div>
  <div class="f"><span class="lab">Thèmes <span class="mute">(un ou plusieurs)</span></span>${chips(themes(), r.themes, 'theme', true)}</div>
  <div class="f tog"><span><b>Match à la fin</b><br><span class="mute">${r.matchMin} min minimum</span></span>${sw(r.match, 'match', 'Match à la fin')}</div>
  </div><div class="col-b">
  <div class="card f"><h3 class="ct">Échauffement collectif</h3><div class="mute" style="margin-bottom:10px">Tout le groupe ensemble · ${r.eff} enfants</div>
    <div class="f">${stepper('Durée', 'draft.req.wd', 'min')}</div>
    <div class="f"><span class="lab">Type</span>${chips(ECH_TYPES, r.ech, 'ech')}</div>
    <label for="echSel">Exercice</label><select id="echSel"><option value="">Choisi automatiquement</option>${echs.map(e => `<option value="${e.id}"${r.echId === e.id ? ' selected' : ''}>${esc(e.nom)} (${esc(e.type)})</option>`).join('')}</select></div>
  <details class="more"${S.moreOpen ? ' open' : ''}><summary>Plus de réglages</summary>
    <div class="grid2 f">${stepper('Transition', 'draft.req.trans', 'min')}${stepper('Durée atelier', 'draft.req.dat', 'min', 'Auto')}</div>
    <div class="f tog"><span><b>Doubler les ateliers</b><br><span class="mute">Chaque exercice sur 2 zones</span></span>${sw(r.dup, 'dup', 'Doubler les ateliers')}</div>
    <div class="f"><span class="lab">Matériel disponible</span>${chips(MAT, r.mat, 'mat', true)}</div>
  </details>
  ${liveSummary(r)}
  <button class="btn" data-a="propose" ${S.busy ? 'disabled' : ''}>${S.busy ? 'Préparation…' : hasAI() ? `${ic('spark')}Proposer une séance` : 'Proposer une séance'}</button></div></div>`;
};

const noteOf = (d, id) => (d.plan.notes || {})[id] || '';
function planView(d, editable) {
  const r = d.req, b = blocks(r, d.plan, exAny), n = d.plan.ats.length, zones = n * (r.dup ? 2 : 1);
  const hh = toMin(d.debut);
  const det = e => e ? `<details class="xd"><summary>Voir l'exercice</summary>${schemaSVG(e.sch, e.terrain)}<p class="pre">${esc(e.cons)}</p><p class="mute"><b>Matériel :</b> ${esc(e.mat) || '—'}${e.var ? `<br><b>Variante :</b> ${esc(e.var)}` : ''}</p></details>` : '';
  return `${b.tm.alerts.map(a => `<div class="alert">${esc(a)}</div>`).join('')}
  ${d.explication ? `<div class="card ianote">${ic('spark')}<span>${esc(d.explication)}</span></div>` : ''}
  <div class="sum"><div><b>${b.total}</b><span>minutes</span></div><div><b>${ateliersLabel(n, b.tm)}</b><span>ateliers (min)</span></div><div><b>${perGroup(r.eff, zones)}</b><span>enfants / groupe</span></div></div>
  <p class="legend">À chaque rotation, chaque groupe passe à l'atelier suivant${r.dup ? ` · ateliers doublés : chaque exercice sur 2 zones, ${zones} groupes` : ''}.</p>
  <div class="timeline">${b.list.map(x => x.k === 'tr' ? `<div class="blk tr"><div class="t">${x.dur}′</div><div class="b">${esc(x.nom)}</div></div>` : (() => {
    const e = x.id ? exAny(x.id) : null, note = x.id ? noteOf(d, x.id) : '', open = editable && S.tools === x.id;
    const kind = x.k === 'e' ? 'Échauffement collectif' : x.k === 'm' ? 'Match' : (r.dup ? `Atelier ${x.num} × 2 zones` : `Atelier ${x.num}`);
    return `<div class="blk ${x.k}"><div class="t">${fromMin(hh + x.start)}</div><div class="b"><div class="row bhead"><div class="sp"><span class="kind">${kind}</span><h3>${esc(x.nom)}</h3><div class="mute">${x.dur} min${x.k === 'e' ? ` · ${r.eff} enfants` : ''}${e ? ' · ' + esc(e.theme) : ''}${e && e.statut === 'a_valider' ? ' · <b class="warnt">nouveau</b>' : ''}${e && e.deleted ? ' · <b class="warnt">supprimé de la bibliothèque</b>' : ''}</div></div>
    ${editable && x.k !== 'm' ? `<button class="btn alt sm" data-a="swap" data-k="${x.k}" data-id="${x.id}">Changer</button><button class="iconbtn" data-a="tools" data-id="${x.id}" aria-expanded="${open}" aria-label="Plus d'actions pour ${esc(x.nom)}">${ic('more')}</button>` : ''}</div>
    ${x.k === 'a' ? (editable ? `<label class="educf"><span>Éducateur</span><input class="educin" list="educlist" data-id="${x.id}" value="${esc(educOf(d, x.id))}" placeholder="Qui anime cet atelier ?" autocomplete="off"></label>`
      : educOf(d, x.id) ? `<p class="educp">${ic('people')}<span>Avec <b>${esc(educOf(d, x.id))}</b></span></p>` : '') : ''}
    ${open ? `<div class="toolsrow">${x.k === 'a' ? `<button class="iconbtn" data-a="moveAt" data-i="${x.num - 1}" data-d="-1" aria-label="Monter" ${x.num === 1 ? 'disabled' : ''}>${ic('up')}</button><button class="iconbtn" data-a="moveAt" data-i="${x.num - 1}" data-d="1" aria-label="Descendre" ${x.num === n ? 'disabled' : ''}>${ic('down')}</button>` : ''}
      <label class="notef"><span class="vh">Note pour ${esc(x.nom)}</span><textarea class="bnote" data-id="${x.id}" rows="2" placeholder="Note : terrain 2, insister sur le pied faible…">${esc(note)}</textarea></label>
      ${x.k === 'a' ? `<button class="link danger" data-a="delAt" data-i="${x.num - 1}">${ic('trash')}Retirer l'atelier</button>` : ''}</div>`
      : note ? `<p class="note">${ic('note')}<span>${esc(note)}</span></p>` : ''}
    ${det(e)}</div></div>`; })()).join('')}</div>
  ${editable ? `<datalist id="educlist">${educList().map(n => `<option value="${esc(n)}">`).join('')}</datalist>` : ''}
  ${editable ? `<button class="btn alt sm" data-a="addAt" style="margin:4px 0 12px">${ic('plus')}Ajouter un atelier</button>` : ''}`;
}

V.proposition = () => {
  const d = S.draft; if (!d || !d.plan) return '<div class="card mute">Aucune proposition en cours.</div>';
  return `<div class="two wide"><div class="col-a">${planView(d, true)}</div><div class="col-b sticky">
  <div class="card"><label for="notes">Notes de séance</label><textarea id="notes" rows="3" placeholder="Consignes générales, matériel à prévoir, éducateurs absents…">${esc(d.notes || '')}</textarea></div>
  <details class="more card"${d.groupes ? ' open' : ''}><summary>Groupes (coller depuis Groupes Foot)</summary><label for="grp" class="vh">Groupes</label><textarea id="grp" rows="5" placeholder="Groupe 1 : Léo, Inès, …&#10;Groupe 2 : …">${esc(d.groupes || '')}</textarea><p class="mute" style="margin:6px 0 0">Une ligne par groupe : les prénoms s'afficheront en mode terrain.</p></details>
  <div class="stack"><button class="btn acc" data-a="saveS">Enregistrer la séance</button><button class="btn alt" data-a="back">${d._depth === 1 ? 'Annuler' : 'Modifier la demande'}</button></div></div></div>`;
};

V.seance = () => {
  const s = getSession(S.p.id); if (!s) return '<div class="card mute">Séance introuvable.</div>';
  const live = TR.saved();
  return `<div class="card head"><b>${esc(labelDate(s.date))} · ${s.debut.replace(':', 'h')}${s.fin ? ' – ' + s.fin.replace(':', 'h') : ''}</b><div>${themesOf(s).join(', ') || 'Thème libre'} · ${s.req.eff} enfants · ${s.req.educ} éducateurs</div></div>
  <div class="two wide"><div class="col-a">${planView(s, false)}</div><div class="col-b sticky">
  <button class="btn acc" data-a="terrainS" data-id="${s.id}" style="margin-bottom:12px">${live && live.sid === s.id ? 'Reprendre le terrain' : 'Mode terrain'}</button>
  ${s.notes ? `<div class="card"><h3 class="ct">Notes de séance</h3><p class="pre">${esc(s.notes)}</p></div>` : ''}
  ${s.groupes ? `<div class="card"><h3 class="ct">Groupes</h3><p class="pre">${esc(s.groupes)}</p></div>` : ''}
  <div class="grid2"><button class="btn alt" data-a="editS" data-id="${s.id}">Modifier</button><button class="btn alt" data-a="printS" data-id="${s.id}">PDF / imprimer</button></div>
  <button class="btn alt" data-a="redo" data-id="${s.id}" style="margin-top:10px">Refaire cette séance</button>
  <button class="link danger" data-a="delS" data-id="${s.id}">${ic('trash')}Supprimer la séance</button></div></div>`;
};

/* ---------- mode terrain : calé sur l'horaire réel, plein écran, verrou anti-appui ----------
   Chaque bloc a une heure de fin absolue (T.ends). Le jour de la séance, ces heures partent de
   l'heure de début prévue : le chrono démarre tout seul et la séance finit à l'heure.
   Une autre fois (test, séance hors créneau), le chrono part quand on appuie sur Démarrer. */
const T = { sid: null, ends: null, planned: false, paused: false, pausedAt: 0, h: null, lock: null, locked: false, lastI: -2, warnedI: -1 };
const fmt = s => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
async function wake(on) { try { if (on && 'wakeLock' in navigator) T.lock = await navigator.wakeLock.request('screen'); else if (!on && T.lock) { await T.lock.release(); T.lock = null; } } catch { } }
const tSession = () => getSession(T.sid);
const tBlocks = () => { const s = tSession(); return s ? blocks(s.req, s.plan, exAny).list : []; };
const sessionStart = s => { const [y, m, d] = s.date.split('-').map(Number), [h, mi] = s.debut.split(':').map(Number); return new Date(y, m - 1, d, h, mi).getTime(); };
const endsFrom = (start, list) => { let t = start; return list.map(b => (t += b.dur * 60000)); };
function initT(sid) {
  const s = getSession(sid), list = s ? blocks(s.req, s.plan, exAny).list : [], sv = TR.saved();
  Object.assign(T, { sid, ends: null, planned: false, manual: false, paused: false, pausedAt: 0, lastI: -2, warnedI: -1 });
  if (sv && sv.sid === sid && sv.ends && sv.ends.length === list.length) Object.assign(T, { ends: sv.ends, planned: !!sv.planned, paused: !!sv.paused, pausedAt: sv.pausedAt || 0 });
  else if (sv && sv.sid === sid && sv.manual) T.manual = true;
  else if (s && s.date === isoDate(new Date())) { const st0 = sessionStart(s), e = endsFrom(st0, list); if (Date.now() < e[e.length - 1]) { T.ends = e; T.planned = true; } }
  T.lastI = curIndex().i;
}
/* Où en est-on ? i = -1 avant le début, i = nombre de blocs après la fin */
function curIndex() {
  const list = tBlocks(); if (!T.ends) return { i: 0, left: list[0] ? list[0].dur * 60 : 0, started: false };
  const now = T.paused ? T.pausedAt : Date.now(), start = T.ends[0] - list[0].dur * 60000;
  if (now < start) return { i: -1, left: Math.ceil((start - now) / 1000), started: false };
  const i = T.ends.findIndex(e => now < e);
  if (i < 0) return { i: list.length, left: 0, started: true };
  return { i, left: Math.ceil((T.ends[i] - now) / 1000), started: true };
}
function leaveTerrain() { clearInterval(T.h); T.h = null; wake(false); TR.save(T); document.body.classList.remove('terrain-on', 'locked'); T.locked = false; }
function tName(x, n) { return x.k === 'a' ? `Rotation ${x.num} / ${n}` : x.nom; }
function pushLock() {
  const s = tSession(), bl = tBlocks(), c = curIndex(), b = bl[c.i];
  if (!s || !T.ends || !b) { if (c.i < 0 && s) TR.lockScreen(true, { title: `Début à ${s.debut.replace(':', 'h')} · ${fmt(c.left)}`, sub: 'Séances Foot', dur: 0, left: c.left, run: true }); else TR.lockScreen(false); return; }
  TR.lockScreen(true, { title: `${tName(b, s.plan.ats.length)} · ${fmt(c.left)}`, sub: b.k === 'tr' ? `Ensuite : ${tName(bl[c.i + 1] || b, s.plan.ats.length)}` : b.k === 'a' ? 'Ateliers en cours' : b.nom, dur: b.dur * 60, left: c.left, run: !T.paused });
}
function startTimer() { clearInterval(T.h); T.h = setInterval(tick, 500); }
/* Phrase annoncée à voix haute à chaque changement */
function sayFor(b, s, bl, i) {
  if (!b) return 'Séance terminée. Bravo !';
  const n = s.plan.ats.length;
  if (b.k === 'tr') { const nx = bl[i + 1]; if (nx && nx.k === 'a') { const r = nx.num - 1, who = s.plan.ats.map((id, a) => ({ g: ((a - r) % n + n) % n + 1, ed: educOf(s, id), a })).sort((x, y) => x.g - y.g).map(o => `groupe ${o.g} avec ${o.ed || 'l\'atelier ' + (o.a + 1)}`).join(', '); return `${nx.num === 1 ? 'Installation des ateliers' : 'Rotation'} ! ${who}.`; } return nx && nx.k === 'm' ? 'Fin des ateliers. Installation du match.' : 'Changement.'; }
  if (b.k === 'a') return `C'est parti pour la rotation ${b.num} sur ${n}.`;
  if (b.k === 'm') return 'Place au match !';
  return 'La séance commence. Échauffement.';
}
function tick() {
  if (S.view !== 'terrain' || !T.ends) return;
  const c = curIndex(), bl = tBlocks(), s = tSession();
  const el = $('#clock'); if (el) el.textContent = fmt(c.left);
  if (c.i !== T.lastI) { const was = T.lastI; T.lastI = c.i; if (was !== -2) { TR.alarm('rot', sayFor(bl[c.i], s, bl, c.i)); } T.warnedI = -1; TR.save(T); render(); flash(); return; }
  const b = bl[c.i];
  if (b && (b.k === 'a' || b.k === 'm') && c.left <= 60 && c.left > 50 && T.warnedI !== c.i) { T.warnedI = c.i; TR.alarm('warn', 'Plus qu\'une minute.'); }
  if (c.left % 5 === 0) pushLock();
}
function flash() { const tb = $('#tb'); if (tb) { tb.classList.add('flash'); setTimeout(() => tb.classList.remove('flash'), 1600); } }
function announce(m) { const l = $('#live'); if (l) l.textContent = m; }
function shiftFrom(i, ms) { for (let k = Math.max(0, i); k < T.ends.length; k++) T.ends[k] += ms; }
document.addEventListener('visibilitychange', () => {
  if (S.view !== 'terrain') return;
  if (document.visibilityState === 'visible') { if (T.ends) { wake(true); startTimer(); tick(); } }
  else TR.save(T);
});
TR.mediaHandlers({ play: () => S.view === 'terrain' && A.play(), pause: () => S.view === 'terrain' && A.play(), next: () => S.view === 'terrain' && A.skip(), prev: () => S.view === 'terrain' && A.prevBlock() });
/* Ouvre tout seul le mode terrain quand une séance du jour commence (ou est en cours) */
function liveSessionNow() {
  const now = Date.now(), today = isoDate(new Date());
  return sessions().find(s => { if (s.date !== today) return false; const st0 = sessionStart(s), list = blocks(s.req, s.plan, exAny).list, e = endsFrom(st0, list); return now >= st0 - 15 * 60000 && now < e[e.length - 1]; });
}
setInterval(() => { if (S.view === 'terrain' || document.visibilityState !== 'visible' || document.querySelector('dialog[open]')) return; const s = liveSessionNow(); if (s && !S.autoOpened) { S.autoOpened = s.id; go('terrain', { id: s.id }); } }, 15000);

function quiVaOu(s, r, title) {
  const n = s.plan.ats.length, g = TR.parseGroups(s.groupes);
  const rows = s.plan.ats.map((id, a) => ({ a, id, grp: ((a - r) % n + n) % n + 1 })).sort((x, y) => x.grp - y.grp);
  return `<div class="card rotcard"><h3 class="ct">${title}</h3><div class="rot" role="table" aria-label="${title}"><div class="rh" role="row"><span role="columnheader">Groupe</span><span role="columnheader"></span><span role="columnheader">Va avec</span></div>
  ${rows.map(({ a, id, grp }) => { const ed = educOf(s, id); return `<div class="rr" role="row"><span role="cell"><b>Groupe ${grp}</b>${g[grp] ? `<small>${esc(g[grp])}</small>` : ''}</span><span role="cell" class="arr" aria-hidden="true">→</span><span role="cell"><b class="ed">${ed ? esc(ed) : `Atelier ${a + 1}`}</b><small>${ed ? `Atelier ${a + 1} · ` : ''}${esc(exAny(id)?.nom || '')}</small></span></div>`; }).join('')}</div></div>`;
}

V.terrain = () => {
  if (T.sid !== S.p.id) initT(S.p.id);
  const s = tSession(); if (!s) return '<div class="card mute">Séance introuvable.</div>';
  const bl = tBlocks(), c = curIndex(), n = s.plan.ats.length;
  const pre = c.i === -1, b = pre ? bl[0] : bl[c.i] || { nom: 'Séance terminée', dur: 0, k: 'end' };
  const e = b && b.id ? exAny(b.id) : null, nextA = bl.slice(Math.max(0, c.i) + 1).find(x => x.k === 'a');
  const finish = T.ends ? new Date(T.ends[T.ends.length - 1]) : null, finTxt = finish ? fromMin(finish.getHours() * 60 + finish.getMinutes()) : '';
  const kind = pre ? `Début à ${s.debut.replace(':', 'h')}` : { tr: 'Changement de bloc', e: `Échauffement collectif · ${s.req.eff} enfants`, m: 'Match', a: `Ateliers en cours · ${n} groupes`, end: 'Bravo !' }[b.k];
  const title = pre ? `Ensuite : ${esc(bl[0].nom)}` : esc(tName(b, n));
  const rotNow = !pre && b.k === 'a' ? quiVaOu(s, b.num - 1, 'Qui va où') : (pre || b.k === 'tr' || b.k === 'e') && nextA ? quiVaOu(s, nextA.num - 1, `Rotation ${nextA.num} : qui va où`) : '';
  const ctrls = b.k === 'end' ? `<button class="btn" data-a="endTerrain" style="margin-top:14px">Terminer la séance</button>`
    : !T.ends ? `<div class="ctr one"><button class="btn" data-a="play">Démarrer maintenant</button></div>`
      : `<div class="ctr ${T.planned ? 'one' : ''}">${T.planned ? '' : `<button class="btn" data-a="play">${T.paused ? 'Reprendre' : 'Pause'}</button>`}<button class="btn alt" data-a="skip" ${pre ? 'disabled' : ''}>${ic('next')}${pre ? 'Suivant' : 'Bloc suivant'}</button></div>
  <div class="ctr2">${T.planned ? `<button class="tbtn" data-a="addMin" ${pre ? 'disabled' : ''}>${ic('addmin')}+1 min</button>` : `<button class="tbtn" data-a="prevBlock" ${c.i > 0 ? '' : 'disabled'}>${ic('prev')}Précédent</button><button class="tbtn" data-a="addMin">${ic('addmin')}+1 min</button>`}<button class="tbtn" data-a="lockT">${ic('hand')}Verrouiller</button></div>`;
  return `${!TR.audioReady() ? `<button class="soundon" data-a="unlockSound">${ic('spark')}Touchez ici pour activer le sifflet et l'annonce vocale</button>` : ''}
  <div class="two"><div class="col-a"><div class="terrain" id="tb"><div class="k">${kind}</div><h2>${title}</h2><div class="clock" id="clock" role="timer" aria-label="Temps restant">${fmt(c.left)}</div>
  ${T.ends && b.k !== 'end' ? `<div class="sched">${T.planned ? `Calé sur l'horaire · fin à ${finTxt}` : `Fin prévue à ${finTxt}`}</div>` : ''}
  ${ctrls}</div>
  ${rotNow}
  </div><div class="col-b">
  ${!pre && b.k === 'a' ? s.plan.ats.map((id, a) => { const x = exAny(id); return x ? `<details class="card xd"><summary>Atelier ${a + 1}${educOf(s, id) ? ` · ${esc(educOf(s, id))}` : ''} · ${esc(x.nom)}${noteOf(s, id) ? ` ${ic('note', 'avec note')}` : ''}</summary><p class="pre">${esc(x.cons)}</p>${noteOf(s, id) ? `<p class="note">${ic('note')}<span>${esc(noteOf(s, id))}</span></p>` : ''}</details>` : ''; }).join('')
      : e ? `<div class="card"><h3 class="ct">Consignes${pre ? ' de l\'échauffement' : ''}</h3><p class="pre">${esc(e.cons)}</p>${noteOf(s, e.id) ? `<p class="note">${ic('note')}<span>${esc(noteOf(s, e.id))}</span></p>` : ''}</div>` : ''}
  ${s.groupes && !Object.keys(TR.parseGroups(s.groupes)).length ? `<details class="card xd"><summary>Groupes</summary><p class="pre">${esc(s.groupes)}</p></details>` : ''}
  ${s.notes ? `<div class="card"><h3 class="ct">Notes de séance</h3><p class="pre">${esc(s.notes)}</p></div>` : ''}
  <h2 class="h2">Ensuite</h2><ul class="next">${bl.map((x, k) => ({ x, k })).filter(({ x, k }) => k > c.i && x.k !== 'tr').map(({ x, k }) => { const st0 = T.ends ? new Date(T.ends[k] - x.dur * 60000) : null; return `<li><b>${st0 ? fromMin(st0.getHours() * 60 + st0.getMinutes()) : fromMin(toMin(s.debut) + x.start)}</b><span>${esc(tName(x, n))} · ${x.dur} min</span></li>`; }).join('') || '<li>Fin de séance</li>'}</ul>
  ${T.ends ? `<button class="link danger" data-a="restartT">${T.planned ? 'Ne plus suivre l\'horaire (démarrage manuel)' : 'Recommencer la séance depuis le début'}</button>` : ''}</div></div>
  <div class="lockveil" aria-hidden="${!T.locked}"><button class="unlock" data-unlock aria-label="Appuie longuement pour déverrouiller">${ic('hand')}<span>Écran verrouillé<br><small>Appuie 1 seconde pour déverrouiller</small></span></button></div>`;
};

V.reglages = () => {
  const s = db.settings, prov = s.ai.provider === 'openai' ? 'OpenAI' : 'Gemini';
  const status = sync.user ? `Synchronisé avec ton compte (${esc(sync.user.email)})` : sync.status === 'local' ? 'Données sur cet appareil uniquement' : sync.status === 'hors ligne' ? 'Hors connexion : la synchronisation reprendra toute seule' : sync.status === 'erreur' ? 'Synchronisation en échec' : 'Pas encore connecté : tes données restent sur cet appareil';
  return `<div class="setgrid"><div class="card stack"><h3 class="ct">Créneaux d'entraînement</h3><div class="mute">Les prochaines séances sont créées à partir de ces créneaux.</div>
  ${s.slots.map((o, i) => `<div class="slot"><div class="grid2"><select data-slot="${i}" data-k="jour" aria-label="Jour du créneau ${i + 1}">${JOURS.map((j, k) => `<option value="${k}"${Number(o.jour) === k ? ' selected' : ''}>${j}</option>`).join('')}</select>
    <select data-slot="${i}" data-k="freq" aria-label="Récurrence du créneau ${i + 1}"><option value="1"${Number(o.freq) === 1 ? ' selected' : ''}>Chaque semaine</option><option value="2"${Number(o.freq) === 2 ? ' selected' : ''}>1 sem. sur 2</option></select></div>
    <div class="grid2" style="margin-top:8px"><label class="tl">Début<input type="time" data-slot="${i}" data-k="debut" value="${o.debut}"></label><label class="tl">Fin<input type="time" data-slot="${i}" data-k="fin" value="${o.fin}"></label></div>
    <div class="row" style="margin-top:8px"><span class="mute sp">${slotDur(o)} min</span><span>Match par défaut</span>${sw(o.match, 'slotMatch', 'Match par défaut', `data-i="${i}"`)}</div>
    <button class="link danger" data-a="delSlot" data-i="${i}">${ic('trash')}Supprimer ce créneau</button></div>`).join('')}
  <button class="btn alt sm" data-a="addSlot">${ic('plus')}Ajouter un créneau</button></div>

  <div class="card stack"><h3 class="ct">Périodes sans entraînement</h3><div class="mute">Vacances, trêve… Aucune séance n'est proposée sur ces dates.</div>
  ${s.pauses.map((p, i) => `<div class="slot"><input type="text" data-pause="${i}" data-k="nom" value="${esc(p.nom)}" aria-label="Nom de la période ${i + 1}"><div class="grid2" style="margin-top:8px"><label class="tl">Du<input type="date" data-pause="${i}" data-k="debut" value="${p.debut}"></label><label class="tl">Au<input type="date" data-pause="${i}" data-k="fin" value="${p.fin}"></label></div><button class="link danger" data-a="delPause" data-i="${i}">${ic('trash')}Supprimer</button></div>`).join('')}
  <button class="btn alt sm" data-a="addPause">${ic('plus')}Ajouter une période</button></div>

  <div class="card stack"><h3 class="ct">Mes éducateurs</h3><div class="mute">Ils sont répartis automatiquement sur les ateliers de chaque séance. Tu peux changer ensuite.</div>
  <div class="chips">${educList().map((n, i) => `<span class="chip educchip">${esc(n)}<button class="xbtn" data-a="delEduc" data-i="${i}" aria-label="Retirer ${esc(n)}">${ic('close')}</button></span>`).join('') || '<span class="mute">Aucun éducateur pour l’instant.</span>'}</div>
  <div class="ask"><label for="neweduc" class="vh">Prénom de l'éducateur</label><input type="text" id="neweduc" placeholder="Prénom (ex. : Julien)" autocomplete="off"><button class="btn" data-a="addEduc" aria-label="Ajouter l'éducateur">${ic('plus')}</button></div></div>

  <div class="card stack"><h3 class="ct">Valeurs par défaut</h3>
  <div class="grid2">${stepper('Enfants', 'settings.defaults.eff')}${stepper('Éducateurs', 'settings.defaults.educ')}${stepper('Ateliers', 'settings.defaults.at')}${stepper('Échauffement', 'settings.defaults.wd', 'min')}${stepper('Transition', 'settings.defaults.trans', 'min')}${stepper('Match mini', 'settings.defaults.matchMin', 'min')}</div>
  <div class="tog"><span><b>Annonce vocale</b><br><span class="mute">« Rotation ! Groupe 1 avec Julien… » à chaque changement</span></span>${sw(s.voice !== false, 'voicePref', 'Annonce vocale')}</div>
  <div class="tog"><span><b>Chrono sur l'écran de verrouillage</b><br><span class="mute">Le temps restant reste visible téléphone verrouillé</span></span>${sw(s.lockScreen !== false, 'lockPref', 'Chrono sur l\'écran de verrouillage')}</div></div>

  <div class="card stack"><h3 class="ct">Assistant IA (facultatif)</h3><div class="mute">Il propose des séances et crée des exercices. Sans lui, l'appli propose les séances à partir de ta bibliothèque.</div>
  ${chips(['OpenAI', 'Gemini'], prov, 'provider')}
  <label for="aikey">Ta clé personnelle ${prov}</label><input type="password" id="aikey" value="${esc(keys[s.ai.provider])}" placeholder="Colle ta clé ici" autocomplete="off">
  <div class="grid2"><button class="btn sm" data-a="saveAI">Enregistrer et tester</button>${keys[s.ai.provider] ? `<button class="btn alt sm" data-a="delKey">Effacer la clé</button>` : ''}</div>
  <details class="more"><summary>Où trouver ma clé ?</summary><p class="mute" style="margin:0">${s.ai.provider === 'openai' ? 'Sur platform.openai.com : menu API keys, puis « Create new secret key ». Copie-la tout de suite, elle ne s\'affiche qu\'une fois.' : 'Sur aistudio.google.com : « Get API key », puis « Create API key ».'} La clé reste sur cet appareil.</p></details></div>

  <div class="card stack"><h3 class="ct">Synchronisation ordi et téléphone</h3>
  <div class="syncst ${sync.user ? 'on' : ''}">${esc(status)}</div>
  ${sync.error ? `<details class="more"><summary>Détails de l'erreur</summary><p class="mute" style="margin:0">${esc(sync.error)}</p></details>` : ''}
  ${sync.user ? `<div class="grid2"><button class="btn alt sm" data-a="syncNow">Synchroniser</button><button class="btn alt sm" data-a="logout">Se déconnecter</button></div>`
    : st.supaConf.url ? `<label for="email">Ton adresse e-mail</label><input type="email" id="email" placeholder="prenom@exemple.fr" autocomplete="email"><button class="btn sm" data-a="login">Recevoir le lien de connexion</button><p class="mute" style="margin:0">Ouvre le lien reçu sur l'appareil à connecter.</p>` : ''}</div>

  <div class="card stack"><h3 class="ct">Mes données</h3><div class="grid2"><button class="btn alt sm" data-a="exportAll">Sauvegarder</button><button class="btn alt sm" data-a="restore">Restaurer</button></div><input type="file" id="restore" accept="application/json,.json" hidden aria-label="Fichier de sauvegarde"></div>

  <details class="more card"><summary>Paramétrage technique (une seule fois)</summary>
  <p class="mute" style="margin-top:0">Rien à toucher en temps normal.</p>
  <label for="aimodel">Modèle d'IA ${prov} <span class="mute">(par défaut : ${DEFAULT_MODELS[s.ai.provider]})</span></label><input type="text" id="aimodel" value="${esc(s.ai.models[s.ai.provider])}" autocapitalize="off" autocorrect="off" spellcheck="false"><button class="link" data-a="resetModel">Remettre le modèle par défaut</button>
  <label for="surl" style="margin-top:12px">Adresse du serveur de synchronisation</label><input type="text" id="surl" value="${esc(st.supaConf.url)}" placeholder="https://xxx.supabase.co">
  <label for="sanon" style="margin-top:8px">Clé publique du serveur</label><input type="text" id="sanon" value="${esc(st.supaConf.anon)}"><button class="btn alt sm" data-a="saveSupa" style="margin-top:8px">Enregistrer</button></details>
  </div><p class="mute" style="text-align:center">Séances Foot · version ${APP_VERSION}</p>`;
};

/* ---------- impression (PDF via « Enregistrer en PDF ») ---------- */
function printHTML(html) { $('#print').innerHTML = html; setTimeout(() => window.print(), 60); }
const printEx = e => `<article class="pex"><h1>${esc(e.nom)}</h1><p class="pm">${esc(e.cat)} · ${esc(e.type)} · ${esc(e.theme)} · ${e.duree} min · ${esc(e.joueurs)}</p>${schemaSVG(e.sch, e.terrain, 'psch')}<p><b>Matériel :</b> ${esc(e.mat)}</p><p class="pre"><b>Consignes :</b> ${esc(e.cons)}</p>${e.var ? `<p class="pre"><b>Variantes :</b> ${esc(e.var)}</p>` : ''}</article>`;
function printSession(s) {
  const b = blocks(s.req, s.plan, exAny);
  printHTML(`<h1>Séance du ${esc(labelDate(s.date))} · ${s.debut.replace(':', 'h')}</h1><p class="pm">${s.req.eff} enfants · ${s.req.educ} éducateurs · ${themesOf(s).join(', ')}</p>
  <table><tbody>${b.list.map(x => `<tr class="${x.k}"><td>${fromMin(toMin(s.debut) + x.start)}</td><td>${esc(x.nom)}${x.k === 'a' && educOf(s, x.id) ? ` · avec ${esc(educOf(s, x.id))}` : ''}</td><td>${x.dur} min</td></tr>`).join('')}</tbody></table>
  ${s.notes ? `<p class="pre"><b>Notes :</b> ${esc(s.notes)}</p>` : ''}${[s.plan.echId, ...s.plan.ats].map(exAny).filter(Boolean).map(e => printEx(e) + (noteOf(s, e.id) ? `<p class="pre"><b>Note :</b> ${esc(noteOf(s, e.id))}</p>` : '')).join('')}${s.groupes ? `<h2>Groupes</h2><p class="pre">${esc(s.groupes)}</p>` : ''}`);
}
async function saveFile(file) {
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: file.name }); return; } } catch (e) { if (e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}

/* ---------- séance : brouillon ---------- */
function newDraft(o) {
  const df = db.settings.defaults, last = db.settings.lastReq || {};
  return {
    id: null, date: o.date, debut: o.debut, fin: o.fin || '', groupes: '', plan: null,
    req: { texte: '', eff: last.eff ?? df.eff, educ: last.educ ?? df.educ, at: last.at ?? df.at, duree: o.duree || 75, match: o.match ?? true, matchMin: df.matchMin,
      themes: last.themes || df.themes, ech: last.ech || df.ech, echId: '', wd: df.wd, trans: df.trans, dat: 0, dup: false, mat: last.mat || df.mat }
  };
}
async function propose() {
  const d = S.draft, r = d.req, rec = recentIds(sessions());
  const tx = $('#txt'); if (tx) r.texte = tx.value;
  st.setSettings({ lastReq: { eff: r.eff, educ: r.educ, at: r.at, themes: r.themes, ech: r.ech, mat: r.mat } });
  d.explication = '';
  if (hasAI()) {
    S.busy = 'ia'; render();
    try {
      const out = await aiSession(r, exercises(), rec);
      const map = {};
      (out.nouveaux || []).forEach((nx, k) => { const e = normalizeExercise(nx, uid); put('exercises', e); map['new-' + k] = e.id; });
      const ids = (out.ats || []).map(id => map[id] || id).filter(id => getEx(id)).slice(0, r.at);
      const base = rulePlan(r, exercises(), rec);
      while (ids.length < r.at && base.ats.length) { const x = base.ats.shift(); if (!ids.includes(x)) ids.push(x); }
      d.plan = { echId: r.echId || (getEx(out.echId) ? out.echId : base.echId), ats: ids, dup: r.dup };
      d.explication = out.explication || '';
    } catch (e) { toast('L\'IA n\'a pas répondu (' + plain(e) + '). Proposition faite à partir de ta bibliothèque.', { long: true }); d.plan = rulePlan(r, exercises(), rec); }
    S.busy = '';
  } else d.plan = rulePlan(r, exercises(), rec);
  assignEducs(d.plan); saveDrafts(); go('proposition');
}

/* ---------- sélecteurs ---------- */
function picker(cat, onPick, exclude = [], onAI) {
  const list = exercises().filter(e => e.cat === cat && !exclude.includes(e.id) && e.statut !== 'a_valider');
  const th = S.draft ? S.draft.req.themes : [];
  list.sort((a, b) => (th.includes(b.theme) - th.includes(a.theme)) || a.nom.localeCompare(b.nom, 'fr'));
  const { d } = sheet(`<div class="row"><h2 class="sh-t sp">Choisir ${cat === 'Atelier' ? 'un atelier' : 'un échauffement'}</h2><button class="iconbtn" data-close aria-label="Fermer">${ic('close')}</button></div>
  ${onAI && hasAI() ? `<button class="btn acc" data-ai style="margin-top:10px">${ic('spark')}Créer avec l'IA pour cette place</button>` : ''}
  <input type="search" placeholder="Rechercher dans ma bibliothèque" aria-label="Rechercher dans ma bibliothèque" style="margin:10px 0">
  <div class="plist">${list.map(e => `<button class="pick" data-pick="${e.id}"><b>${esc(e.nom)}</b><span class="mute">${esc(e.theme)} · ${esc(e.type)}</span></button>`).join('') || '<p class="mute">Aucun autre exercice disponible.</p>'}</div>`, 'Choisir un exercice',
    (e, close) => { if (e.target.closest('[data-ai]')) { close(); onAI(); return; } const p = e.target.closest('[data-pick]'); if (p) { close(); onPick(p.dataset.pick); } });
  d.querySelector('input').addEventListener('input', e => { const q = e.target.value.toLowerCase(); d.querySelectorAll('.pick').forEach(b => { b.hidden = !b.textContent.toLowerCase().includes(q); }); });
}
function newMenu() {
  sheet(`<div class="row"><h2 class="sh-t sp">Nouvel exercice</h2><button class="iconbtn" data-close aria-label="Fermer">${ic('close')}</button></div>
  <div class="plist">
    <button class="pick big" data-v="main">${ic('plus')}<span><b>À la main</b><span class="mute">Fiche et schéma dessiné au doigt</span></span></button>
    <button class="pick big" data-v="decrire">${ic('spark')}<span><b>Décrire à l'IA</b><span class="mute">Une phrase suffit, puis tu affines en discutant</span></span></button>
    <button class="pick big" data-v="importer">${ic('camera')}<span><b>Importer un texte ou une photo</b><span class="mute">Un exercice trouvé ailleurs, mis au format par l'IA</span></span></button>
    <button class="pick big" data-v="json">${ic('file')}<span><b>Importer un fichier JSON</b><span class="mute">Exercices préparés avec Claude</span></span></button>
  </div>`, 'Nouvel exercice', (e, close) => {
    const b = e.target.closest('[data-v]'); if (!b) return; close();
    const v = b.dataset.v;
    if (v === 'main') A.newEx(); else if (v === 'json') go('import'); else { if (!S.ia.ex || S.ia.mode !== v) S.ia = iaInit(v); go('exia'); }
  });
}

/* ---------- rendu ---------- */
function render() {
  const v = S.view;
  $('#view').innerHTML = (V[v] || V.exercices)(); $('#view').dataset.view = v;
  $('#title').textContent = TITLES[v] || '';
  const terr = v === 'terrain';
  document.body.classList.toggle('terrain-on', terr);
  document.body.classList.toggle('locked', terr && T.locked);
  $('#back').hidden = TABS.includes(v) || terr;
  $('#quit').hidden = !terr;
  const hasPrep = v === 'seances' && occurrences(db.settings.slots, db.settings.pauses, new Date(), 28, 1).length;
  $('#fab').hidden = !(v === 'seances' && !hasPrep);
  document.querySelectorAll('.nav button').forEach(b => b.setAttribute('aria-current', b.dataset.tab === S.tab ? 'page' : 'false'));
  const nv = toValidate().length, bd = $('#navbadge'); bd.hidden = !nv; bd.textContent = nv;
  if (v === 'exedit' && S.exDraft) mountEditor($('#editor'), S.exDraft, saveDrafts);
  if (terr && T.ends) { wake(true); if (!T.h) startTimer(); pushLock(); }
}
function keep() { const y = scrollY; render(); scrollTo(0, y); saveDrafts(); }
st.onChange(() => { if (['reglages', 'exercices', 'seances'].includes(S.view)) keep(); });

/* ---------- actions ---------- */
const A = {
  go: t => go(t.dataset.v),
  back: () => history.back(),
  filter: t => { S.filter = t.dataset.v; keep(); },
  newMenu,
  openEx: t => go('exercice', { id: t.dataset.id }),
  newEx: () => { S.exDraft = { id: null, nom: '', cat: 'Atelier', type: 'Technique', theme: (S.draft && S.draft.req.themes[0]) || 'Conduite', duree: 10, joueurs: '', mat: '', cons: '', var: '', sch: [], terrain: 'demi', statut: 'valide', source: '' }; saveDrafts(); go('exedit'); },
  resumeEx: () => go('exedit', S.exDraft.id ? { id: S.exDraft.id } : {}),
  dropEx: () => { const keepD = S.exDraft; S.exDraft = null; saveDrafts(); keep(); toast('Modification abandonnée', { undo: () => { S.exDraft = keepD; saveDrafts(); keep(); } }); },
  editEx: t => { S.exDraft = JSON.parse(JSON.stringify(getEx(t.dataset.id))); saveDrafts(); go('exedit', { id: t.dataset.id }); },
  dupEx: t => { const e = { ...JSON.parse(JSON.stringify(getEx(t.dataset.id))), id: uid() }; e.nom += ' (copie)'; put('exercises', e); toast('Exercice dupliqué'); go('exercice', { id: e.id }, true); },
  delEx: t => { const n = usedIn(t.dataset.id); confirmBox('Supprimer cet exercice ?', () => { remove('exercises', t.dataset.id); toast('Exercice supprimé'); history.back(); }, { detail: n ? `Il est utilisé dans ${n} séance${n > 1 ? 's' : ''} : elle${n > 1 ? 's' : ''} le garderont, mais il disparaîtra de ta bibliothèque.` : '' }); },
  validate: t => { const e = getEx(t.dataset.id); put('exercises', { ...e, statut: 'valide' }); toast('Ajouté à ta bibliothèque'); keep(); },
  reject: t => { const e = getEx(t.dataset.id); remove('exercises', t.dataset.id); history.back(); toast('Exercice rejeté', { undo: () => { put('exercises', { ...e, deleted: false }); keep(); } }); },
  exCat: t => { S.exDraft.cat = t.dataset.v; S.exDraft.type = t.dataset.v === 'Échauffement' ? 'Activation' : 'Technique'; keep(); },
  exType: t => { S.exDraft.type = t.dataset.v; keep(); },
  exTheme: t => { S.exDraft.theme = t.dataset.v; keep(); },
  saveEx: () => { const e = S.exDraft; if (!e.nom.trim()) { toast('Donne un nom à l\'exercice'); $('#fnom').focus(); return; } if (!e.id) e.id = uid(); put('exercises', e); toast('Exercice enregistré'); S.exDraft = null; saveDrafts(); go('exercice', { id: e.id }, true); },
  printEx: t => printHTML(printEx(getEx(t.dataset.id))),
  pngEx: async t => { const e = getEx(t.dataset.id); try { await saveFile(await schemaPNG(e.sch, e.terrain, e.nom.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'schema')); } catch { toast('Impossible de créer l\'image sur cet appareil'); } },
  iaMode: t => { S.ia.mode = t.dataset.v.startsWith('Importer') ? 'importer' : 'decrire'; S.ia.txt = ''; keep(); },
  iaNoImg: () => { S.ia.img = null; keep(); },
  iaStart: async () => {
    const ia = S.ia, txt = ($('#aiph') || $('#aitxt')).value.trim(); ia.txt = txt;
    if (!txt && !ia.img && !ia.target) { toast(ia.mode === 'importer' ? 'Colle un texte ou ajoute une photo' : 'Décris l\'exercice voulu'); return; }
    ia.busy = true; keep();
    try {
      const ctx = slotContext(ia.target);
      const out = ia.mode === 'importer' ? await aiConvert(txt, ia.img) : await aiExercise(txt || 'Propose l\'exercice le plus adapté à cette place dans la séance.', ctx);
      ia.ex = normalizeExercise(out.ex, uid);
      ia.chat = [{ who: 'me', text: ia.mode === 'importer' ? (txt ? 'Mets cet exercice au format de l\'appli.' : 'Mets la fiche de la photo au format de l\'appli.') : (txt || 'Propose-moi un exercice pour cette place.') }, { who: 'ai', text: out.message || 'Voici une proposition. Dis-moi ce qu\'il faut changer.' }];
    } catch (e) { toast('L\'IA n\'a pas pu répondre : ' + plain(e), { long: true }); }
    ia.busy = false; keep();
  },
  iaSend: () => { const m = $('#aimsg'); iaAsk(m.value.trim()); },
  iaQuick: t => iaAsk(t.dataset.v),
  iaSave: () => { const e = { ...S.ia.ex, statut: 'valide', source: S.ia.ex.source || 'IA' }; put('exercises', e); toast('Exercice ajouté à ta bibliothèque'); S.ia = iaInit(); go('exercice', { id: e.id }, true); },
  iaManual: () => { S.exDraft = { ...JSON.parse(JSON.stringify(S.ia.ex)), statut: 'valide', source: 'IA' }; S.ia = iaInit(); saveDrafts(); go('exedit', {}, true); },
  iaReset: () => { S.ia = iaInit(S.ia.mode); keep(); },
  doImport: () => {
    const txt = $('#imp').value, err = $('#imperr');
    try { let o = JSON.parse(txt); if (!Array.isArray(o)) o = o.exercices || o.exercises || [o]; o.forEach(x => put('exercises', normalizeExercise(x, uid))); toast(o.length + ' exercice(s) à valider'); S.filter = 'À valider'; go('exercices', {}, true); }
    catch (e) {
      const m = String(e.message).match(/position (\d+)/), pos = m ? +m[1] : -1;
      const line = pos >= 0 ? txt.slice(0, pos).split('\n').length : 0;
      err.textContent = txt.trim() ? `Le texte n'est pas un JSON valide${line ? ` (vers la ligne ${line})` : ''}. Vérifie qu'il est copié en entier, avec les crochets et les guillemets.` : 'Colle d\'abord le texte à importer.';
      $('#imp').setAttribute('aria-invalid', 'true'); $('#imp').focus();
    }
  },
  copyFormat: async () => { try { await navigator.clipboard.writeText($('pre.code').textContent); toast('Format copié'); } catch { toast('Copie impossible sur cet appareil'); } },

  prep: t => { const o = occurrences(db.settings.slots, db.settings.pauses, new Date(), 28, 4)[+t.dataset.i]; S.draft = newDraft(o); S.draft._depth = 2; saveDrafts(); go('demande'); },
  fab: () => { const nowD = new Date(); S.draft = newDraft({ date: isoDate(nowD), debut: fromMin(nowD.getHours() * 60 + nowD.getMinutes()).replace('h', ':'), duree: 75, match: true }); S.draft._depth = 2; saveDrafts(); go('demande'); },
  resumeDraft: () => { S.draft._depth = S.draft.plan ? 1 : 2; go(S.draft.plan ? 'proposition' : 'demande'); },
  cancelOcc: t => {
    const o = occurrences(db.settings.slots, db.settings.pauses, new Date(), 28, 4)[+t.dataset.i]; if (!o) return;
    const p = { nom: 'Pas d\'entraînement', debut: o.date, fin: o.date };
    st.setSettings({ pauses: [...db.settings.pauses, p] }); keep();
    toast(labelDate(o.date) + ' : pas d\'entraînement', { undo: () => { st.setSettings({ pauses: db.settings.pauses.filter(x => x !== p) }); keep(); } });
  },
  dropDraft: () => { const keepD = S.draft; S.draft = null; saveDrafts(); keep(); toast('Brouillon effacé', { undo: () => { S.draft = keepD; saveDrafts(); keep(); } }); },
  redo: t => {
    const old = getSession(t.dataset.id), o = occurrences(db.settings.slots, db.settings.pauses, new Date(), 28, 1)[0], nowD = new Date();
    const d = newDraft(o || { date: isoDate(nowD), debut: '18:00', duree: old.req.duree, match: old.req.match });
    d.req = { ...JSON.parse(JSON.stringify(old.req)), duree: o ? o.duree : old.req.duree, match: o ? o.match : old.req.match };
    d.plan = JSON.parse(JSON.stringify(old.plan)); d.notes = old.notes || ''; d._depth = 1;
    S.draft = d; saveDrafts(); go('proposition'); toast('Séance recopiée pour ' + labelDate(d.date));
  },
  dec: t => { const p = t.dataset.path, k = p.split('.').pop(); let v = (getPath(p) || 0) - ((LIM[k] || [0, 0, 1])[2]); if (k === 'dat' && v < 6) v = 0; setPath(p, v); keepForm(); },
  inc: t => { const p = t.dataset.path, k = p.split('.').pop(); let v = (getPath(p) || 0) + ((LIM[k] || [0, 0, 1])[2]); if (k === 'dat' && v < 6) v = 6; setPath(p, v); keepForm(); },
  theme: t => { const r = S.draft.req, v = t.dataset.v; r.themes = r.themes.includes(v) ? r.themes.filter(x => x !== v) : [...r.themes, v]; keepForm(); },
  ech: t => { S.draft.req.ech = t.dataset.v; S.draft.req.echId = ''; keepForm(); },
  mat: t => { const r = S.draft.req, v = t.dataset.v; r.mat = r.mat.includes(v) ? r.mat.filter(x => x !== v) : [...r.mat, v]; keepForm(); },
  match: () => { S.draft.req.match = !S.draft.req.match; keepForm(); },
  dup: () => { S.draft.req.dup = !S.draft.req.dup; if (S.draft.plan) S.draft.plan.dup = S.draft.req.dup; keepForm(); },
  propose,
  tools: t => { S.tools = S.tools === t.dataset.id ? null : t.dataset.id; keep(); },
  swap: t => { const d = S.draft, k = t.dataset.k, old = t.dataset.id, cat = k === 'e' ? 'Échauffement' : 'Atelier';
    const ai = () => iaForSlot({ mode: 'replace', k, oldId: old, cat });
    if (k === 'e') picker(cat, id => { d.plan.echId = id; keep(); }, [d.plan.echId], ai); else picker(cat, id => { d.plan.ats[d.plan.ats.indexOf(old)] = id; moveEduc(d.plan, old, id); keep(); }, d.plan.ats, ai); },
  moveAt: t => { const a = S.draft.plan.ats, i = +t.dataset.i, j = i + +t.dataset.d; [a[i], a[j]] = [a[j], a[i]]; keep(); },
  delAt: t => { const d = S.draft, i = +t.dataset.i, id = d.plan.ats[i]; d.plan.ats.splice(i, 1); d.req.at = d.plan.ats.length; S.tools = null; keep();
    toast('Atelier retiré', { undo: () => { d.plan.ats.splice(i, 0, id); d.req.at = d.plan.ats.length; keep(); } }); },
  addAt: () => picker('Atelier', id => { S.draft.plan.ats.push(id); S.draft.req.at = S.draft.plan.ats.length; assignEducs(S.draft.plan); keep(); }, S.draft.plan.ats, () => iaForSlot({ mode: 'add', k: 'a', cat: 'Atelier' })),
  iaUse: () => {
    const tg = S.ia.target, d = S.draft, e = { ...S.ia.ex, cat: tg.cat, statut: 'valide', source: S.ia.ex.source || 'IA' };
    put('exercises', e);
    if (d && d.plan) { if (tg.mode === 'add') { d.plan.ats.push(e.id); d.req.at = d.plan.ats.length; assignEducs(d.plan); } else if (tg.k === 'e') d.plan.echId = e.id; else { d.plan.ats[d.plan.ats.indexOf(tg.oldId)] = e.id; moveEduc(d.plan, tg.oldId, e.id); } }
    S.ia = iaInit(); saveDrafts(); toast('Exercice placé dans la séance et ajouté à ta bibliothèque', { long: true }); history.back();
  },
  saveS: () => { const d = S.draft, g = $('#grp'); if (g) d.groupes = g.value; const rec = put('sessions', { id: d.id || uid(), date: d.date, debut: d.debut, fin: d.fin, req: d.req, plan: d.plan, groupes: d.groupes, notes: d.notes || '', explication: d.explication || '' }); S.draft = null; S.tools = null; saveDrafts(); toast('Séance enregistrée'); const depth = d._depth || 1; S.after = { view: 'seance', p: { id: rec.id } }; history.go(-depth); },
  openS: t => go('seance', { id: t.dataset.id }),
  editS: t => { S.draft = JSON.parse(JSON.stringify(getSession(t.dataset.id))); S.draft._depth = 1; saveDrafts(); go('proposition'); },
  delS: t => confirmBox('Supprimer cette séance ?', () => { remove('sessions', t.dataset.id); toast('Séance supprimée'); history.back(); }),
  printS: t => printSession(getSession(t.dataset.id)),
  terrainS: t => { TR.unlockAudio(); go('terrain', { id: t.dataset.id }); },
  unlockSound: () => { TR.unlockAudio(); setTimeout(() => { keep(); TR.alarm('warn', 'Le son est activé.'); }, 300); },
  play: () => {
    TR.unlockAudio();
    if (!T.ends) { T.ends = endsFrom(Date.now(), tBlocks()); T.planned = false; T.lastI = 0; startTimer(); wake(true); TR.alarm('rot', 'La séance commence. Échauffement.'); }
    else if (T.planned) return;
    else if (T.paused) { shiftFrom(0, Date.now() - T.pausedAt); T.paused = false; wake(true); }
    else { T.paused = true; T.pausedAt = Date.now(); }
    TR.save(T); pushLock(); keep();
  },
  skip: () => {
    const c = curIndex(); if (!T.ends || c.i < 0 || c.i >= T.ends.length) return;
    const now = Date.now();
    if (T.planned) {
      // l'horaire de fin ne bouge pas : les transitions gardent leur durée, le temps gagné va au bloc suivant
      const bl = tBlocks(); T.ends[c.i] = now;
      for (let j = c.i + 1; j < bl.length && bl[j].k === 'tr'; j++) T.ends[j] = Math.min(T.ends[j], T.ends[j - 1] + bl[j].dur * 60000);
    } else shiftFrom(c.i, now - T.ends[c.i]);
    TR.save(T); tick();
  },
  prevBlock: () => {
    const c = curIndex(), bl = tBlocks(); if (!T.ends || T.planned || c.i <= 0) return;
    const i = c.i - 1, now = T.paused ? T.pausedAt : Date.now(); T.ends[i] = now + bl[i].dur * 60000;
    for (let k = i + 1; k < bl.length; k++) T.ends[k] = T.ends[k - 1] + bl[k].dur * 60000;
    T.lastI = i; TR.save(T); keep(); pushLock();
  },
  addMin: () => {
    const c = curIndex(); if (!T.ends || c.i < 0 || c.i >= T.ends.length) return;
    if (T.planned) {
      const nextEnd = T.ends[c.i + 1]; if (nextEnd && T.ends[c.i] + 60000 > nextEnd - 30000) { toast('Impossible : le bloc suivant serait trop court'); return; }
      if (!nextEnd) { toast('Dernier bloc : la séance doit finir à l\'heure'); return; }
      T.ends[c.i] += 60000; toast('+1 minute (prise sur le bloc suivant)');
    } else { shiftFrom(c.i, 60000); toast('+1 minute'); }
    T.warnedI = -1; TR.save(T); tick(); pushLock();
  },
  lockT: () => { T.locked = true; document.body.classList.add('locked'); keep(); },
  restartT: () => confirmBox(T.planned ? 'Ne plus suivre l\'horaire ?' : 'Recommencer la séance depuis le début ?', () => { T.ends = null; T.planned = false; T.paused = false; T.manual = true; T.lastI = 0; TR.save(T); TR.lockScreen(false); keep(); }, { yes: T.planned ? 'Passer en manuel' : 'Recommencer', danger: false, detail: T.planned ? 'Le chrono repartira de l\'échauffement quand tu appuieras sur Démarrer.' : '' }),
  endTerrain: () => { TR.clear(); TR.lockScreen(false); go('seance', { id: T.sid }, true); T.sid = null; },

  addEduc: () => { const el = $('#neweduc'), v = el.value.trim(); if (!v) { el.focus(); return; } const l = educList(); if (!l.includes(v)) st.setSettings({ educs: [...l, v] }); keep(); const n = $('#neweduc'); if (n) n.focus(); },
  delEduc: t => { const l = [...educList()], i = +t.dataset.i, v = l[i]; l.splice(i, 1); st.setSettings({ educs: l }); keep(); toast(v + ' retiré', { undo: () => { const m = [...educList()]; m.splice(i, 0, v); st.setSettings({ educs: m }); keep(); } }); },
  addSlot: () => { db.settings.slots.push({ jour: 3, debut: '18:00', fin: '19:30', freq: 1, match: true }); st.setSettings({}); keep(); },
  delSlot: t => { const i = +t.dataset.i, o = db.settings.slots[i]; db.settings.slots.splice(i, 1); st.setSettings({}); keep(); toast('Créneau supprimé', { undo: () => { db.settings.slots.splice(i, 0, o); st.setSettings({}); keep(); } }); },
  slotMatch: t => { const o = db.settings.slots[+t.dataset.i]; o.match = !o.match; st.setSettings({}); keep(); },
  voicePref: () => { st.setSettings({ voice: db.settings.voice === false }); keep(); },
  lockPref: () => { st.setSettings({ lockScreen: db.settings.lockScreen === false }); keep(); },
  addPause: () => { const d = isoDate(new Date()); db.settings.pauses.push({ nom: 'Vacances', debut: d, fin: d }); st.setSettings({}); keep(); },
  delPause: t => { const i = +t.dataset.i, p = db.settings.pauses[i]; db.settings.pauses.splice(i, 1); st.setSettings({}); keep(); toast('Période supprimée', { undo: () => { db.settings.pauses.splice(i, 0, p); st.setSettings({}); keep(); } }); },
  provider: t => { db.settings.ai.provider = t.dataset.v === 'OpenAI' ? 'openai' : 'gemini'; st.setSettings({}); keep(); },
  saveAI: async t => {
    const p = db.settings.ai.provider; keys[p] = $('#aikey').value.replace(/\s+/g, ''); st.saveKeys();
    const m = $('#aimodel'); if (m && m.value.trim()) db.settings.ai.models[p] = m.value.trim(); st.setSettings({});
    if (!keys[p]) { toast('Clé effacée'); return keep(); }
    t.disabled = true; t.textContent = 'Test en cours…';
    try { await testAI(); toast('Clé enregistrée : l\'assistant IA fonctionne', { long: true }); } catch (e) { toast(plain(e), { long: true }); }
    keep();
  },
  delKey: () => { const p = db.settings.ai.provider, k = keys[p]; keys[p] = ''; st.saveKeys(); keep(); toast('Clé effacée', { undo: () => { keys[p] = k; st.saveKeys(); keep(); } }); },
  resetModel: () => { const p = db.settings.ai.provider; db.settings.ai.models[p] = DEFAULT_MODELS[p]; st.setSettings({}); toast('Modèle par défaut remis'); keep(); },
  saveSupa: async () => { st.saveSupaConf($('#surl').value, $('#sanon').value); toast('Configuration enregistrée'); await st.initSupabase(); keep(); },
  login: async () => { const em = $('#email').value.trim(); if (!em) { toast('Saisis ton adresse e-mail'); return; } try { await st.login(em); toast('Lien envoyé : ouvre-le depuis cet appareil', { long: true }); } catch (e) { toast(plain(e), { long: true }); } },
  logout: () => st.logout(),
  syncNow: () => st.syncNow(),
  restore: () => $('#restore').click(),
  exportAll: () => saveFile(new File([st.exportAll()], 'seances-foot-sauvegarde-' + isoDate(new Date()) + '.json', { type: 'application/json' }))
};
function keepForm() { const tx = $('#txt'); if (tx && S.draft) S.draft.req.texte = tx.value; const m = document.querySelector('details.more'); S.moreOpen = m ? m.open : false; keep(); }
function moveEduc(plan, from, to) { if (plan.educs && plan.educs[from]) { plan.educs[to] = plan.educs[from]; delete plan.educs[from]; } }
function iaForSlot(target) { S.ia = iaInit('decrire'); S.ia.target = target; go('exia'); }
function slotContext(tg) {
  const d = S.draft; if (!d || !tg) return '';
  const r = d.req, n = Math.max(1, d.plan.ats.length + (tg.mode === 'add' ? 1 : 0)), old = tg.oldId ? exAny(tg.oldId) : null;
  const others = [d.plan.echId, ...d.plan.ats].filter(id => id !== tg.oldId).map(id => exAny(id)?.nom).filter(Boolean);
  const tm = timing(r, n);
  return `Contexte : c'est ${tg.cat === 'Échauffement' ? `l'échauffement collectif (${r.eff} enfants ensemble, ${r.wd} min, type souhaité : ${r.ech})` : `un atelier en rotation (groupes d'environ ${Math.ceil(r.eff / (n * (r.dup ? 2 : 1)))} enfants, ${tm.d} min, un éducateur)`}. Catégorie obligatoire : ${tg.cat}. Thèmes de la séance : ${r.themes.join(', ') || 'au choix'}. Matériel disponible : ${r.mat.join(', ')}.${old ? ` Il remplace « ${old.nom} » (${old.theme}).` : ''} Autres exercices de la séance, à ne pas répéter : ${others.join(', ') || 'aucun'}.`;
}
async function iaAsk(instr) {
  const ia = S.ia; if (!instr || ia.busy) return;
  ia.chat.push({ who: 'me', text: instr }); ia.busy = true; keep(); scrollChat();
  try { const out = await aiRefine(ia.ex, ia.chat.slice(0, -1), instr, slotContext(ia.target)); ia.ex = { ...normalizeExercise(out.ex, uid), id: ia.ex.id }; ia.chat.push({ who: 'ai', text: out.message || 'C\'est modifié.' }); }
  catch (e) { ia.chat.push({ who: 'ai', text: 'Je n\'ai pas pu modifier l\'exercice : ' + plain(e) }); }
  ia.busy = false; keep(); scrollChat(); const m = $('#aimsg'); if (m) m.focus();
}
const scrollChat = () => { const a = document.querySelector('.ask'); if (a) a.scrollIntoView({ block: 'center' }); };
function readImage(file) {
  return new Promise((res, rej) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => { const k = Math.min(1, 1280 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', 0.82)); };
    img.onerror = rej; img.src = url;
  });
}

/* ---------- événements ---------- */
document.addEventListener('pointerdown', () => { if (!TR.audioReady()) TR.unlockAudio(); }, { capture: true });
document.addEventListener('click', e => {
  if (T.locked) return;
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.tab) return go(t.dataset.tab);
  if (t.id === 'back') return history.length > 1 ? history.back() : go(S.tab);
  if (t.id === 'fab') return A.fab();
  if (t.id === 'quit') return confirmBox('Quitter le mode terrain ?', () => go('seance', { id: T.sid }), { yes: 'Quitter', danger: false, detail: T.ends ? 'Le chrono continue : tu pourras reprendre depuis la séance.' : 'Tu pourras reprendre là où tu en es.' });
  const a = t.dataset.a; if (a && A[a]) A[a](t);
});
/* Verrou anti-appui : appui long (1 s) pour déverrouiller */
let holdT = null;
document.addEventListener('pointerdown', e => { if (!T.locked || !e.target.closest('[data-unlock]')) return; const u = e.target.closest('[data-unlock]'); u.classList.add('holding'); holdT = setTimeout(() => { T.locked = false; document.body.classList.remove('locked'); render(); try { navigator.vibrate && navigator.vibrate(60); } catch { } }, 1000); });
['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => document.addEventListener(ev, () => { clearTimeout(holdT); document.querySelectorAll('.holding').forEach(x => x.classList.remove('holding')); }, true));
document.addEventListener('keydown', e => {
  const tag = (e.target.tagName || '').toLowerCase(), typing = ['input', 'textarea', 'select'].includes(tag);
  if (e.key === '/' && !typing && S.view === 'exercices') { e.preventDefault(); $('#q').focus(); }
  if (e.key === 'Enter' && !e.shiftKey && e.target.id === 'aimsg') { e.preventDefault(); A.iaSend(); }
  if (e.key === 'Enter' && e.target.id === 'neweduc') { e.preventDefault(); A.addEduc(); }
  if (S.view === 'terrain' && !typing && !T.locked && !document.querySelector('dialog[open]')) { if (e.key === ' ') { e.preventDefault(); A.play(); } if (e.key === 'ArrowRight') A.skip(); if (e.key === 'ArrowLeft') A.prevBlock(); }
  TR.unlockAudio();
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'q') { S.q = t.value; const pos = t.selectionStart; render(); const q = $('#q'); q.focus(); q.setSelectionRange(pos, pos); }
  if (t.dataset.field && S.exDraft) { S.exDraft[t.dataset.field] = t.value; saveDrafts(); }
  if (t.classList.contains('bnote') && S.draft) { S.draft.plan.notes = { ...(S.draft.plan.notes || {}), [t.dataset.id]: t.value }; saveDrafts(); }
  if (t.id === 'notes' && S.draft) { S.draft.notes = t.value; saveDrafts(); }
  if (t.id === 'grp' && S.draft) { S.draft.groupes = t.value; saveDrafts(); }
  if (t.classList.contains('educin') && S.draft) { S.draft.plan.educs = { ...(S.draft.plan.educs || {}), [t.dataset.id]: t.value.trim() }; saveDrafts(); }
  if (t.id === 'txt' && S.draft) { S.draft.req.texte = t.value; saveDrafts(); }
  if (t.id === 'imp') { $('#imperr').textContent = ''; t.removeAttribute('aria-invalid'); }
});
document.addEventListener('change', e => {
  const t = e.target, d = t.dataset;
  if (t.classList.contains('num') && d.path) { const v = parseInt(t.value, 10); if (!isNaN(v)) setPath(d.path, v); else if (d.path.endsWith('.dat')) setPath(d.path, 0); if (d.path.startsWith('draft')) keepForm(); else keep(); return; }
  if (t.id === 'echSel') { S.draft.req.echId = t.value; saveDrafts(); return; }
  if (t.classList.contains('educin')) { const v = t.value.trim(), l = educList(); if (v && !l.includes(v)) st.setSettings({ educs: [...l, v] }); return; }
  if (d.slot !== undefined) { const o = db.settings.slots[+d.slot]; o[d.k] = ['debut', 'fin'].includes(d.k) ? t.value : Number(t.value); st.setSettings({}); keep(); return; }
  if (d.pause !== undefined) { db.settings.pauses[+d.pause][d.k] = t.value; st.setSettings({}); return; }
  if (t.id === 'aiimg' && t.files[0]) { const tx = $('#aitxt'); if (tx) S.ia.txt = tx.value; readImage(t.files[0]).then(d => { S.ia.img = d; keep(); }).catch(() => toast('Cette photo n\'a pas pu être lue')); return; }
  if (t.id === 'restore' && t.files[0]) {
    const f = t.files[0]; t.value = '';
    confirmBox('Restaurer cette sauvegarde ?', () => f.text().then(x => { try { st.importAll(x); toast('Données restaurées'); keep(); } catch { toast('Ce fichier n\'est pas une sauvegarde de Séances Foot', { long: true }); } }),
      { yes: 'Restaurer', danger: false, detail: 'Les exercices et séances de la sauvegarde remplaceront ceux qui portent le même identifiant. Le reste est conservé.' });
  }
});

/* ---------- démarrage ---------- */
$('#ver').textContent = 'v' + APP_VERSION;
{ history.replaceState({ view: 'exercices', p: {} }, ''); render(); const sv = TR.saved(); if (sv && sv.at && Date.now() - sv.at > 6 * 3600e3) TR.clear(); const live = liveSessionNow(); const sid = live ? live.id : (sv && Date.now() - (sv.at || 0) <= 6 * 3600e3 && sv.ends && getSession(sv.sid) ? sv.sid : null); if (sid) { S.autoOpened = sid; go('terrain', { id: sid }); toast(live ? 'Séance du jour ouverte en mode terrain' : 'Séance en cours reprise'); } }
st.initSupabase();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
  reg.update();
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!sessionStorage.getItem('sf-reloaded')) { sessionStorage.setItem('sf-reloaded', '1'); location.reload(); } });
}).catch(() => { });
