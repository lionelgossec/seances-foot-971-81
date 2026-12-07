// Séances Foot : interface
import * as st from './store.js';
import { db, put, remove, getEx, getSession, exercises, sessions, uid, keys, sync } from './store.js';
import { timing, blocks, occurrences, rulePlan, recentIds, labelDate, fromMin, toMin, isoDate, slotDur, normalizeExercise } from './logic.js';
import { schemaSVG, mountEditor, schemaPNG } from './editor.js';
import { hasAI, aiSession, aiExercise, aiConvert, aiRefine, testAI, DEFAULT_MODELS } from './ai.js';

export const APP_VERSION = '1.7';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const JOURS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
const BASE_THEMES = ['Motricité', 'Conduite', 'Passe', 'Contrôle', 'Tir', 'Duel', 'Jeu collectif'];
const ECH_TYPES = ['Activation', 'Relais sans ballon', 'Relais avec ballon', 'Ludique'];
const AT_TYPES = ['Technique', 'Ludique'];
const MAT = ['Plots', 'Chasubles', 'Petits buts', 'Piquets', 'Cerceaux', 'Ballons'];
const LIM = { eff: [4, 80, 1], educ: [1, 12, 1], at: [1, 6, 1], duree: [30, 150, 5], wd: [5, 25, 1], trans: [0, 10, 1], dat: [0, 25, 1], matchMin: [5, 30, 1], exduree: [3, 30, 1] };
const TITLES = { exercices: 'Exercices', exercice: 'Fiche exercice', exedit: 'Exercice', exia: 'Assistant IA', import: 'Importer', seances: 'Séances', demande: 'Nouvelle séance', proposition: 'Proposition', seance: 'Séance', terrain: 'Mode terrain', reglages: 'Réglages' };
const TABS = ['exercices', 'seances', 'reglages'];

const iaInit = (mode = 'decrire') => ({ mode, ex: null, chat: [], img: null, txt: '', busy: false });
const S = { view: 'exercices', p: {}, tab: 'exercices', q: '', filter: 'Tous', draft: null, exDraft: null, busy: '', ia: iaInit() };
const themes = () => [...new Set([...BASE_THEMES, ...exercises().map(e => e.theme).filter(Boolean)])];
const toValidate = () => exercises().filter(e => e.statut === 'a_valider');

/* ---------- navigation (le bouton retour du téléphone fonctionne) ---------- */
function go(view, p = {}, replace = false) {
  leaveTerrain();
  S.view = view; S.p = p; if (TABS.includes(view)) S.tab = view;
  history[replace ? 'replaceState' : 'pushState']({ view, p }, '');
  render(); scrollTo(0, 0);
}
addEventListener('popstate', e => { leaveTerrain(); if (S.after) { const a = S.after; S.after = null; go(a.view, a.p); return; } const s = e.state || { view: 'exercices', p: {} }; S.view = s.view; S.p = s.p || {}; if (TABS.includes(S.view)) S.tab = S.view; render(); });

function toast(m, long) { const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = m; document.body.append(t); setTimeout(() => t.remove(), long ? 4200 : 2200); }

/* ---------- composants ---------- */
const stepper = (label, path, unit = '', auto) => {
  const v = getPath(path);
  return `<div><span class="lab">${label}</span><div class="step"><button type="button" data-a="dec" data-path="${path}" aria-label="${label} : moins">−</button>
  <input class="num" type="number" inputmode="numeric" data-path="${path}" value="${v || (auto ? '' : v)}" placeholder="${auto || ''}" aria-label="${label}">${unit ? `<span class="unit">${unit}</span>` : ''}
  <button type="button" data-a="inc" data-path="${path}" aria-label="${label} : plus">+</button></div></div>`;
};
const chips = (list, sel, a, multi) => `<div class="chips">${list.map(t => `<button type="button" class="chip" data-a="${a}" data-v="${esc(t)}" aria-pressed="${multi ? sel.includes(t) : sel === t}">${esc(t)}</button>`).join('')}</div>`;
const sw = (on, a, label, extra = '') => `<button type="button" class="sw" role="switch" aria-checked="${!!on}" aria-label="${label}" data-a="${a}" ${extra}></button>`;
const pill = t => `<span class="pill">${esc(t)}</span>`;
const exCard = e => `<div class="card"><button class="ex" data-a="openEx" data-id="${e.id}">${schemaSVG(e.sch, e.terrain, '', 'Schéma : ' + esc(e.nom))}<div><h3>${esc(e.nom)}</h3>${pill(e.theme)} <span class="mute">${esc(e.type)} · ${e.duree} min</span>${e.statut === 'a_valider' ? ' <span class="pill warnp">À valider</span>' : ''}<p class="clip">${esc(e.cons)}</p></div></button></div>`;

function getPath(path) { const [root, ...ks] = path.split('.'); let o = root === 'settings' ? db.settings : root === 'ex' ? S.exDraft : S.draft; for (const k of ks) o = o?.[k]; return o; }
function setPath(path, v) {
  const [root, ...ks] = path.split('.'); let o = root === 'settings' ? db.settings : root === 'ex' ? S.exDraft : S.draft;
  const last = ks.pop(); for (const k of ks) o = o[k];
  const lk = LIM[last === 'duree' && root === 'ex' ? 'exduree' : last] || [0, 999, 1];
  o[last] = Math.min(lk[1], Math.max(lk[0], Math.round(v)));
  if (root === 'settings') st.setSettings({});
}

/* ---------- vues ---------- */
const V = {};

V.exercices = () => {
  const q = S.q.toLowerCase(), nv = toValidate().length;
  const list = exercises().filter(e => (S.filter === 'Tous' || (S.filter === 'À valider' ? e.statut === 'a_valider' : e.cat === S.filter))
    && (!q || (e.nom + ' ' + e.theme + ' ' + e.type + ' ' + e.cons).toLowerCase().includes(q))).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  return `<div class="row" style="gap:8px;margin-bottom:10px"><input type="search" id="q" class="sp" placeholder="Rechercher un exercice ou un thème" value="${esc(S.q)}" aria-label="Rechercher"></div>
  <div class="chips" style="margin-bottom:12px">${['Tous', 'Échauffement', 'Atelier', 'À valider'].map(t => `<button class="chip" data-a="filter" data-v="${t}" aria-pressed="${S.filter === t}">${t}${t === 'À valider' && nv ? ` <b class="badge">${nv}</b>` : ''}</button>`).join('')}</div>
  <div class="actions3"><button class="btn alt" data-a="newEx">＋ Créer</button><button class="btn alt" data-a="iaOpen" data-v="decrire">✦ Créer avec l'IA</button><button class="btn alt" data-a="iaOpen" data-v="importer">✦ Importer (texte ou photo)</button></div>
  ${list.length ? `<div class="exgrid">${list.map(exCard).join('')}</div>` : `<div class="card mute">${S.filter === 'À valider' ? "Rien à valider. Les exercices créés par l'IA, par la veille ou depuis Claude arrivent ici." : 'Aucun exercice ne correspond.'}</div>`}
  <button class="link" data-a="go" data-v="import" style="margin-top:6px">Importer un fichier JSON ›</button>`;
};

