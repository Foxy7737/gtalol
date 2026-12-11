/**
 * characters.js — Personajes, bandas y organizaciones documentados, con
 * diagrama de relaciones interactivo en SVG. No usamos imágenes oficiales:
 * los avatares son iniciales sobre degradados originales.
 */
import { DB, byId } from './data.js';
import { esc, val, tags, richText, sourceLinks, spoiler, isHidden, avatar, openModal, toast, normalize, tabBar, wireTabs } from './ui.js';
import { copyLink } from './vehicles.js';

const TYPE_NAMES = { protagonista: 'Protagonistas', secundario: 'Secundarios', desconocido: 'Desconocidos y encargos', banda: 'Bandas', organizacion: 'Organizaciones' };

export function renderCharacters(view, param) {
  const list = DB.characters;
  view.innerHTML = `
  <div class="page-head"><div><div class="eyebrow">Enciclopedia</div><h1>Personajes</h1>
  <p>${list.length} personajes, bandas y organizaciones documentados. Las imágenes son avatares con iniciales: no usamos material oficial. Rockstar no ha revelado antagonistas concretos; no los inventamos ${tags(['SIN CONFIRMAR'])}.</p></div></div>
  ${tabBar(['Fichas', 'Diagrama de relaciones'], 'Vista de personajes')}
  <div data-panel="0">
    <div class="toolbar"><label class="sr-only" for="cq">Buscar</label><input id="cq" type="search" placeholder="Buscar personaje, banda o actor…">
      <div class="chips" role="group" aria-label="Tipo">${['', ...Object.keys(TYPE_NAMES)].map(t => `<button class="chip" data-ct="${t}" aria-pressed="${t === ''}">${t ? TYPE_NAMES[t] : 'Todos'}</button>`).join('')}</div></div>
    <div id="clist"></div>
  </div>
  <div data-panel="1" hidden>
    <div class="grid" style="grid-template-columns:minmax(0,1fr) 300px" id="relLayout">
      <div class="card card-tight">
        <div class="graph-tools" id="graphTools">
          <button class="btn btn-xs" type="button" data-gz="in" aria-label="Acercar">＋</button><button class="btn btn-xs" type="button" data-gz="out" aria-label="Alejar">－</button><button class="btn btn-xs" type="button" data-gz="reset">Centrar</button>
          <span class="chips" role="group" aria-label="Filtrar por tipo">${Object.keys(TYPE_NAMES).map(t => `<button class="chip" type="button" data-gt="${t}" aria-pressed="true">${TYPE_NAMES[t]}</button>`).join('')}</span>
          <label class="row tiny" style="gap:4px"><input type="checkbox" id="gHideSp"> Ocultar nodos con spoiler</label>
        </div>
        <svg class="rel-svg" id="relSvg" viewBox="0 0 900 620" role="img" aria-label="Diagrama de relaciones entre personajes" style="touch-action:none;cursor:grab"></svg>
      <p class="tiny muted mb-0">Pulsa un personaje para resaltar sus relaciones. Arrastra para moverte y usa la rueda o los botones para hacer zoom. Solo aparecen relaciones documentadas por las fuentes.</p></div>
      <aside class="card card-tight" id="relInfo"><p class="muted">Selecciona un personaje del diagrama.</p></aside>
    </div>
  </div>`;
  wireTabs(view);

  const state = { q: '', type: '' };
  function draw() {
    const q = normalize(state.q);
    const items = list.filter(c => (!state.type || c.type === state.type) && (!q || (!isHidden(c.spoiler) && normalize(`${c.name} ${c.role} ${c.voice || ''} ${c.bio || ''}`).includes(q))));
    const groups = Object.keys(TYPE_NAMES).map(t => [t, items.filter(c => c.type === t)]).filter(([, a]) => a.length);
    view.querySelector('#clist').innerHTML = groups.length ? groups.map(([t, a]) => `<h2 class="section-title mt-2">${TYPE_NAMES[t]} <span class="badge">${a.length}</span></h2>
      <div class="grid grid-auto">${a.map((c, i) => `<article class="card card-hover char-card">${avatar(c.name, i + t.length)}
        <div style="min-width:0">${spoiler(c.spoiler, `<h3 class="mb-0">${esc(c.name)}</h3><p class="small muted mb-1">${esc(c.role || '')}${c.voice ? ' · voz: ' + esc(c.voice) : ''}</p><p class="small">${esc(c.bio || '')}</p>`, 'Personaje con spoiler')}
        <div class="row">${tags(c.tags)}<a class="btn btn-xs" href="#/personajes/${c.id}">Ficha</a></div></div></article>`).join('')}</div>`).join('') : '<div class="empty">No hay resultados.</div>';
  }
  draw();
  view.querySelector('#cq').addEventListener('input', e => { state.q = e.target.value; draw(); });
  view.querySelectorAll('[data-ct]').forEach(b => b.addEventListener('click', () => { state.type = b.dataset.ct; view.querySelectorAll('[data-ct]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); draw(); }));

  drawGraph(view);
  const mq = matchMedia('(max-width: 1000px)');
  const fit = () => { view.querySelector('#relLayout').style.gridTemplateColumns = mq.matches ? '1fr' : 'minmax(0,1fr) 300px'; };
  fit(); mq.addEventListener('change', fit);

  if (param) { const c = byId('characters', param); if (c) openCharacter(c); else toast('No existe ese personaje.', { type: 'error' }); }
  return () => mq.removeEventListener('change', fit);
}

/** Diagrama de relaciones: protagonistas en el centro, el resto en elipse. */
function drawGraph(view) {
  const list = DB.characters;
  const linked = new Set();
  list.forEach(c => c.relations.forEach(r => { if (byId('characters', r.to)) { linked.add(c.id); linked.add(r.to); } }));
  const nodes = list.filter(c => linked.has(c.id));
  const W = 900, H = 620, cx = W / 2, cy = H / 2;
  const pos = {};
  const prot = nodes.filter(c => c.type === 'protagonista');
  prot.forEach((c, i) => { pos[c.id] = [cx + (i === 0 ? 70 : -70), cy]; });
  const others = nodes.filter(c => c.type !== 'protagonista');
  // Ordena para que los conectados entre sí queden cerca
  others.sort((a, b) => (a.relations[0]?.to || '').localeCompare(b.relations[0]?.to || ''));
  others.forEach((c, i) => { const a = (i / others.length) * Math.PI * 2 - Math.PI / 2; pos[c.id] = [cx + Math.cos(a) * 360, cy + Math.sin(a) * 240]; });

  const edges = [];
  const seen = new Set();
  nodes.forEach(c => c.relations.forEach(r => {
    if (!pos[r.to]) return;
    const key = [c.id, r.to].sort().join('|');
    if (seen.has(key)) return; seen.add(key);
    edges.push({ a: c.id, b: r.to, label: r.label, spoiler: Math.max(c.spoiler, byId('characters', r.to).spoiler) });
  }));
  const colors = { protagonista: '#ff2e88', secundario: '#19e6d4', desconocido: '#ff8a3d', banda: '#ff4d5e', organizacion: '#8b3dff' };
  const svg = view.querySelector('#relSvg');
  svg.innerHTML = `<g>${edges.map((e, i) => { const [x1, y1] = pos[e.a], [x2, y2] = pos[e.b]; return `<line class="rel-edge" data-e="${i}" data-a="${e.a}" data-b="${e.b}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`; }).join('')}</g>
    <g>${edges.map((e, i) => { const [x1, y1] = pos[e.a], [x2, y2] = pos[e.b]; return isHidden(e.spoiler) ? '' : `<text class="rel-edge-label" data-el="${i}" x="${(x1 + x2) / 2}" y="${(y1 + y2) / 2 - 4}" text-anchor="middle" opacity="0">${esc(e.label)}</text>`; }).join('')}</g>
    <g>${nodes.map(c => { const [x, y] = pos[c.id]; const r = c.type === 'protagonista' ? 34 : 24; const name = isHidden(c.spoiler) ? '???' : c.name;
      return `<g class="rel-node" data-n="${c.id}" tabindex="0" role="button" aria-label="${esc(name)}" transform="translate(${x},${y})"><circle r="${r}" fill="${colors[c.type]}" fill-opacity=".85" stroke="#fff" stroke-width="2"/>
        <text text-anchor="middle" dy="5" style="font-size:${r > 30 ? 15 : 12}px;fill:#fff;stroke:none">${esc(name.split(/\s+/).map(w => w[0]).join('').slice(0, 3))}</text>
        <text text-anchor="middle" y="${r + 16}">${esc(name)}</text></g>`; }).join('')}</g>`;

  const info = view.querySelector('#relInfo');
  const select = id => {
    const c = byId('characters', id);
    svg.querySelectorAll('.rel-node').forEach(n => { const on = n.dataset.n === id || edges.some(e => (e.a === id && e.b === n.dataset.n) || (e.b === id && e.a === n.dataset.n)); n.classList.toggle('sel', n.dataset.n === id); n.classList.toggle('rel-dim', !on); });
    svg.querySelectorAll('.rel-edge').forEach(l => { const on = l.dataset.a === id || l.dataset.b === id; l.classList.toggle('hl', on); l.classList.toggle('rel-dim', !on); });
    svg.querySelectorAll('.rel-edge-label').forEach(t => { const e = edges[t.dataset.el]; t.setAttribute('opacity', e.a === id || e.b === id ? '1' : '0'); });
    const rels = edges.filter(e => e.a === id || e.b === id);
    info.innerHTML = spoiler(c.spoiler, `<div class="row">${avatar(c.name)}<div><h3 class="mb-0">${esc(c.name)}</h3><p class="small muted mb-0">${esc(c.role || '')}</p></div></div>
      <p class="small mt-1">${esc(c.bio || '')}</p><h4>Relaciones</h4><ul class="small">${rels.map(e => { const o = byId('characters', e.a === id ? e.b : e.a); return `<li><button class="btn btn-xs" data-goto="${o.id}">${esc(isHidden(o.spoiler) ? '???' : o.name)}</button> ${isHidden(e.spoiler) ? '' : esc(e.label)}</li>`; }).join('')}</ul>
      <a class="btn btn-sm" href="#/personajes/${c.id}">Ver ficha completa</a>`);
    info.querySelectorAll('[data-goto]').forEach(b => b.addEventListener('click', () => select(b.dataset.goto)));
  };
  let dragged = false;
  svg.addEventListener('click', e => { if (dragged) return; const n = e.target.closest('[data-n]'); if (n) select(n.dataset.n); });
  svg.addEventListener('keydown', e => { if (e.key !== 'Enter' && e.key !== ' ') return; const n = e.target.closest('[data-n]'); if (n) { e.preventDefault(); select(n.dataset.n); } });

  // ---- Zoom y desplazamiento (modificando el viewBox) ----
  const vb = { x: 0, y: 0, w: W, h: H };
  const apply = () => svg.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
  const zoom = (f, px = vb.x + vb.w / 2, py = vb.y + vb.h / 2) => {
    const nw = Math.min(W * 1.5, Math.max(W / 5, vb.w * f)); const k = nw / vb.w;
    vb.x = px - (px - vb.x) * k; vb.y = py - (py - vb.y) * k; vb.w = nw; vb.h = nw * H / W; apply();
  };
  const toSvg = (cx, cy) => { const r = svg.getBoundingClientRect(); return [vb.x + (cx - r.left) / r.width * vb.w, vb.y + (cy - r.top) / r.height * vb.h]; };
  svg.addEventListener('wheel', e => { e.preventDefault(); const [px, py] = toSvg(e.clientX, e.clientY); zoom(e.deltaY > 0 ? 1.15 : 1 / 1.15, px, py); }, { passive: false });
  let start = null;
  svg.addEventListener('pointerdown', e => { start = { x: e.clientX, y: e.clientY, vx: vb.x, vy: vb.y }; dragged = false; });
  svg.addEventListener('pointermove', e => {
    if (!start) return;
    const r = svg.getBoundingClientRect(); const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (!dragged && Math.hypot(dx, dy) < 5) return;
    if (!dragged) { dragged = true; svg.setPointerCapture(e.pointerId); svg.style.cursor = 'grabbing'; }
    vb.x = start.vx - dx / r.width * vb.w; vb.y = start.vy - dy / r.height * vb.h; apply();
  });
  const end = () => { start = null; svg.style.cursor = 'grab'; setTimeout(() => { dragged = false; }, 0); };
  svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);

  // ---- Filtros por tipo y ocultación de spoilers ----
  const tools = view.querySelector('#graphTools');
  tools.querySelectorAll('[data-gt]').forEach(b => { if (!nodes.some(n => n.type === b.dataset.gt)) b.hidden = true; });
  const activeTypes = new Set(Object.keys(colors));
  const filter = () => {
    const hideSp = tools.querySelector('#gHideSp').checked;
    const visible = id => { const c = byId('characters', id); return activeTypes.has(c.type) && !(hideSp && isHidden(c.spoiler)); };
    svg.querySelectorAll('.rel-node').forEach(n => { n.style.display = visible(n.dataset.n) ? '' : 'none'; });
    svg.querySelectorAll('.rel-edge').forEach(l => { l.style.display = visible(l.dataset.a) && visible(l.dataset.b) ? '' : 'none'; });
    svg.querySelectorAll('.rel-edge-label').forEach(t => { const e = edges[t.dataset.el]; t.style.display = visible(e.a) && visible(e.b) ? '' : 'none'; });
  };
  tools.addEventListener('click', e => {
    const z = e.target.closest('[data-gz]');
    if (z) { if (z.dataset.gz === 'reset') { Object.assign(vb, { x: 0, y: 0, w: W, h: H }); apply(); } else zoom(z.dataset.gz === 'in' ? 1 / 1.3 : 1.3); }
    const t = e.target.closest('[data-gt]');
    if (t) { const on = t.getAttribute('aria-pressed') !== 'true'; t.setAttribute('aria-pressed', String(on)); if (on) activeTypes.add(t.dataset.gt); else activeTypes.delete(t.dataset.gt); filter(); }
  });
  tools.querySelector('#gHideSp').addEventListener('change', filter);
}

export function openCharacter(c) {
  import('./achievements.js').then(m => m.grantXP('char:' + c.id, 2)).catch(() => {});
  const rels = c.relations.map(r => { const o = byId('characters', r.to); return o ? `<li><a href="#/personajes/${o.id}">${esc(isHidden(o.spoiler) ? 'Personaje con spoiler' : o.name)}</a> — ${esc(r.label)}</li>` : ''; }).join('');
  const rows = [['Tipo', esc(c.type)], ['Papel', val(c.role)], ['Voz', val(c.voice)], c.hideouts ? ['Escondites', String(c.hideouts)] : null].filter(Boolean);
  const body = openModal(spoiler(c.spoiler, esc(c.name), 'Nombre con spoiler'), spoiler(c.spoiler, `
    <div class="row">${avatar(c.name)}<div>${tags(c.tags)}</div></div>
    <div class="table-wrap mt-2"><table><tbody>${rows.map(([k, x]) => `<tr><th scope="row">${k}</th><td>${x}</td></tr>`).join('')}</tbody></table></div>
    <h3 class="mt-2">Biografía</h3><p>${richText(c.bio || '') || val(null)}</p>
    <h3>Historia</h3>${c.story ? spoiler(Math.max(1, c.spoiler), `<p>${richText(c.story)}</p>`, 'Detalles de la historia') : `<p>${val(null)}</p>`}
    ${c.trivia && c.trivia.length ? `<h3>Curiosidades</h3><ul>${c.trivia.map(t => `<li>${richText(t)}</li>`).join('')}</ul>` : ''}
    ${rels ? `<h3>Relaciones</h3><ul>${rels}</ul>` : ''}
    <p>${sourceLinks(c.sources)}</p>`) + `<div class="modal-actions"><button class="btn" data-share>🔗 Copiar enlace</button></div>`,
  { onClose: () => { if (location.hash === '#/personajes/' + c.id) history.replaceState(null, '', '#/personajes'); } });
  body.querySelector('[data-share]').addEventListener('click', () => copyLink('#/personajes/' + c.id));
}
