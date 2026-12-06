// Assistant IA facultatif : OpenAI ou Gemini, avec la clé saisie dans les réglages
import { db, keys, setSettings } from './store.js';

const OPENAI_FALLBACK = ['gpt-6-luna', 'gpt-5-nano', 'gpt-5.4-nano', 'gpt-5-mini', 'gpt-4.1-mini', 'gpt-4o-mini'];
const isModelError = (status, j) => status === 404 || /model/i.test((j && j.error && (j.error.message + ' ' + (j.error.code || ''))) || '');

const FORMAT_EX = `{"nom":"","cat":"Échauffement|Atelier","type":"Activation|Relais sans ballon|Relais avec ballon|Ludique|Technique","theme":"","duree":10,"joueurs":"","mat":"","cons":"","var":"","terrain":"demi|entier","sch":[{"t":"j","x":0,"y":0,"c":"a|b"},{"t":"p","x":0,"y":0},{"t":"b","x":0,"y":0},{"t":"g","x":0,"y":0},{"t":"f","x1":0,"y1":0,"x2":0,"y2":0,"k":"course|passe|conduite"}]}`;

const CONTEXT = `Tu aides un éducateur de foot jeunes U8/U9 (France, foot éducatif FFF). Réponds uniquement en JSON valide, en français.
Contexte : échauffement collectif avec tout le groupe (souvent ~40 enfants) : activation/motricité (course faible intensité, pas chassés, montées de genoux, talons-fesses, flexions, accélérations) ou relais par groupes de 4 avec ou sans ballon. Puis ateliers en rotation, un groupe par atelier (jusqu'à 10 enfants), toujours un éducateur par atelier, environ 10 min. Exercices simples, ludiques, beaucoup de ballon.
Schéma : repère de 100 (largeur) sur 64 (hauteur), y=0 en haut. j = joueur (c: "a" ou "b"), p = plot, b = ballon, g = petit but, f = flèche (k: course, passe ou conduite).`;

export const hasAI = () => !!keys[db.settings.ai.provider];
export const DEFAULT_MODELS = { openai: 'gpt-6-luna', gemini: 'gemini-3.8-flash' };

/* Messages d'erreur compréhensibles */
function explain(status, msg = '', who) {
  if (status === 401 || /api key|apikey|invalid.*key|incorrect.*key/i.test(msg)) return `Clé ${who} refusée : vérifie qu'elle est complète, sans espace.`;
  if (status === 429 || /quota|billing|insufficient/i.test(msg)) return who === 'OpenAI' ? 'Pas de crédit sur ton compte OpenAI : ajoute du crédit dans Billing sur platform.openai.com.' : 'Limite gratuite Gemini atteinte pour aujourd\'hui.';
  if (status === 404 || /model/i.test(msg)) return `Modèle inconnu chez ${who}. Appuie sur « Remettre le modèle par défaut ».`;
  return `${who} : ${msg || 'erreur ' + status}`;
}

/* Petit test de la clé */
export async function testAI() { const o = await ask('Réponds {"ok":true}'); return !!o; }

async function ask(prompt, image) {
  const p = db.settings.ai.provider, key = keys[p], model = db.settings.ai.models[p];
  if (!key) throw new Error('Aucune clé API renseignée');
  let text;
  if (p === 'openai') {
    const call = (jsonMode, model) => fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({ model, ...(jsonMode ? { response_format: { type: 'json_object' } } : {}), messages: [{ role: 'system', content: CONTEXT }, { role: 'user', content: image ? [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: image } }] : prompt }] })
    }).then(async r => ({ r, j: await r.json().catch(() => ({})) }));
    // Si le projet OpenAI n'a pas accès au modèle, on essaie les suivants et on garde celui qui marche
    const tried = [...new Set([model, ...OPENAI_FALLBACK])];
    let r, j;
    for (const m of tried) {
      ({ r, j } = await call(true, m));
      if (!r.ok && r.status === 400 && /response_format|json/i.test(JSON.stringify(j))) ({ r, j } = await call(false, m));
      if (r.ok) { if (m !== model) { db.settings.ai.models.openai = m; setSettings({}); } break; }
      if (!isModelError(r.status, j)) break;
    }
    if (!r.ok) throw new Error(isModelError(r.status, j) ? "Ta clé OpenAI n'a accès à aucun modèle. Sur platform.openai.com, ouvre les réglages du projet, partie Limits, et autorise les modèles." : explain(r.status, j.error && j.error.message, 'OpenAI'));
    text = j.choices[0].message.content;
  } else {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: CONTEXT }] }, contents: [{ role: 'user', parts: image ? [{ text: prompt }, { inline_data: { mime_type: image.slice(5, image.indexOf(';')), data: image.split(',')[1] } }] : [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json' } })
    });
    const j = await r.json();
    if (!r.ok) throw new Error(explain(r.status, j.error && j.error.message, 'Gemini'));
    text = j.candidates[0].content.parts.map(x => x.text).join('');
  }
  return JSON.parse(text.replace(/^```json|```$/g, '').trim());
}

