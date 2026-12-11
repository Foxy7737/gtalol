/**
 * board.js — Tablero de investigación (estilo corcho con chinchetas e hilos).
 * Tarjetas arrastrables y conectables que se guardan en la partida activa.
 * Separa claramente tres tipos de tarjeta:
 *   · Documentado: datos con fuente OFICIAL o RESEÑAS.
 *   · Comunidad: teorías o hallazgos de la comunidad / SIN CONFIRMAR.
 *   · Personal: tus propias hipótesis (no son información verificada).
 * Accesible con teclado: cada tarjeta se puede mover con las flechas.
 */
import { DB } from './data.js';
import { P, commit } from './storage.js';
import { esc, toast, formDialog, confirmDialog, isHidden, downloadJSON, pickJSONFile } from './ui.js';

export const KINDS = {
  documentado: { name: 'Documentado', icon: '📄', help: 'Con fuente oficial o de reseñas' },
  comunidad: { name: 'Teoría de la comunidad', icon: '💬', help: 'Hallazgo o teoría sin confirmar' },
  personal: { name: 'Hipótesis personal', icon: '💭', help: 'Tu propia idea: no es un dato verificado' }
};
const W = 1800, H = 1100, NW = 210, NH = 120, MAX_NODES = 80, MAX_LINKS = 160;
const kindFromTags = t => (t || []).some(x => x === 'OFICIAL' || x === 'RESEÑAS') && !(t || []).includes('SIN CONFIRMAR') ? 'documentado' : 'comunidad';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const uid = () => 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

function board() { const d = P(); if (!d.board || !Array.isArray(d.board.nodes)) d.board = { nodes: [], links: [] }; if (!Array.isArray(d.board.links)) d.board.links = []; return d.board; }
/** Busca el registro de la base de datos al que apunta una tarjeta. */
function refItem(r) { if (!r) return null; const list = { secret: DB.secrets, char: DB.characters, place: DB.locations }[r.type]; return (list || []).find(x => x.id === r.id) || null; }
const refHref = r => r ? ({ secret: '#/secretos/', char: '#/personajes/', place: '#/mapa/' }[r.type] || '#/') + r.id : null;

