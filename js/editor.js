// Schéma de terrain : affichage et éditeur au doigt ou à la souris (repère 100 x 64)
let mk = 0;
const DASH = { course: '3 2.4', passe: '', conduite: '1 1.6' };

function field(terrain) {
  const stripes = [0, 1, 2, 3, 4].map(i => `<rect x="${i * 20}" width="10" height="64" fill="#247540"/>`).join('');
  const L = 'fill="none" stroke="rgba(255,255,255,.6)" stroke-width=".5"';
  const base = `<rect width="100" height="64" fill="#1f6b3a"/>${stripes}<rect x="2" y="2" width="96" height="60" ${L}/>`;
  if (terrain === 'entier') return base + `<line x1="50" y1="2" x2="50" y2="62" stroke="rgba(255,255,255,.6)" stroke-width=".5"/><circle cx="50" cy="32" r="7" ${L}/><rect x="2" y="20" width="9" height="24" ${L}/><rect x="89" y="20" width="9" height="24" ${L}/>`;
  return base + `<rect x="33" y="2" width="34" height="11" ${L}/><path d="M2 62h96" stroke="rgba(255,255,255,.6)" stroke-width=".9"/>`;
}

function item(o, i, id) {
  const a = `data-i="${i}"`;
  if (o.t === 'j') return `<circle ${a} cx="${o.x}" cy="${o.y}" r="3.4" fill="${o.c === 'b' ? '#ff6a3d' : '#e6f53d'}" stroke="#0b2a16" stroke-width=".8"/>`;
  if (o.t === 'p') return `<path ${a} d="M${o.x} ${o.y - 2.8}L${o.x + 2.5} ${o.y + 1.9}H${o.x - 2.5}Z" fill="#ff9a1f" stroke="#7a3f00" stroke-width=".3"/>`;
  if (o.t === 'b') return `<circle ${a} cx="${o.x}" cy="${o.y}" r="1.9" fill="#fff" stroke="#0b2a16" stroke-width=".5"/>`;
  if (o.t === 'g') return `<rect ${a} x="${o.x - 7}" y="${o.y - 2}" width="14" height="4" fill="rgba(255,255,255,.15)" stroke="#fff" stroke-width="1.1"/>`;
  if (o.t === 'f') return `<line ${a} x1="${o.x1}" y1="${o.y1}" x2="${o.x2}" y2="${o.y2}" stroke="#fff" stroke-width="1" stroke-dasharray="${DASH[o.k] || ''}" marker-end="url(#ah${id})"/><line ${a} x1="${o.x1}" y1="${o.y1}" x2="${o.x2}" y2="${o.y2}" stroke="transparent" stroke-width="5"/>`;
  return '';
}

export function schemaSVG(sch = [], terrain = 'demi', cls = '', label = 'Schéma de l\'exercice') {
  const id = ++mk;
  return `<svg viewBox="0 0 100 64" class="${cls}" role="img" aria-label="${label}" xmlns="http://www.w3.org/2000/svg"><defs><marker id="ah${id}" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="4" markerHeight="4" orient="auto"><path d="M0 0L6 3L0 6Z" fill="#fff"/></marker></defs>${field(terrain)}<g>${sch.map((o, i) => item(o, i, id)).join('')}</g></svg>`;
}

const SW = (body) => `<svg viewBox="0 0 28 16" width="28" height="16" aria-hidden="true">${body}</svg>`;
const TOOLS = [
  ['j-a', 'Joueur', SW('<circle cx="14" cy="8" r="6" fill="#e6f53d" stroke="#0b2a16" stroke-width="1.5"/>')],
  ['j-b', 'Adversaire', SW('<circle cx="14" cy="8" r="6" fill="#ff6a3d" stroke="#0b2a16" stroke-width="1.5"/>')],
  ['p', 'Plot', SW('<path d="M14 2l6 11H8z" fill="#ff9a1f" stroke="#7a3f00" stroke-width="1"/>')],
  ['b', 'Ballon', SW('<circle cx="14" cy="8" r="5" fill="#fff" stroke="#0b2a16" stroke-width="1.5"/>')],
  ['g', 'But', SW('<rect x="5" y="4" width="18" height="8" fill="none" stroke="currentColor" stroke-width="2"/>')]
];
const ARROWS = [
  ['f-course', 'Course', '4 3'], ['f-passe', 'Passe', ''], ['f-conduite', 'Conduite', '1.5 2.5']
].map(([k, n, d]) => [k, n, SW(`<path d="M2 8h20" stroke="currentColor" stroke-width="2.2" ${d ? `stroke-dasharray="${d}"` : ''}/><path d="M20 3l6 5-6 5z" fill="currentColor"/>`)]);
const ACTS = [['move', 'Déplacer'], ['erase', 'Gomme']];