/* Séance complète à partir de la demande et de la bibliothèque */
export async function aiSession(req, library, recent) {
  const lib = library.filter(e => e.statut !== 'a_valider').map(e => ({ id: e.id, nom: e.nom, cat: e.cat, type: e.type, theme: e.theme, joueurs: e.joueurs, mat: e.mat }));
  const prompt = `Demande de l'éducateur : "${req.texte || '(aucune précision)'}"
Réglages : ${req.eff} enfants, ${req.educ} éducateurs, ${req.at} ateliers, thèmes : ${req.themes.join(', ') || 'au choix'}, type d'échauffement souhaité : ${req.ech}${req.echId ? ' (échauffement déjà choisi : ' + req.echId + ')' : ''}, matériel disponible : ${req.mat.join(', ')}.
Exercices utilisés récemment (à éviter si possible) : ${recent.join(', ') || 'aucun'}.
Bibliothèque : ${JSON.stringify(lib)}
Choisis 1 échauffement et exactement ${req.at} ateliers dans la bibliothèque (par leur id). Si un atelier pertinent manque vraiment, tu peux en inventer au plus un, au format ${FORMAT_EX}, placé dans "nouveaux" et référencé dans "ats" par "new-0".
Réponds : {"echId":"","ats":["",...],"nouveaux":[],"explication":"une phrase"}`;
  return ask(prompt);
}

/* Atelier de création : créer, convertir, puis affiner en discutant.
   Réponse attendue : {"exercice": {...}, "message": "phrase courte pour l'éducateur"} */
const RULES = `Place les éléments du schéma de façon lisible, sans chevauchement, et cohérente avec les consignes. Reformule avec tes propres mots. Réponds : {"exercice": ${FORMAT_EX}, "message": "une ou deux phrases pour l'éducateur, en le tutoyant"}`;
const unwrap = o => ({ ex: o.exercice || o.exercise || o, message: o.message || '' });

export async function aiExercise(phrase, ctx = '') {
  return unwrap(await ask(`${ctx ? ctx + '\n' : ''}Crée un exercice à partir de cette demande : "${phrase}". ${RULES}`));
}
export async function aiConvert(text, image) {
  return unwrap(await ask(`Voici un exercice trouvé ailleurs (texte collé${image ? ' et/ou photo d\'une fiche' : ''}). Transforme-le en fiche au format de l'appli, en gardant l'idée et l'organisation, et en dessinant le schéma s'il n'y en a pas.
Texte : """${text || '(voir la photo)'}"""
${RULES}`, image));
}
export async function aiRefine(current, history, instruction, ctx = '') {
  const h = history.slice(-8).map(m => (m.who === 'me' ? 'Éducateur : ' : 'Assistant : ') + m.text).join('\n');
  return unwrap(await ask(`${ctx ? ctx + '\n' : ''}Exercice actuel : ${JSON.stringify(current)}
Échanges précédents :
${h || '(aucun)'}
Nouvelle demande de l'éducateur : "${instruction}"
Modifie l'exercice en conséquence (garde ce qui n'est pas concerné, mets à jour le schéma si besoin). ${RULES}`));
}