const boardState = { connect: null, connecting: false };
let keyTimer = null;
export function renderBoard(view) {
  const b = board();
  const st = boardState;
  view.innerHTML = `
  <div class="page-head"><div><div class="eyebrow">Investigación · guardado en tu partida</div><h1>Tablero de investigación</h1>
  <p>Ordena expedientes, personajes y lugares, conéctalos con hilos y añade tus hipótesis. Los colores separan lo <strong>documentado</strong>, las <strong>teorías de la comunidad</strong> y tus <strong>hipótesis personales</strong>.</p></div>
  <div class="row"><button class="btn btn-primary" type="button" id="bAdd">+ Hipótesis</button><button class="btn" type="button" id="bRef">+ Desde la base de datos</button>
    <button class="btn" type="button" id="bLink" aria-pressed="${st.connecting}">${st.connecting ? '✕ Cancelar conexión' : '🧵 Conectar'}</button></div></div>
  <div class="row-between mb-1">
    <div class="board-legend">${Object.entries(KINDS).map(([k, v]) => `<span class="bl bl-${k}">${v.icon} ${v.name}</span>`).join('')}</div>
    <div class="row"><button class="btn btn-sm" type="button" id="bExport" ${b.nodes.length ? '' : 'disabled'}>Exportar</button><button class="btn btn-sm" type="button" id="bImport">Importar</button><button class="btn btn-sm" type="button" id="bClear" ${b.nodes.length ? '' : 'disabled'}>Vaciar</button></div>
  </div>
  <p class="tiny muted" id="bHint" role="status">${st.connecting ? (st.connect ? 'Ahora elige la segunda tarjeta.' : 'Elige la primera tarjeta que quieres conectar.') : 'Arrastra las tarjetas por su cabecera o selecciónalas y usa las flechas del teclado (Mayús = paso largo).'}</p>
  <div class="board-wrap" id="bWrap" tabindex="-1">
    <div class="board-area" id="bArea" style="width:${W}px;height:${H}px">
      <svg class="board-links" width="${W}" height="${H}" aria-hidden="true" id="bSvg"></svg>
      ${b.nodes.map(n => nodeHTML(n, st)).join('')}
      ${b.nodes.length ? '' : '<div class="board-empty">El tablero está vacío. Añade una hipótesis o un expediente para empezar.</div>'}
    </div>
  </div>
  <div class="card mt-2"><h2 class="h3">Conexiones (${b.links.length})</h2>
    <ul class="list-plain" id="bLinks">${b.links.map((l, i) => { const a = b.nodes.find(n => n.id === l.a), c = b.nodes.find(n => n.id === l.b); return a && c ? `<li class="row-between"><span class="small">${esc(nodeTitle(a))} ↔ ${esc(nodeTitle(c))}${l.label ? ` · <em>${esc(l.label)}</em>` : ''}</span><button class="icon-btn" type="button" data-unlink="${i}" aria-label="Quitar conexión">✕</button></li>` : ''; }).join('') || '<li class="muted small">Sin conexiones todavía.</li>'}</ul></div>`;
  drawLinks(view, b);
  wire(view, b, st);
}
function nodeTitle(n) { const it = refItem(n.ref); if (it && isHidden(it.spoiler || 0, it.chapter)) return 'Tarjeta con spoiler'; return n.title; }
function nodeHTML(n, st) {
  const it = refItem(n.ref); const hidden = it && isHidden(it.spoiler || 0, it.chapter);
  const sel = st.connect === n.id;
  return `<div class="bnode bk-${n.kind} ${sel ? 'sel' : ''}" data-id="${n.id}" style="left:${n.x}px;top:${n.y}px;width:${NW}px" tabindex="0" role="group" aria-label="${esc(KINDS[n.kind]?.name || '')}: ${esc(hidden ? 'tarjeta con spoiler' : n.title)}. Flechas para mover.">
    <div class="bnode-head" data-drag><span aria-hidden="true">📌 ${KINDS[n.kind]?.icon || ''}</span><span class="tiny">${esc(KINDS[n.kind]?.name || '')}</span></div>
    <strong class="small">${esc(hidden ? 'Tarjeta con spoiler' : n.title)}</strong>
    ${n.text && !hidden ? `<p class="tiny mb-0">${esc(n.text.slice(0, 160))}</p>` : ''}
    <div class="bnode-actions">${n.ref ? `<a class="tiny" href="${refHref(n.ref)}">Ficha</a>` : ''}${n.kind === 'personal' ? `<button class="tiny link-btn" type="button" data-edit="${n.id}">Editar</button>` : ''}<button class="tiny link-btn" type="button" data-del="${n.id}" aria-label="Quitar tarjeta">Quitar</button></div>
  </div>`;
}
function drawLinks(view, b) {
  const svg = view.querySelector('#bSvg'); if (!svg) return;
  svg.innerHTML = b.links.map(l => { const a = b.nodes.find(n => n.id === l.a), c = b.nodes.find(n => n.id === l.b); if (!a || !c) return ''; const x1 = a.x + NW / 2, y1 = a.y + 14, x2 = c.x + NW / 2, y2 = c.y + 14; const mx = (x1 + x2) / 2, my = Math.max(y1, y2) + 40; return `<path d="M${x1} ${y1} Q${mx} ${my} ${x2} ${y2}" class="bthread"/>${l.label ? `<text x="${mx}" y="${(y1 + y2) / 2 + 24}" class="blabel">${esc(l.label)}</text>` : ''}`; }).join('');
}
function addNode(b, n) {
  if (b.nodes.length >= MAX_NODES) { toast(`Máximo ${MAX_NODES} tarjetas por tablero.`, { type: 'warn' }); return false; }
  const i = b.nodes.length; n.x = n.x ?? clamp(40 + (i % 6) * 250, 0, W - NW); n.y = n.y ?? clamp(40 + Math.floor(i / 6) * 170, 0, H - NH);
  b.nodes.push(n); commit('board'); return true;
}
function wire(view, b, st) {
  const rerender = () => renderBoard(view);
  const area = view.querySelector('#bArea');
  view.querySelector('#bAdd').addEventListener('click', async () => {
    const v = await formDialog('Nueva hipótesis personal', [{ name: 'title', label: 'Título', required: true }, { name: 'text', label: 'Detalle (opcional)', type: 'textarea' }], { intro: 'Es una idea tuya: se mostrará marcada como «Hipótesis personal», nunca como dato verificado.' });
    if (v && v.title && addNode(b, { id: uid(), kind: 'personal', title: v.title.slice(0, 80), text: (v.text || '').slice(0, 500) })) rerender();
  });
  view.querySelector('#bRef').addEventListener('click', async () => {
    const opts = [
      ...DB.secrets.map(s => ({ value: 'secret:' + s.id, label: '🗂 ' + (isHidden(s.spoiler) ? 'Expediente con spoiler' : s.name) })),
      ...DB.characters.map(c => ({ value: 'char:' + c.id, label: '👤 ' + (isHidden(c.spoiler) ? 'Personaje con spoiler' : c.name) })),
      ...DB.locations.filter(p => p.kind !== 'region').map(p => ({ value: 'place:' + p.id, label: '📍 ' + (isHidden(p.spoiler || 0) ? 'Lugar con spoiler' : p.name) }))
    ];
    const v = await formDialog('Añadir desde la base de datos', [{ name: 'ref', label: 'Expediente, personaje o lugar', type: 'select', options: opts, value: opts[0]?.value }], { okText: 'Añadir', intro: 'El tipo (documentado o comunidad) se asigna según las etiquetas de sus fuentes.' });
    if (!v) return;
    const [type, id] = v.ref.split(':'); const it = refItem({ type, id }); if (!it) return;
    if (b.nodes.some(n => n.ref && n.ref.type === type && n.ref.id === id)) { toast('Esa ficha ya está en el tablero.', { type: 'warn' }); return; }
    if (addNode(b, { id: uid(), kind: kindFromTags(it.tags), title: it.name, text: it.description || it.role || it.bio || '', ref: { type, id } })) rerender();
  });
  view.querySelector('#bLink').addEventListener('click', () => { st.connecting = !st.connecting; st.connect = null; rerender(); });
  view.querySelector('#bClear').addEventListener('click', async () => { if (await confirmDialog('Se quitarán todas las tarjetas y conexiones de este tablero.', { title: 'Vaciar tablero', okText: 'Vaciar', danger: true })) { b.nodes = []; b.links = []; commit('board'); rerender(); } });
  view.querySelector('#bExport').addEventListener('click', () => downloadJSON({ kind: 'leonida-board', version: 1, board: b }, 'leonida-tablero.json'));
  view.querySelector('#bImport').addEventListener('click', async () => {
    let obj; try { obj = await pickJSONFile(); } catch (err) { toast(err.message, { type: 'error' }); return; } if (!obj) return;
    if (obj.kind !== 'leonida-board' || !obj.board || !Array.isArray(obj.board.nodes)) { toast('El archivo no es un tablero de Leonida Hub.', { type: 'error' }); return; }
    const nodes = obj.board.nodes.slice(0, MAX_NODES).filter(n => n && typeof n.id === 'string' && KINDS[n.kind]).map(n => ({ id: String(n.id).slice(0, 30), kind: n.kind, title: String(n.title || '').slice(0, 80), text: String(n.text || '').slice(0, 500), x: clamp(Number(n.x) || 0, 0, W - NW), y: clamp(Number(n.y) || 0, 0, H - NH), ref: n.ref && ['secret', 'char', 'place'].includes(n.ref.type) ? { type: n.ref.type, id: String(n.ref.id).slice(0, 60) } : undefined }));
    const ids = new Set(nodes.map(n => n.id));
    const links = (obj.board.links || []).filter(l => l && ids.has(l.a) && ids.has(l.b)).slice(0, MAX_LINKS).map(l => ({ a: l.a, b: l.b, label: String(l.label || '').slice(0, 40) }));
    if (!await confirmDialog(`Se reemplazará el tablero actual por uno con ${nodes.length} tarjetas.`, { okText: 'Importar' })) return;
    b.nodes = nodes; b.links = links; commit('board'); rerender();
  });
  view.querySelector('#bLinks').addEventListener('click', e => { const x = e.target.closest('[data-unlink]'); if (!x) return; b.links.splice(Number(x.dataset.unlink), 1); commit('board'); rerender(); });

  area.addEventListener('click', async e => {
    const del = e.target.closest('[data-del]');
    if (del) { const id = del.dataset.del; b.nodes = b.nodes.filter(n => n.id !== id); b.links = b.links.filter(l => l.a !== id && l.b !== id); commit('board'); rerender(); return; }
    const ed = e.target.closest('[data-edit]');
    if (ed) { const n = b.nodes.find(x => x.id === ed.dataset.edit); const v = await formDialog('Editar hipótesis', [{ name: 'title', label: 'Título', required: true, value: n.title }, { name: 'text', label: 'Detalle', type: 'textarea', value: n.text }]); if (v) { n.title = v.title.slice(0, 80); n.text = (v.text || '').slice(0, 500); commit('board'); rerender(); } return; }
    if (!st.connecting) return;
    const node = e.target.closest('.bnode'); if (!node) return;
    const id = node.dataset.id;
    if (!st.connect) { st.connect = id; rerender(); return; }
    if (st.connect === id) { st.connect = null; rerender(); return; }
    const a = st.connect;
    if (b.links.some(l => (l.a === a && l.b === id) || (l.a === id && l.b === a))) toast('Ya están conectadas.', { type: 'warn' });
    else if (b.links.length >= MAX_LINKS) toast('Demasiadas conexiones.', { type: 'warn' });
    else { const v = await formDialog('Etiqueta del hilo (opcional)', [{ name: 'label', label: 'Ej.: «trabajan juntos», «mismo lugar»' }], { okText: 'Conectar' }); if (v) { b.links.push({ a, b: id, label: (v.label || '').slice(0, 40) }); commit('board'); } }
    st.connect = null; st.connecting = false; rerender();
  });

  // Arrastrar con el puntero (ratón, táctil o lápiz)
  let drag = null;
  area.addEventListener('pointerdown', e => {
    const h = e.target.closest('[data-drag]'); if (!h || st.connecting) return;
    const el = h.closest('.bnode'); const n = b.nodes.find(x => x.id === el.dataset.id); if (!n) return;
    drag = { el, n, sx: e.clientX, sy: e.clientY, ox: n.x, oy: n.y }; h.setPointerCapture(e.pointerId); el.classList.add('dragging'); e.preventDefault();
  });
  area.addEventListener('pointermove', e => {
    if (!drag) return;
    drag.n.x = clamp(drag.ox + e.clientX - drag.sx, 0, W - NW); drag.n.y = clamp(drag.oy + e.clientY - drag.sy, 0, H - NH);
    drag.el.style.left = drag.n.x + 'px'; drag.el.style.top = drag.n.y + 'px'; drawLinks(view, b);
  });
  const end = () => { if (!drag) return; drag.el.classList.remove('dragging'); drag = null; commit('board'); };
  area.addEventListener('pointerup', end); area.addEventListener('pointercancel', end);
  // Mover con el teclado
  area.addEventListener('keydown', e => {
    const el = e.target.closest?.('.bnode'); if (!el || e.target !== el) return;
    const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!k) return;
    e.preventDefault(); const n = b.nodes.find(x => x.id === el.dataset.id); const step = e.shiftKey ? 50 : 10;
    n.x = clamp(n.x + k[0] * step, 0, W - NW); n.y = clamp(n.y + k[1] * step, 0, H - NH);
    el.style.left = n.x + 'px'; el.style.top = n.y + 'px'; drawLinks(view, b);
    clearTimeout(keyTimer); keyTimer = setTimeout(() => commit('board'), 400);
  });
}