/* Éditeur : ex.sch et ex.terrain sont modifiés en place */
export function mountEditor(root, ex, onChange = () => {}) {
  let tool = 'j-a', hist = [], drag = null;
  const snap = () => { hist.push(JSON.stringify(ex.sch)); if (hist.length > 50) hist.shift(); };
  const btn = ([k, n, icon]) => `<button type="button" data-tool="${k}" aria-pressed="${k === tool}">${icon || ''}${n}</button>`;
  root.innerHTML = `<p class="ed-hint">Choisis un élément puis touche le terrain pour le placer. Pour une flèche, glisse du départ à l'arrivée.</p><div class="ed-field"></div>
    <div class="ed-tools" role="toolbar" aria-label="Éléments"><span class="ed-lab">Placer</span>${TOOLS.map(btn).join('')}</div>
    <div class="ed-tools" role="toolbar" aria-label="Flèches"><span class="ed-lab">Tracer</span>${ARROWS.map(btn).join('')}</div>
    <div class="ed-tools" role="toolbar" aria-label="Actions">${ACTS.map(btn).join('')}<button type="button" data-act="undo">Annuler</button><button type="button" data-act="clear">Tout effacer</button><button type="button" data-act="terrain">${ex.terrain === 'entier' ? 'Demi-terrain' : 'Terrain entier'}</button></div>`;
  const box = root.querySelector('.ed-field');
  const draw = () => { box.innerHTML = schemaSVG(ex.sch, ex.terrain, 'ed-svg', 'Schéma en cours de modification'); };
  draw();
  const pt = e => {
    const svg = box.querySelector('svg'), r = svg.getBoundingClientRect();
    return { x: Math.round(Math.min(98, Math.max(2, (e.clientX - r.left) / r.width * 100)) * 2) / 2, y: Math.round(Math.min(62, Math.max(2, (e.clientY - r.top) / r.height * 64)) * 2) / 2 };
  };
  const nearest = p => {
    let best = -1, bd = 5;
    ex.sch.forEach((o, i) => {
      let d;
      if (o.t === 'f') { const dx = o.x2 - o.x1, dy = o.y2 - o.y1, l = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p.x - o.x1) * dx + (p.y - o.y1) * dy) / l)); d = Math.hypot(p.x - (o.x1 + t * dx), p.y - (o.y1 + t * dy)); }
      else d = Math.hypot(p.x - o.x, p.y - o.y);
      if (d < bd) { bd = d; best = i; }
    });
    return best;
  };
  box.addEventListener('pointerdown', e => {
    e.preventDefault(); const p = pt(e);
    if (tool === 'move') { const i = nearest(p); if (i >= 0) { snap(); drag = { i, p, o: { ...ex.sch[i] } }; box.setPointerCapture(e.pointerId); } return; }
    if (tool === 'erase') { const i = nearest(p); if (i >= 0) { snap(); ex.sch.splice(i, 1); draw(); onChange(); } return; }
    snap();
    if (tool.startsWith('f-')) { ex.sch.push({ t: 'f', x1: p.x, y1: p.y, x2: p.x, y2: p.y, k: tool.slice(2) }); drag = { arrow: ex.sch.length - 1 }; box.setPointerCapture(e.pointerId); draw(); return; }
    const t = tool.startsWith('j') ? 'j' : tool;
    ex.sch.push(t === 'j' ? { t, x: p.x, y: p.y, c: tool.slice(2) } : { t, x: p.x, y: p.y }); draw(); onChange();
  });
  box.addEventListener('pointermove', e => {
    if (!drag) return; const p = pt(e);
    if (drag.arrow !== undefined) { const o = ex.sch[drag.arrow]; o.x2 = p.x; o.y2 = p.y; }
    else { const o = ex.sch[drag.i], dx = p.x - drag.p.x, dy = p.y - drag.p.y;
      if (o.t === 'f') Object.assign(o, { x1: drag.o.x1 + dx, y1: drag.o.y1 + dy, x2: drag.o.x2 + dx, y2: drag.o.y2 + dy });
      else Object.assign(o, { x: drag.o.x + dx, y: drag.o.y + dy }); }
    draw();
  });
  const end = () => {
    if (!drag) return;
    if (drag.arrow !== undefined) { const o = ex.sch[drag.arrow]; if (Math.hypot(o.x2 - o.x1, o.y2 - o.y1) < 3) { ex.sch.splice(drag.arrow, 1); hist.pop(); } }
    drag = null; draw(); onChange();
  };
  box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
  root.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.tool) { tool = b.dataset.tool; root.querySelectorAll('[data-tool]').forEach(x => x.setAttribute('aria-pressed', x.dataset.tool === tool)); }
    if (b.dataset.act === 'undo' && hist.length) { ex.sch.splice(0, ex.sch.length, ...JSON.parse(hist.pop())); draw(); onChange(); }
    if (b.dataset.act === 'clear' && ex.sch.length) { snap(); ex.sch.splice(0); draw(); onChange(); }
    if (b.dataset.act === 'terrain') { ex.terrain = ex.terrain === 'entier' ? 'demi' : 'entier'; b.textContent = ex.terrain === 'entier' ? 'Demi-terrain' : 'Terrain entier'; draw(); onChange(); }
  });
}

/* Image PNG d'un schéma */
export function schemaPNG(sch, terrain, name) {
  return new Promise((res, rej) => {
    const svg = schemaSVG(sch, terrain).replace('<svg ', '<svg width="1200" height="768" ');
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = 1200; c.height = 768;
      c.getContext('2d').drawImage(img, 0, 0, 1200, 768);
      c.toBlob(b => b ? res(new File([b], name + '.png', { type: 'image/png' })) : rej(new Error('Image impossible')), 'image/png');
    };
    img.onerror = rej;
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
}