V.exercice = () => {
  const e = getEx(S.p.id); if (!e) return '<div class="card mute">Exercice introuvable.</div>';
  return `${e.statut === 'a_valider' ? `<div class="card valid"><b>À valider</b><div class="mute" style="margin:2px 0 10px">${e.source ? 'Source : ' + esc(e.source) : 'Proposé automatiquement.'}</div><div class="grid2"><button class="btn" data-a="validate" data-id="${e.id}">Ajouter à ma bibliothèque</button><button class="btn alt" data-a="reject" data-id="${e.id}">Rejeter</button></div></div>` : ''}
  <div class="two"><div class="col-a">${schemaSVG(e.sch, e.terrain, 'pitch-big')}</div><div class="col-b">
  <div class="card"><h2 class="ttl">${esc(e.nom)}</h2><dl><dt>Type</dt><dd>${esc(e.cat)} · ${esc(e.type)}</dd><dt>Thème</dt><dd>${esc(e.theme)}</dd><dt>Durée</dt><dd>${e.duree} min</dd><dt>Joueurs</dt><dd>${esc(e.joueurs) || '—'}</dd><dt>Matériel</dt><dd>${esc(e.mat) || '—'}</dd></dl></div>
  <div class="card"><b>Organisation et consignes</b><p class="pre">${esc(e.cons) || '—'}</p></div>
  ${e.var ? `<div class="card"><b>Variantes</b><p class="pre">${esc(e.var)}</p></div>` : ''}
  <div class="grid2"><button class="btn" data-a="editEx" data-id="${e.id}">Modifier</button><button class="btn alt" data-a="dupEx" data-id="${e.id}">Dupliquer</button>
  <button class="btn alt" data-a="printEx" data-id="${e.id}">PDF / imprimer</button><button class="btn alt" data-a="pngEx" data-id="${e.id}">Image du schéma</button></div>
  <button class="link danger" data-a="delEx" data-id="${e.id}">Supprimer l'exercice</button></div></div>`;
};

V.exedit = () => {
  const e = S.exDraft; if (!e) return '';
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
  <button class="btn acc" data-a="saveEx">Enregistrer l'exercice</button></div></div>`;
};

V.exia = () => {
  if (!hasAI()) return `<div class="card"><div class="alert">Aucune clé API : ajoute ta clé OpenAI ou Gemini dans Réglages.</div><button class="btn alt" data-a="go" data-v="reglages">Ouvrir les réglages</button></div>`;
  const ia = S.ia, busy = ia.busy ? 'disabled' : '', tg = ia.target, oldEx = tg && tg.oldId ? getEx(tg.oldId) : null;
  const banner = tg ? `<div class="card head"><b>Pour ta séance</b><div>${tg.mode === 'add' ? 'Nouvel atelier à ajouter' : `Remplacer « ${esc(oldEx ? oldEx.nom : '')} »`} · ${esc(tg.cat)}. L'IA tient compte des thèmes, du nombre d'enfants et du matériel.</div></div>` : '';
  if (!ia.ex) return `${banner}${chips(['Décrire un exercice', 'Importer un exercice'], ia.mode === 'importer' ? 'Importer un exercice' : 'Décrire un exercice', 'iaMode')}
  <div class="card" style="margin-top:12px">${ia.mode === 'importer'
    ? `<p style="margin-top:0">Colle le texte d'un exercice trouvé ailleurs (site, PDF, message, Claude…) ou ajoute la photo d'une fiche. L'IA le met au format de l'appli, schéma compris.</p>
      <textarea id="aitxt" rows="6" placeholder="Colle ici le texte de l'exercice">${esc(ia.txt || '')}</textarea>
      <label class="btn alt sm filebtn" style="margin-top:10px">📷 ${ia.img ? 'Changer la photo' : 'Ajouter une photo de fiche'}<input type="file" id="aiimg" accept="image/*" hidden></label>
      ${ia.img ? `<div class="row" style="margin-top:8px"><img src="${ia.img}" alt="Photo de la fiche" class="thumb"><button class="link danger" data-a="iaNoImg">Retirer</button></div>` : ''}`
    : `<p style="margin-top:0">Décris l'exercice voulu. L'IA prépare la fiche et le schéma, puis tu l'affines en discutant avec elle.</p>
      <textarea id="aiph" rows="3" placeholder="${tg ? 'Facultatif : précise ce que tu veux, ou laisse vide pour une proposition adaptée' : 'Ex. : jeu de conduite avec opposition pour 8 joueurs, peu de matériel'}">${esc(ia.txt || '')}</textarea>`}
    <div style="margin-top:12px"><button class="btn" data-a="iaStart" ${busy}>${ia.busy ? 'L\'IA prépare la fiche…' : ia.mode === 'importer' ? 'Mettre au format de l\'appli' : 'Créer l\'exercice'}</button></div></div>`;
  const e = ia.ex;
  return `${banner}<div class="two"><div class="col-a sticky">${schemaSVG(e.sch, e.terrain, 'pitch-big')}
  <div class="card"><h2 class="ttl">${esc(e.nom)}</h2><div class="mute" style="margin:-4px 0 8px">${esc(e.cat)} · ${esc(e.type)} · ${esc(e.theme)} · ${e.duree} min · ${esc(e.joueurs)}</div>
  <p class="pre"><b>Matériel :</b> ${esc(e.mat) || '—'}</p><p class="pre"><b>Consignes :</b> ${esc(e.cons)}</p>${e.var ? `<p class="pre"><b>Variante :</b> ${esc(e.var)}</p>` : ''}</div>
  </div><div class="col-b"><div class="chat">${ia.chat.map(m => `<div class="msg ${m.who}">${esc(m.text)}</div>`).join('')}${ia.busy ? '<div class="msg ai">L\'IA modifie l\'exercice…</div>' : ''}</div>
  <div class="chips" style="margin:10px 0">${['Plus simple', 'Plus ludique', 'Avec opposition', 'Pour 10 enfants', 'Ajoute une variante'].map(t => `<button class="chip" data-a="iaQuick" data-v="${t}" ${busy}>${t}</button>`).join('')}</div>
  <div class="ask"><textarea id="aimsg" rows="2" placeholder="Demande une modification : ajoute un défenseur, raccourcis les consignes…" aria-label="Demande une modification"></textarea><button class="btn" data-a="iaSend" ${busy} aria-label="Envoyer">➤</button></div>
  <div class="stack" style="margin-top:14px">${tg ? `<button class="btn acc" data-a="iaUse" ${busy}>Utiliser dans la séance</button>` : `<button class="btn acc" data-a="iaSave" ${busy}>Ajouter à ma bibliothèque</button>`}
  <div class="grid2"><button class="btn alt" data-a="iaManual" ${busy}>Ajuster à la main</button><button class="btn alt" data-a="iaReset" ${busy}>Recommencer</button></div></div></div></div>`;
};

V.import = () => `<div class="card"><p style="margin-top:0">Colle ici un exercice ou une liste d'exercices au format JSON (par exemple préparés avec Claude). Ils arrivent dans « À valider ».</p>
  <textarea id="imp" rows="8" placeholder='[{"nom":"…","cat":"Atelier","theme":"Passe","cons":"…"}]'></textarea>
  <div style="margin-top:12px"><button class="btn" data-a="doImport">Importer</button></div></div>
  <details class="more card"><summary>Voir le format attendu</summary><pre class="code">${esc(JSON.stringify({ nom: 'Nom', cat: 'Atelier', type: 'Technique', theme: 'Passe', duree: 10, joueurs: '4 à 10', mat: 'Plots, ballons', cons: 'Consignes', var: 'Variante', terrain: 'demi', source: 'https://…', sch: [{ t: 'j', x: 30, y: 40, c: 'a' }, { t: 'p', x: 50, y: 20 }, { t: 'b', x: 32, y: 44 }, { t: 'g', x: 50, y: 3 }, { t: 'f', x1: 32, y1: 40, x2: 50, y2: 22, k: 'passe' }] }, null, 1))}</pre>
  <button class="btn alt sm" data-a="copyFormat">Copier le format</button></details>`;

