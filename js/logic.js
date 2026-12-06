// Logique pure (sans interface) : calcul de la trame, créneaux, propositions par règles

export const toMin = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0); };
export const fromMin = m => String(Math.floor(m / 60) % 24).padStart(2, '0') + 'h' + String(m % 60).padStart(2, '0');
export const slotDur = s => Math.max(0, toMin(s.fin) - toMin(s.debut));
export const isoDate = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
export const parseDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const labelDate = s => { const t = parseDate(s).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'short' }); return t.charAt(0).toUpperCase() + t.slice(1); };

/* Trame : échauffement collectif, ateliers en rotation, transition à chaque changement de bloc,
   match facultatif d'au moins matchMin minutes, prioritaire sur la durée des ateliers. */
export function timing(req, n) {
  const W = req.wd, T = req.trans, nt = n + (req.match ? 1 : 0), TT = T * nt, alerts = [];
  let d, m = 0, extra = 0;
  if (n <= 0) return { W, d: 0, m: req.match ? req.duree - W - (req.match ? T : 0) : 0, extra: 0, alerts: ['Ajoute au moins un atelier.'], TT };
  if (req.dat) {
    d = req.dat;
    const rest = req.duree - W - TT - n * d;
    if (req.match) m = rest;
    else if (rest < 0) alerts.push(`La séance dépasse la durée prévue de ${-rest} min.`);
    else extra = 0;
  } else if (req.match) {
    d = Math.floor((req.duree - W - TT - req.matchMin) / n);
    m = req.duree - W - TT - n * d;
  } else {
    const av = req.duree - W - TT;
    d = Math.floor(av / n); extra = av - n * d;
  }
  if (req.match && m < req.matchMin) alerts.push(`Match de ${Math.max(m, 0)} min seulement (${req.matchMin} min minimum). Retire un atelier ou réduis la durée des ateliers.`);
  if (d < 8) alerts.push(`Ateliers de ${Math.max(d, 0)} min : c'est court. Retire un atelier ou allonge la séance.`);
  const zones = n * (req.dup ? 2 : 1);
  if (zones > req.educ) alerts.push(`${zones} zones d'atelier pour ${req.educ} éducateurs : ${zones - req.educ} zone${zones - req.educ > 1 ? 's' : ''} sans adulte.`);
  return { W, d, m, extra, alerts, TT };
}

/* Blocs de la séance, avec heure de début relative (minutes) */
export function blocks(req, plan, getEx) {
  const n = plan.ats.length, tm = timing(req, n), out = [];
  let t = 0;
  const add = b => { out.push({ ...b, start: t }); t += b.dur; };
  const ech = getEx(plan.echId);
  add({ k: 'e', nom: ech ? ech.nom : 'Échauffement', dur: tm.W, id: plan.echId });
  plan.ats.forEach((id, i) => {
    add({ k: 'tr', nom: i ? 'Rotation' : 'Installation des ateliers', dur: req.trans });
    const ex = getEx(id);
    add({ k: 'a', nom: ex ? ex.nom : 'Atelier', dur: tm.d + (i === n - 1 ? tm.extra : 0), id, num: i + 1 });
  });
  if (req.match) { add({ k: 'tr', nom: 'Installation du match', dur: req.trans }); add({ k: 'm', nom: 'Match', dur: Math.max(tm.m, 0) }); }
  return { list: out, total: t, tm };
}

/* Prochaines séances à partir des créneaux, hors périodes de pause */
export function occurrences(slots, pauses = [], from = new Date(), days = 28, max = 4) {
  const out = [], start = new Date(from); start.setHours(0, 0, 0, 0);
  const inPause = s => pauses.some(p => p.debut && p.fin && s >= p.debut && s <= p.fin);
  slots.forEach((sl, si) => {
    let first = null;
    for (let k = 0; k < days; k++) {
      const dt = new Date(start); dt.setDate(start.getDate() + k);
      if (dt.getDay() !== Number(sl.jour)) continue;
      if (first === null) first = k;
      if (Number(sl.freq) === 2 && ((k - first) / 7) % 2) continue;
      const date = isoDate(dt);
      if (inPause(date)) continue;
      if (k === 0 && toMin(sl.fin) < from.getHours() * 60 + from.getMinutes()) continue;
      out.push({ date, debut: sl.debut, fin: sl.fin, duree: slotDur(sl), match: !!sl.match, slot: si });
    }
  });
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.debut.localeCompare(b.debut)).slice(0, max);
}

/* Matériel demandé par un exercice, déduit du texte */
const NEEDS = [['Petits buts', /but/i], ['Piquets', /piquet/i], ['Chasubles', /chasuble/i], ['Cerceaux', /cerceau/i]];
export const needs = ex => NEEDS.filter(([, re]) => re.test(ex.mat || '')).map(([n]) => n);

/* Proposition sans IA : thèmes demandés, matériel disponible, on évite les exercices récents */
export function rulePlan(req, library, recentIds = []) {
  const recent = new Set(recentIds), ok = library.filter(e => !e.deleted && e.statut !== 'a_valider');
  const score = e => (req.themes.includes(e.theme) ? 4 : 0) - (recent.has(e.id) ? 3 : 0)
    - needs(e).filter(n => !req.mat.includes(n)).length * 5 + Math.random() * 0.9;
  const echs = ok.filter(e => e.cat === 'Échauffement')
    .map(e => [e, score(e) + (e.type === req.ech ? 6 : 0)]).sort((a, b) => b[1] - a[1]);
  const ats = ok.filter(e => e.cat === 'Atelier').map(e => [e, score(e)]).sort((a, b) => b[1] - a[1]);
  return {
    echId: req.echId || (echs[0] && echs[0][0].id) || null,
    ats: ats.slice(0, req.at).map(([e]) => e.id),
    dup: !!req.dup
  };
}

/* Exercices utilisés lors des dernières séances */
export const recentIds = (sessions, count = 3) => sessions.filter(s => !s.deleted)
  .sort((a, b) => (b.date + b.debut).localeCompare(a.date + a.debut)).slice(0, count)
  .flatMap(s => [s.plan.echId, ...s.plan.ats]);

/* Import d'exercices (JSON collé depuis Claude ou autre) */
export function normalizeExercise(o, uid) {
  const cat = /chauff/i.test(o.cat || o.categorie || '') ? 'Échauffement' : 'Atelier';
  return {
    id: o.id && String(o.id).length > 6 ? String(o.id) : uid(),
    nom: String(o.nom || o.name || 'Exercice sans nom').slice(0, 120),
    cat, type: String(o.type || (cat === 'Échauffement' ? 'Activation' : 'Technique')),
    theme: String(o.theme || o.thème || 'Conduite'), duree: Number(o.duree || o.durée) || 10,
    joueurs: String(o.joueurs || ''), mat: String(o.mat || o.materiel || o.matériel || ''),
    cons: String(o.cons || o.consignes || ''), var: String(o.var || o.variante || o.variantes || ''),
    sch: Array.isArray(o.sch || o.schema) ? (o.sch || o.schema).filter(validItem) : [],
    terrain: o.terrain === 'entier' ? 'entier' : 'demi',
    statut: o.statut === 'valide' ? 'valide' : 'a_valider', source: String(o.source || '')
  };
}
const num = v => typeof v === 'number' && isFinite(v);
export const validItem = i => i && (['j', 'p', 'b', 'g'].includes(i.t) && num(i.x) && num(i.y) || i.t === 'f' && num(i.x1) && num(i.y1) && num(i.x2) && num(i.y2));