V.seances = () => {
  const oc = occurrences(db.settings.slots, db.settings.pauses, new Date(), 28, 4), all = sessions();
  const find = o => all.find(s => s.date === o.date && s.debut === o.debut);
  const today = isoDate(new Date());
  const past = all.filter(s => s.date < today).sort((a, b) => (b.date + b.debut).localeCompare(a.date + a.debut));
  const futureLoose = all.filter(s => s.date >= today && !oc.some(o => o.date === s.date && o.debut === s.debut));
  return `<h2 class="h2" style="margin-top:4px">Prochaines séances</h2>
  ${oc.length ? oc.map((o, i) => { const s = find(o); return `<div class="card${i === 0 ? ' next1' : ''}"><div class="row"><div class="sp"><b>${esc(labelDate(o.date))} · ${o.debut.replace(':', 'h')} – ${o.fin.replace(':', 'h')}</b><div class="mute">${o.duree} min · ${o.match ? 'avec match' : 'sans match'} · ${s ? '<b class="ok">prête</b>' : 'à préparer'}</div></div></div>
    <div style="margin-top:10px">${s ? `<div class="grid2"><button class="btn" data-a="openS" data-id="${s.id}">Ouvrir</button><button class="btn acc" data-a="terrainS" data-id="${s.id}">Mode terrain</button></div>` : `<button class="btn ${i === 0 ? 'acc' : 'alt sm'}" data-a="prep" data-i="${i}">Préparer</button>`}</div></div>`; }).join('')
    : `<div class="card mute">Aucun créneau à venir. Ajoute tes créneaux dans Réglages.</div>`}
  ${futureLoose.map(s => `<div class="card"><div class="row"><div class="sp"><b>${esc(labelDate(s.date))} · ${s.debut.replace(':', 'h')}</b><div class="mute">Séance hors créneau · prête</div></div><button class="btn alt sm" data-a="openS" data-id="${s.id}">Ouvrir</button></div></div>`).join('')}
  <button class="link" data-a="go" data-v="reglages">Gérer les créneaux ›</button>
  <h2 class="h2">Historique</h2>
  ${past.length ? past.slice(0, 30).map(s => `<div class="card"><div class="row"><div class="sp"><b>${esc(labelDate(s.date))}</b> ${s.req.themes.map(pill).join(' ')}<div class="mute">${s.req.duree} min · ${s.req.eff} enfants · ${s.plan.ats.length} ateliers</div></div><button class="btn alt sm" data-a="openS" data-id="${s.id}">Ouvrir</button></div></div>`).join('') : '<div class="card mute">Les séances passées apparaîtront ici.</div>'}`;
};

V.demande = () => {
  const d = S.draft; if (!d) return '';
  const r = d.req, echs = exercises().filter(e => e.cat === 'Échauffement' && e.statut !== 'a_valider');
  return `<div class="card head"><b>${esc(labelDate(d.date))} · ${d.debut.replace(':', 'h')}${d.fin ? ' – ' + d.fin.replace(':', 'h') : ''}</b><div>Réglages repris de ta dernière séance. Ajuste et valide.</div></div>
  <div class="two"><div class="col-a">
  <div class="f"><label for="txt">Ta demande ${hasAI() ? '(l\'IA en tient compte)' : '(facultatif)'}</label><textarea id="txt" rows="2" placeholder="Ex. : passe et contrôle, beaucoup de jeu">${esc(r.texte)}</textarea></div>
  <div class="grid2 f">${stepper('Enfants', 'draft.req.eff')}${stepper('Durée', 'draft.req.duree', 'min')}${stepper('Éducateurs', 'draft.req.educ')}${stepper('Ateliers', 'draft.req.at')}</div>
  <div class="f"><span class="lab">Thèmes <span class="mute">(un ou plusieurs)</span></span>${chips(themes(), r.themes, 'theme', true)}</div>
  <div class="f tog"><span><b>Match à la fin</b><br><span class="mute">${r.matchMin} min minimum</span></span>${sw(r.match, 'match', 'Match à la fin')}</div>
  </div><div class="col-b">
  <div class="card f"><b>Échauffement collectif</b><div class="mute" style="margin-bottom:10px">Tout le groupe ensemble · ${r.eff} enfants</div>
    <div class="f">${stepper('Durée', 'draft.req.wd', 'min')}</div>
    <div class="f"><span class="lab">Type</span>${chips(ECH_TYPES, r.ech, 'ech')}</div>
    <label for="echSel">Exercice</label><select id="echSel"><option value="">Choisi automatiquement</option>${echs.map(e => `<option value="${e.id}"${r.echId === e.id ? ' selected' : ''}>${esc(e.nom)} (${esc(e.type)})</option>`).join('')}</select></div>
  <details class="more"${S.moreOpen ? ' open' : ''}><summary>Plus de réglages</summary>
    <div class="grid2 f">${stepper('Transition', 'draft.req.trans', 'min')}${stepper('Durée atelier', 'draft.req.dat', 'min', 'Auto')}</div>
    <div class="f tog"><span><b>Doubler les ateliers</b><br><span class="mute">Chaque exercice sur 2 zones</span></span>${sw(r.dup, 'dup', 'Doubler les ateliers')}</div>
    <div class="f"><span class="lab">Matériel disponible</span>${chips(MAT, r.mat, 'mat', true)}</div>
  </details>
  <button class="btn" data-a="propose" ${S.busy ? 'disabled' : ''}>${S.busy ? 'Préparation…' : hasAI() ? '✦ Proposer une séance' : 'Proposer une séance'}</button></div></div>`;
};

const noteOf = (d, id) => (d.plan.notes || {})[id] || '';
function noteBox(d, id, editable) {
  const n = noteOf(d, id);
  if (!editable) return n ? `<p class="note">📝 ${esc(n)}</p>` : '';
  return `<details class="xd"${n ? ' open' : ''}><summary>${n ? '📝 Note' : '＋ Ajouter une note'}</summary><textarea class="bnote" data-id="${id}" rows="2" placeholder="Ex. : sur le terrain 2, insister sur le pied faible">${esc(n)}</textarea></details>`;
}
function planView(d, editable) {
  const r = d.req, b = blocks(r, d.plan, getEx), n = d.plan.ats.length, zones = n * (r.dup ? 2 : 1);
  const [hh] = [toMin(d.debut)];
  const det = e => e ? `<details class="xd"><summary>Voir l'exercice</summary>${schemaSVG(e.sch, e.terrain)}<p class="pre">${esc(e.cons)}</p><p class="mute"><b>Matériel :</b> ${esc(e.mat) || '—'}${e.var ? `<br><b>Variante :</b> ${esc(e.var)}` : ''}</p></details>` : '';
  return `${b.tm.alerts.map(a => `<div class="alert">${esc(a)}</div>`).join('')}
  ${d.explication ? `<div class="card mute">✦ ${esc(d.explication)}</div>` : ''}
  <div class="sum"><div><b>${b.total}</b><span>minutes</span></div><div><b>${n} × ${b.tm.d}</b><span>ateliers (min)</span></div><div><b>${zones ? Math.ceil(r.eff / zones) : 0}</b><span>enfants / groupe</span></div></div>
  ${r.dup ? `<div class="card mute">Ateliers doublés : chaque exercice sur 2 zones, ${zones} groupes.</div>` : ''}
  <div>${b.list.map((x, i) => x.k === 'tr' ? `<div class="blk tr"><div class="t">${x.dur}′</div><div class="b">${esc(x.nom)}</div></div>` : (() => {
    const e = x.id ? getEx(x.id) : null;
    const kind = x.k === 'e' ? `Échauffement collectif · ${r.eff} enfants` : x.k === 'm' ? 'Match' : (r.dup ? `Atelier ${x.num} × 2 zones` : `Atelier ${x.num}`);
    return `<div class="blk ${x.k}"><div class="t">${fromMin(hh + x.start)}</div><div class="b"><div class="row"><div class="sp"><h3>${esc(x.nom)}</h3><div class="mute">${kind} · ${x.dur} min${e ? ' · ' + esc(e.theme) : ''}${e && e.statut === 'a_valider' ? ' · <b class="warnt">nouveau, à valider</b>' : ''}</div></div>
    ${editable && x.k !== 'm' ? `<button class="link" data-a="swap" data-k="${x.k}" data-id="${x.id}">Changer</button>` : ''}</div>
    ${editable && x.k === 'a' ? `<div class="row mini"><button class="link" data-a="moveAt" data-i="${x.num - 1}" data-d="-1" aria-label="Monter" ${x.num === 1 ? 'disabled' : ''}>↑</button><button class="link" data-a="moveAt" data-i="${x.num - 1}" data-d="1" aria-label="Descendre" ${x.num === n ? 'disabled' : ''}>↓</button><button class="link danger" data-a="delAt" data-i="${x.num - 1}">Retirer</button></div>` : ''}
    ${det(e)}${x.id ? noteBox(d, x.id, editable) : ''}</div></div>`; })()).join('')}</div>
  ${editable ? `<button class="btn alt sm" data-a="addAt" style="margin:4px 0 12px">＋ Ajouter un atelier</button>` : ''}`;
}

V.proposition = () => {
  const d = S.draft; if (!d || !d.plan) return '';
  return `<div class="two wide"><div class="col-a">${planView(d, true)}</div><div class="col-b sticky">
  <div class="card"><label for="notes">Notes de séance</label><textarea id="notes" rows="3" placeholder="Consignes générales, matériel à prévoir, éducateurs absents…">${esc(d.notes || '')}</textarea></div>
  <details class="more card"><summary>Groupes (coller depuis Groupes Foot)</summary><textarea id="grp" rows="5" placeholder="Groupe 1 : …">${esc(d.groupes || '')}</textarea></details>
  <div class="stack"><button class="btn acc" data-a="saveS">Enregistrer la séance</button><button class="btn alt" data-a="back">${d._depth === 1 ? 'Annuler' : 'Modifier la demande'}</button></div></div></div>`;
};

V.seance = () => {
  const s = getSession(S.p.id); if (!s) return '<div class="card mute">Séance introuvable.</div>';
  return `<div class="card head"><b>${esc(labelDate(s.date))} · ${s.debut.replace(':', 'h')}${s.fin ? ' – ' + s.fin.replace(':', 'h') : ''}</b><div>${s.req.themes.join(', ') || 'Sans thème'} · ${s.req.eff} enfants · ${s.req.educ} éducateurs</div></div>
  <div class="two wide"><div class="col-a">${planView(s, false)}</div><div class="col-b sticky">
  <button class="btn acc" data-a="terrainS" data-id="${s.id}" style="margin-bottom:12px">Mode terrain</button>
  ${s.notes ? `<div class="card"><b>Notes de séance</b><p class="pre">${esc(s.notes)}</p></div>` : ''}
  ${s.groupes ? `<div class="card"><b>Groupes</b><p class="pre">${esc(s.groupes)}</p></div>` : ''}
  <div class="grid2"><button class="btn alt" data-a="editS" data-id="${s.id}">Modifier</button><button class="btn alt" data-a="printS" data-id="${s.id}">PDF / imprimer</button></div>
  <button class="link danger" data-a="delS" data-id="${s.id}">Supprimer la séance</button></div></div>`;
};

/* ---------- mode terrain : minuteur, signal à chaque changement, écran allumé ---------- */
const T = { sid: null, i: 0, left: null, end: 0, run: false, h: null, lock: null };
const fmt = s => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
let ac = null;
function beep() {
  try { ac = ac || new AudioContext(); [0, .3, .6].forEach(d => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = 880; o.connect(g); g.connect(ac.destination); g.gain.setValueAtTime(.3, ac.currentTime + d); o.start(ac.currentTime + d); o.stop(ac.currentTime + d + .2); }); } catch { }
  try { navigator.vibrate && navigator.vibrate([300, 120, 300]); } catch { }
}
async function wake(on) { try { if (on && 'wakeLock' in navigator) T.lock = await navigator.wakeLock.request('screen'); else if (T.lock) { await T.lock.release(); T.lock = null; } } catch { } }
function leaveTerrain() { clearInterval(T.h); T.run = false; wake(false); }
const tBlocks = () => { const s = getSession(T.sid); return s ? blocks(s.req, s.plan, getEx).list : []; };
function tick() {
  if (!T.run) return;
  T.left = Math.max(0, Math.ceil((T.end - Date.now()) / 1000));
  const c = $('#clock'); if (c) c.textContent = fmt(T.left);
  if (T.left <= 0) nextBlock(true);
}
function nextBlock(auto) {
  const bl = tBlocks(); T.i++; beep();
  if (T.i >= bl.length) { T.run = false; clearInterval(T.h); wake(false); render(); return; }
  T.left = bl[T.i].dur * 60; if (T.run || auto) { T.run = true; T.end = Date.now() + T.left * 1000; }
  render(); const tb = $('#tb'); if (tb) { tb.classList.add('flash'); setTimeout(() => tb.classList.remove('flash'), 1600); }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && T.run) { wake(true); tick(); } });

V.terrain = () => {
  if (!T.sid || T.sid !== S.p.id) { T.sid = S.p.id; T.i = 0; T.left = null; }
  const s = getSession(T.sid); if (!s) return '';
  const bl = tBlocks(), b = bl[T.i] || { nom: 'Séance terminée', dur: 0, k: 'end' }, n = s.plan.ats.length;
  if (T.left == null) T.left = b.dur * 60;
  const e = b.id ? getEx(b.id) : null;
  const rot = b.k === 'a' ? b.num - 1 : null;
  const kind = { tr: 'Changement de bloc', e: `Échauffement collectif · ${s.req.eff} enfants`, m: 'Match', a: `Ateliers en cours · ${n} groupes`, end: 'Bravo !' }[b.k];
  const name = x => x.k === 'a' ? `Rotation ${x.num} / ${n}` : x.nom;
  return `<div class="two"><div class="col-a"><div class="terrain" id="tb"><div class="k">${kind}</div><h2>${esc(name(b))}</h2><div class="clock" id="clock">${fmt(T.left)}</div>
  ${b.k === 'end' ? `<button class="btn" data-a="go" data-v="seances" style="margin-top:14px">Terminer</button>` : `<div class="ctr"><button class="btn" data-a="play">${T.run ? 'Pause' : 'Démarrer'}</button><button class="btn alt" data-a="skip">Suivant</button></div>`}</div>
  ${rot !== null ? `<div class="card"><b>Qui va où</b><div class="rot">${s.plan.ats.map((id, a) => `<div><span>Atelier ${a + 1}</span><b>Groupe ${((a - rot) % n + n) % n + 1}</b><em>${esc(getEx(id)?.nom || '')}</em></div>`).join('')}</div></div>` : ''}
  </div><div class="col-b">
  ${b.k === 'a' ? s.plan.ats.map((id, a) => { const x = getEx(id); return x ? `<details class="card xd"><summary>Atelier ${a + 1} · ${esc(x.nom)}${noteOf(s, id) ? ' 📝' : ''}</summary><p class="pre">${esc(x.cons)}</p>${noteBox(s, id, false)}</details>` : ''; }).join('') : e ? `<div class="card"><b>Consignes</b><p class="pre">${esc(e.cons)}</p>${noteBox(s, e.id, false)}</div>` : ''}
  ${s.notes ? `<div class="card"><b>Notes de séance</b><p class="pre">${esc(s.notes)}</p></div>` : ''}
  <h2 class="h2">Ensuite</h2><ul class="next">${bl.slice(T.i + 1).filter(x => x.k !== 'tr').map(x => `<li><b>${fromMin(toMin(s.debut) + x.start)}</b><span>${esc(name(x))} · ${x.dur} min</span></li>`).join('') || '<li>Fin de séance</li>'}</ul></div></div>`;
};

V.reglages = () => {
  const s = db.settings;
  return `<div class="setgrid"><div class="card stack"><b>Créneaux d'entraînement</b><div class="mute">Les prochaines séances sont créées à partir de ces créneaux.</div>
  ${s.slots.map((o, i) => `<div class="slot"><div class="grid2"><select data-slot="${i}" data-k="jour" aria-label="Jour">${JOURS.map((j, k) => `<option value="${k}"${Number(o.jour) === k ? ' selected' : ''}>${j}</option>`).join('')}</select>
    <select data-slot="${i}" data-k="freq" aria-label="Récurrence"><option value="1"${Number(o.freq) === 1 ? ' selected' : ''}>Chaque semaine</option><option value="2"${Number(o.freq) === 2 ? ' selected' : ''}>Toutes les 2 sem.</option></select></div>
    <div class="grid2" style="margin-top:8px"><label class="tl">Début<input type="time" data-slot="${i}" data-k="debut" value="${o.debut}"></label><label class="tl">Fin<input type="time" data-slot="${i}" data-k="fin" value="${o.fin}"></label></div>
    <div class="row" style="margin-top:8px"><span class="mute sp">${slotDur(o)} min</span><span>Match par défaut</span>${sw(o.match, 'slotMatch', 'Match par défaut', `data-i="${i}"`)}</div>
    <button class="link danger" data-a="delSlot" data-i="${i}">Supprimer ce créneau</button></div>`).join('')}
  <button class="btn alt sm" data-a="addSlot">＋ Ajouter un créneau</button></div>

  <div class="card stack"><b>Périodes sans entraînement</b><div class="mute">Vacances, trêve… Aucune séance n'est proposée sur ces dates.</div>
  ${s.pauses.map((p, i) => `<div class="slot"><input type="text" data-pause="${i}" data-k="nom" value="${esc(p.nom)}" aria-label="Nom de la période"><div class="grid2" style="margin-top:8px"><label class="tl">Du<input type="date" data-pause="${i}" data-k="debut" value="${p.debut}"></label><label class="tl">Au<input type="date" data-pause="${i}" data-k="fin" value="${p.fin}"></label></div><button class="link danger" data-a="delPause" data-i="${i}">Supprimer</button></div>`).join('')}
  <button class="btn alt sm" data-a="addPause">＋ Ajouter une période</button></div>

  <div class="card stack"><b>Valeurs par défaut</b>
  <div class="grid2">${stepper('Enfants', 'settings.defaults.eff')}${stepper('Éducateurs', 'settings.defaults.educ')}${stepper('Ateliers', 'settings.defaults.at')}${stepper('Échauffement', 'settings.defaults.wd', 'min')}${stepper('Transition', 'settings.defaults.trans', 'min')}${stepper('Match mini', 'settings.defaults.matchMin', 'min')}</div></div>

  <div class="card stack"><b>Assistant IA (facultatif)</b><div class="mute">Sans clé, les séances sont proposées par règles à partir de ta bibliothèque. La clé reste sur cet appareil.</div>
  ${chips(['OpenAI', 'Gemini'], s.ai.provider === 'openai' ? 'OpenAI' : 'Gemini', 'provider')}
  <input type="password" id="aikey" value="${esc(keys[s.ai.provider])}" placeholder="Colle ta clé API ${s.ai.provider === 'openai' ? 'OpenAI' : 'Gemini'}" aria-label="Clé API" autocomplete="off">
  <div class="grid2"><button class="btn sm" data-a="saveAI">Enregistrer et tester</button>${keys[s.ai.provider] ? `<button class="btn alt sm" data-a="delKey">Effacer la clé</button>` : ''}</div>
  <details class="more"><summary>Avancé : modèle utilisé</summary><div class="mute" style="margin-bottom:6px">Inutile d'y toucher. Par défaut : ${DEFAULT_MODELS[s.ai.provider]}.</div>
  <input type="text" id="aimodel" value="${esc(s.ai.models[s.ai.provider])}" aria-label="Modèle" autocapitalize="off" autocorrect="off" spellcheck="false"><button class="link" data-a="resetModel">Remettre le modèle par défaut</button></details></div>

  <div class="card stack"><b>Synchronisation ordi / téléphone</b>
  <div class="mute">État : <b>${sync.status === 'local' ? 'sur cet appareil uniquement' : esc(sync.status)}</b>${sync.user ? ' · ' + esc(sync.user.email) : ''}${sync.error ? `<br><span class="warnt">${esc(sync.error)}</span>` : ''}</div>
  ${sync.user ? `<div class="grid2"><button class="btn alt sm" data-a="syncNow">Synchroniser</button><button class="btn alt sm" data-a="logout">Se déconnecter</button></div>`
    : st.supaConf.url ? `<input type="email" id="email" placeholder="Ton adresse e-mail" aria-label="E-mail" autocomplete="email"><button class="btn sm" data-a="login">Recevoir le lien de connexion</button>` : ''}
  <details class="more"><summary>Configuration Supabase</summary><input type="text" id="surl" value="${esc(st.supaConf.url)}" placeholder="URL du projet (https://xxx.supabase.co)" aria-label="URL Supabase" style="margin-bottom:8px"><input type="text" id="sanon" value="${esc(st.supaConf.anon)}" placeholder="Clé publique (anon)" aria-label="Clé anon"><button class="btn alt sm" data-a="saveSupa" style="margin-top:8px">Enregistrer</button></details></div>

  <div class="card stack"><b>Mes données</b><div class="grid2"><button class="btn alt sm" data-a="exportAll">Sauvegarder</button><label class="btn alt sm filebtn">Restaurer<input type="file" id="restore" accept="application/json,.json" hidden></label></div></div>
  </div><p class="mute" style="text-align:center">Séances Foot · version ${APP_VERSION}</p>`;
};

/* ---------- impression (PDF via « Enregistrer en PDF ») ---------- */
function printHTML(html) { $('#print').innerHTML = html; setTimeout(() => window.print(), 60); }
const printEx = e => `<article class="pex"><h1>${esc(e.nom)}</h1><p class="pm">${esc(e.cat)} · ${esc(e.type)} · ${esc(e.theme)} · ${e.duree} min · ${esc(e.joueurs)}</p>${schemaSVG(e.sch, e.terrain, 'psch')}<p><b>Matériel :</b> ${esc(e.mat)}</p><p class="pre"><b>Consignes :</b> ${esc(e.cons)}</p>${e.var ? `<p class="pre"><b>Variantes :</b> ${esc(e.var)}</p>` : ''}</article>`;
function printSession(s) {
  const b = blocks(s.req, s.plan, getEx);
  printHTML(`<h1>Séance du ${esc(labelDate(s.date))} · ${s.debut.replace(':', 'h')}</h1><p class="pm">${s.req.eff} enfants · ${s.req.educ} éducateurs · ${s.req.themes.join(', ')}</p>
  <table><tbody>${b.list.map(x => `<tr class="${x.k}"><td>${fromMin(toMin(s.debut) + x.start)}</td><td>${esc(x.nom)}</td><td>${x.dur} min</td></tr>`).join('')}</tbody></table>
  ${s.notes ? `<p class="pre"><b>Notes :</b> ${esc(s.notes)}</p>` : ''}${[s.plan.echId, ...s.plan.ats].map(getEx).filter(Boolean).map(e => printEx(e) + (noteOf(s, e.id) ? `<p class="pre"><b>Note :</b> ${esc(noteOf(s, e.id))}</p>` : '')).join('')}${s.groupes ? `<h2>Groupes</h2><p class="pre">${esc(s.groupes)}</p>` : ''}`);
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
    } catch (e) { toast('IA indisponible (' + e.message + '). Proposition par règles.', true); d.plan = rulePlan(r, exercises(), rec); }
    S.busy = '';
  } else d.plan = rulePlan(r, exercises(), rec);
  go('proposition');
}

/* ---------- sélecteur d'exercice ---------- */
function picker(cat, onPick, exclude = [], onAI) {
  const list = exercises().filter(e => e.cat === cat && !exclude.includes(e.id) && e.statut !== 'a_valider');
  const th = S.draft ? S.draft.req.themes : [];
  list.sort((a, b) => (th.includes(b.theme) - th.includes(a.theme)) || a.nom.localeCompare(b.nom, 'fr'));
  const el = document.createElement('div'); el.className = 'sheet';
  el.innerHTML = `<div role="dialog" aria-modal="true" aria-label="Choisir un exercice"><div class="row"><h2 class="sp" style="font-size:24px">Choisir ${cat === 'Atelier' ? 'un atelier' : 'un échauffement'}</h2><button class="back dark" data-close aria-label="Fermer">✕</button></div>
  ${onAI && hasAI() ? `<button class="btn acc" data-ai style="margin-top:10px">✦ Créer avec l'IA pour cette place</button>` : ''}
  <input type="search" placeholder="Rechercher dans ma bibliothèque" aria-label="Rechercher" style="margin:10px 0">
  <div class="plist">${list.map(e => `<button class="pick" data-pick="${e.id}"><b>${esc(e.nom)}</b><span class="mute">${esc(e.theme)} · ${esc(e.type)}</span></button>`).join('') || '<p class="mute">Aucun autre exercice disponible.</p>'}</div></div>`;
  document.body.append(el);
  const close = () => el.remove();
  el.addEventListener('click', e => { if (e.target === el || e.target.closest('[data-close]')) close(); if (e.target.closest('[data-ai]')) { close(); onAI(); return; } const p = e.target.closest('[data-pick]'); if (p) { close(); onPick(p.dataset.pick); } });
  el.querySelector('input').addEventListener('input', e => { const q = e.target.value.toLowerCase(); el.querySelectorAll('.pick').forEach(b => { b.hidden = !b.textContent.toLowerCase().includes(q); }); });
}

/* ---------- rendu ---------- */
function render() {
  const v = S.view;
  $('#view').innerHTML = (V[v] || V.exercices)(); $('#view').dataset.view = v;
  $('#title').textContent = TITLES[v] || '';
  $('#back').hidden = TABS.includes(v);
  $('#fab').hidden = !['exercices', 'seances'].includes(v);
  document.querySelectorAll('.nav button').forEach(b => b.setAttribute('aria-current', b.dataset.tab === S.tab));
  const nv = toValidate().length, bd = $('#navbadge'); bd.hidden = !nv; bd.textContent = nv;
  if (v === 'exedit' && S.exDraft) mountEditor($('#editor'), S.exDraft);
}
function keep() { const y = scrollY; render(); scrollTo(0, y); }
st.onChange(() => { if (['reglages', 'exercices', 'seances'].includes(S.view)) keep(); });

/* ---------- actions ---------- */
const A = {
  go: t => go(t.dataset.v),
  back: () => history.back(),
  filter: t => { S.filter = t.dataset.v; keep(); },
  openEx: t => go('exercice', { id: t.dataset.id }),
  newEx: () => { S.exDraft = { id: null, nom: '', cat: 'Atelier', type: 'Technique', theme: (S.draft && S.draft.req.themes[0]) || 'Conduite', duree: 10, joueurs: '', mat: '', cons: '', var: '', sch: [], terrain: 'demi', statut: 'valide', source: '' }; go('exedit'); },
  editEx: t => { S.exDraft = JSON.parse(JSON.stringify(getEx(t.dataset.id))); go('exedit', { id: t.dataset.id }); },
  dupEx: t => { const e = { ...JSON.parse(JSON.stringify(getEx(t.dataset.id))), id: uid() }; e.nom += ' (copie)'; put('exercises', e); toast('Exercice dupliqué'); go('exercice', { id: e.id }, true); },
  delEx: t => confirmBox('Supprimer cet exercice ?', () => { remove('exercises', t.dataset.id); toast('Exercice supprimé'); history.back(); }),
  validate: t => { const e = getEx(t.dataset.id); put('exercises', { ...e, statut: 'valide' }); toast('Ajouté à ta bibliothèque'); keep(); },
  reject: t => { remove('exercises', t.dataset.id); toast('Exercice rejeté'); history.back(); },
  exCat: t => { S.exDraft.cat = t.dataset.v; S.exDraft.type = t.dataset.v === 'Échauffement' ? 'Activation' : 'Technique'; keepEdit(); },
  exType: t => { S.exDraft.type = t.dataset.v; keepEdit(); },
  exTheme: t => { S.exDraft.theme = t.dataset.v; keepEdit(); },
  saveEx: () => { const e = S.exDraft; if (!e.nom.trim()) { toast('Donne un nom à l\'exercice'); $('#fnom').focus(); return; } if (!e.id) e.id = uid(); put('exercises', e); toast('Exercice enregistré'); S.exDraft = null; go('exercice', { id: e.id }, true); },
  printEx: t => printHTML(printEx(getEx(t.dataset.id))),
  pngEx: async t => { const e = getEx(t.dataset.id); try { await saveFile(await schemaPNG(e.sch, e.terrain, e.nom.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'schema')); } catch { toast('Image impossible sur cet appareil'); } },
  iaOpen: t => { if (!S.ia.ex || S.ia.mode !== t.dataset.v) S.ia = iaInit(t.dataset.v); go('exia'); },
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
    } catch (e) { toast('Erreur IA : ' + e.message, true); }
    ia.busy = false; keep();
  },
  iaSend: () => iaAsk($('#aimsg').value.trim()),
  iaQuick: t => iaAsk(t.dataset.v),
  iaSave: () => { const e = { ...S.ia.ex, statut: 'valide', source: S.ia.ex.source || 'IA' }; put('exercises', e); toast('Exercice ajouté à ta bibliothèque'); S.ia = iaInit(); go('exercice', { id: e.id }, true); },
  iaManual: () => { S.exDraft = { ...JSON.parse(JSON.stringify(S.ia.ex)), statut: 'valide', source: 'IA' }; S.ia = iaInit(); go('exedit', {}, true); },
  iaReset: () => { S.ia = iaInit(S.ia.mode); keep(); },
  doImport: () => {
    try { let o = JSON.parse($('#imp').value); if (!Array.isArray(o)) o = o.exercices || o.exercises || [o]; o.forEach(x => put('exercises', normalizeExercise(x, uid))); toast(o.length + ' exercice(s) à valider'); S.filter = 'À valider'; go('exercices', {}, true); }
    catch { toast('JSON non valide : vérifie le texte collé', true); }
  },
  copyFormat: async () => { try { await navigator.clipboard.writeText($('pre.code').textContent); toast('Format copié'); } catch { toast('Copie impossible'); } },

  prep: t => { const o = occurrences(db.settings.slots, db.settings.pauses, new Date(), 28, 4)[+t.dataset.i]; S.draft = newDraft(o); S.draft._depth = 2; go('demande'); },
  fab: () => { const o = occurrences(db.settings.slots, db.settings.pauses, new Date(), 28, 1)[0]; const nowD = new Date(); S.draft = newDraft(o || { date: isoDate(nowD), debut: fromMin(nowD.getHours() * 60 + nowD.getMinutes()).replace('h', ':'), duree: 75, match: true }); S.draft._depth = 2; go('demande'); },
  dec: t => { const p = t.dataset.path, k = p.split('.').pop(); let v = (getPath(p) || 0) - ((LIM[k] || [0, 0, 1])[2]); if (k === 'dat' && v < 6) v = 0; setPath(p, v); keepForm(); },
  inc: t => { const p = t.dataset.path, k = p.split('.').pop(); let v = (getPath(p) || 0) + ((LIM[k] || [0, 0, 1])[2]); if (k === 'dat' && v < 6) v = 6; setPath(p, v); keepForm(); },
  theme: t => { const r = S.draft.req, v = t.dataset.v; r.themes = r.themes.includes(v) ? r.themes.filter(x => x !== v) : [...r.themes, v]; keepForm(); },
  ech: t => { S.draft.req.ech = t.dataset.v; S.draft.req.echId = ''; keepForm(); },
  mat: t => { const r = S.draft.req, v = t.dataset.v; r.mat = r.mat.includes(v) ? r.mat.filter(x => x !== v) : [...r.mat, v]; keepForm(); },
  match: () => { S.draft.req.match = !S.draft.req.match; keepForm(); },
  dup: () => { S.draft.req.dup = !S.draft.req.dup; if (S.draft.plan) S.draft.plan.dup = S.draft.req.dup; keepForm(); },
  propose,
  swap: t => { const d = S.draft, k = t.dataset.k, old = t.dataset.id, cat = k === 'e' ? 'Échauffement' : 'Atelier';
    const ai = () => iaForSlot({ mode: 'replace', k, oldId: old, cat });
    if (k === 'e') picker(cat, id => { d.plan.echId = id; keep(); }, [d.plan.echId], ai); else picker(cat, id => { d.plan.ats[d.plan.ats.indexOf(old)] = id; keep(); }, d.plan.ats, ai); },
  moveAt: t => { const a = S.draft.plan.ats, i = +t.dataset.i, j = i + +t.dataset.d; [a[i], a[j]] = [a[j], a[i]]; keep(); },
  delAt: t => { S.draft.plan.ats.splice(+t.dataset.i, 1); S.draft.req.at = S.draft.plan.ats.length; keep(); },
  addAt: () => picker('Atelier', id => { S.draft.plan.ats.push(id); S.draft.req.at = S.draft.plan.ats.length; keep(); }, S.draft.plan.ats, () => iaForSlot({ mode: 'add', k: 'a', cat: 'Atelier' })),
  iaUse: () => {
    const tg = S.ia.target, d = S.draft, e = { ...S.ia.ex, cat: tg.cat, statut: 'valide', source: S.ia.ex.source || 'IA' };
    put('exercises', e);
    if (d && d.plan) { if (tg.mode === 'add') { d.plan.ats.push(e.id); d.req.at = d.plan.ats.length; } else if (tg.k === 'e') d.plan.echId = e.id; else d.plan.ats[d.plan.ats.indexOf(tg.oldId)] = e.id; }
    S.ia = iaInit(); toast('Exercice placé dans la séance et ajouté à ta bibliothèque', true); history.back();
  },
  saveS: () => { const d = S.draft, g = $('#grp'); if (g) d.groupes = g.value; const rec = put('sessions', { id: d.id || uid(), date: d.date, debut: d.debut, fin: d.fin, req: d.req, plan: d.plan, groupes: d.groupes, notes: d.notes || '', explication: d.explication || '' }); S.draft = null; toast('Séance enregistrée'); const depth = d._depth || 1; S.after = { view: 'seance', p: { id: rec.id } }; history.go(-depth); },
  openS: t => go('seance', { id: t.dataset.id }),
  editS: t => { S.draft = JSON.parse(JSON.stringify(getSession(t.dataset.id))); S.draft._depth = 1; go('proposition'); },
  delS: t => confirmBox('Supprimer cette séance ?', () => { remove('sessions', t.dataset.id); toast('Séance supprimée'); history.back(); }),
  printS: t => printSession(getSession(t.dataset.id)),
  terrainS: t => { T.sid = t.dataset.id; T.i = 0; T.left = null; go('terrain', { id: t.dataset.id }); },
  play: t => {
    try { ac = ac || new AudioContext(); ac.resume(); } catch { }
    T.run = !T.run; clearInterval(T.h);
    if (T.run) { T.end = Date.now() + T.left * 1000; T.h = setInterval(tick, 500); wake(true); } else wake(false);
    t.textContent = T.run ? 'Pause' : 'Démarrer';
  },
  skip: () => { const was = T.run; nextBlock(false); if (!was) { T.run = false; render(); } },

  addSlot: () => { db.settings.slots.push({ jour: 3, debut: '18:00', fin: '19:30', freq: 1, match: true }); st.setSettings({}); keep(); },
  delSlot: t => { db.settings.slots.splice(+t.dataset.i, 1); st.setSettings({}); keep(); },
  slotMatch: t => { const o = db.settings.slots[+t.dataset.i]; o.match = !o.match; st.setSettings({}); keep(); },
  addPause: () => { const d = isoDate(new Date()); db.settings.pauses.push({ nom: 'Vacances', debut: d, fin: d }); st.setSettings({}); keep(); },
  delPause: t => { db.settings.pauses.splice(+t.dataset.i, 1); st.setSettings({}); keep(); },
  provider: t => { db.settings.ai.provider = t.dataset.v === 'OpenAI' ? 'openai' : 'gemini'; st.setSettings({}); keep(); },
  saveAI: async t => {
    const p = db.settings.ai.provider; keys[p] = $('#aikey').value.replace(/\s+/g, ''); st.saveKeys();
    const m = $('#aimodel').value.trim(); db.settings.ai.models[p] = m || DEFAULT_MODELS[p]; st.setSettings({});
    if (!keys[p]) { toast('Clé effacée'); return keep(); }
    t.disabled = true; t.textContent = 'Test en cours…';
    try { await testAI(); toast('Clé enregistrée : l\'assistant IA fonctionne ✓', true); } catch (e) { toast(e.message, true); }
    keep();
  },
  delKey: () => { keys[db.settings.ai.provider] = ''; st.saveKeys(); toast('Clé effacée'); keep(); },
  resetModel: () => { const p = db.settings.ai.provider; db.settings.ai.models[p] = DEFAULT_MODELS[p]; st.setSettings({}); toast('Modèle par défaut remis'); keep(); },
  saveSupa: async () => { st.saveSupaConf($('#surl').value, $('#sanon').value); toast('Configuration enregistrée'); await st.initSupabase(); keep(); },
  login: async () => { const em = $('#email').value.trim(); if (!em) return; try { await st.login(em); toast('Lien envoyé : ouvre-le depuis cet appareil', true); } catch (e) { toast('Erreur : ' + e.message, true); } },
  logout: () => st.logout(),
  syncNow: () => st.syncNow(),
  exportAll: () => saveFile(new File([st.exportAll()], 'seances-foot-sauvegarde-' + isoDate(new Date()) + '.json', { type: 'application/json' }))
};
function keepForm() { const tx = $('#txt'); if (tx && S.draft) S.draft.req.texte = tx.value; const m = document.querySelector('details.more'); S.moreOpen = m ? m.open : false; keep(); }
function keepEdit() { keep(); }
function iaForSlot(target) { S.ia = iaInit('decrire'); S.ia.target = target; go('exia'); }
function slotContext(tg) {
  const d = S.draft; if (!d || !tg) return '';
  const r = d.req, n = Math.max(1, d.plan.ats.length + (tg.mode === 'add' ? 1 : 0)), old = tg.oldId ? getEx(tg.oldId) : null;
  const others = [d.plan.echId, ...d.plan.ats].filter(id => id !== tg.oldId).map(id => getEx(id)?.nom).filter(Boolean);
  const tm = timing(r, n);
  return `Contexte : c'est ${tg.cat === 'Échauffement' ? `l'échauffement collectif (${r.eff} enfants ensemble, ${r.wd} min, type souhaité : ${r.ech})` : `un atelier en rotation (groupes d'environ ${Math.ceil(r.eff / (n * (r.dup ? 2 : 1)))} enfants, ${tm.d} min, un éducateur)`}. Catégorie obligatoire : ${tg.cat}. Thèmes de la séance : ${r.themes.join(', ') || 'au choix'}. Matériel disponible : ${r.mat.join(', ')}.${old ? ` Il remplace « ${old.nom} » (${old.theme}).` : ''} Autres exercices de la séance, à ne pas répéter : ${others.join(', ') || 'aucun'}.`;
}
async function iaAsk(instr) {
  const ia = S.ia; if (!instr || ia.busy) return;
  ia.chat.push({ who: 'me', text: instr }); ia.busy = true; keep(); scrollChat();
  try { const out = await aiRefine(ia.ex, ia.chat.slice(0, -1), instr, slotContext(ia.target)); ia.ex = { ...normalizeExercise(out.ex, uid), id: ia.ex.id }; ia.chat.push({ who: 'ai', text: out.message || 'C\'est modifié.' }); }
  catch (e) { ia.chat.push({ who: 'ai', text: 'Erreur : ' + e.message }); }
  ia.busy = false; keep(); scrollChat();
}
const scrollChat = () => { const a = document.querySelector('.ask'); if (a) a.scrollIntoView({ block: 'center' }); };
function readImage(file) {
  return new Promise((res, rej) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => { const k = Math.min(1, 1280 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', 0.82)); };
    img.onerror = rej; img.src = url;
  });
}
function confirmBox(msg, ok) {
  const el = document.createElement('div'); el.className = 'sheet';
  el.innerHTML = `<div role="alertdialog" aria-modal="true" aria-label="${esc(msg)}"><h2 style="font-size:24px;margin-bottom:14px">${esc(msg)}</h2><div class="grid2"><button class="btn alt" data-no>Annuler</button><button class="btn dangerb" data-yes>Supprimer</button></div></div>`;
  document.body.append(el);
  el.addEventListener('click', e => { if (e.target === el || e.target.closest('[data-no]')) el.remove(); if (e.target.closest('[data-yes]')) { el.remove(); ok(); } });
}

document.addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.tab) return go(t.dataset.tab);
  if (t.id === 'back') return history.length > 1 ? history.back() : go(S.tab);
  if (t.id === 'fab') return A.fab();
  const a = t.dataset.a; if (a && A[a]) A[a](t);
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'q') { S.q = t.value; const pos = t.selectionStart; render(); const q = $('#q'); q.focus(); q.setSelectionRange(pos, pos); }
  if (t.dataset.field && S.exDraft) S.exDraft[t.dataset.field] = t.value;
  if (t.classList.contains('bnote') && S.draft) { S.draft.plan.notes = { ...(S.draft.plan.notes || {}), [t.dataset.id]: t.value }; }
  if (t.id === 'notes' && S.draft) S.draft.notes = t.value;
  if (t.id === 'grp' && S.draft) S.draft.groupes = t.value;
});
document.addEventListener('change', e => {
  const t = e.target, d = t.dataset;
  if (t.classList.contains('num') && d.path) { const v = parseInt(t.value, 10); if (!isNaN(v)) setPath(d.path, v); else if (d.path.endsWith('.dat')) setPath(d.path, 0); if (d.path.startsWith('draft')) keepForm(); else keep(); return; }
  if (t.id === 'echSel') { S.draft.req.echId = t.value; return; }
  if (d.slot !== undefined) { const o = db.settings.slots[+d.slot]; o[d.k] = ['debut', 'fin'].includes(d.k) ? t.value : Number(t.value); st.setSettings({}); keep(); return; }
  if (d.pause !== undefined) { db.settings.pauses[+d.pause][d.k] = t.value; st.setSettings({}); return; }
  if (t.id === 'aiimg' && t.files[0]) { const tx = $('#aitxt'); if (tx) S.ia.txt = tx.value; readImage(t.files[0]).then(d => { S.ia.img = d; keep(); }).catch(() => toast('Photo illisible')); return; }
  if (t.id === 'restore' && t.files[0]) { t.files[0].text().then(x => { try { st.importAll(x); toast('Données restaurées'); keep(); } catch { toast('Fichier non reconnu', true); } }); }
});

/* ---------- démarrage ---------- */
$('#ver').textContent = 'v' + APP_VERSION;
history.replaceState({ view: 'exercices', p: {} }, '');
render();
st.initSupabase();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
  reg.update();
  // Nouvelle version installée : on recharge une fois pour l'afficher
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!sessionStorage.getItem('sf-reloaded')) { sessionStorage.setItem('sf-reloaded', '1'); location.reload(); } });
}).catch(() => { });
