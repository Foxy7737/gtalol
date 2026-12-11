/**
 * weapons.js — Catálogo de armas: filtros, favoritos, registro de armas
 * conseguidas y comparador. No se inventan estadísticas: daño, precisión,
 * alcance, cadencia y capacidad aparecen como pendientes de verificar.
 */
import { DB, byId } from './data.js';
import { P, commit } from './storage.js';
import { esc, fmtMoney, fmtNum, val, tags, sourceLinks, weaponArt, openModal, toast, makeChart, PALETTE, normalize, richText } from './ui.js';
import { copyLink } from './vehicles.js';

const compareSet = new Set();
const MAX_COMPARE = 4;
const ACCESSORIES = 'Armas compradas: silenciador, accesorios y colores. Variantes únicas: solo quitar o poner su silenciador.';

export function renderWeapons(view, param) {
  const list = DB.weapons;
  const d = P();
  const wf = DB.guide.weaponFacts;
  const cats = [...new Set(list.map(w => w.category))];

  view.innerHTML = `
  <div class="page-head"><div><div class="eyebrow">Enciclopedia</div><h1>Armas</h1>
  <p>${list.length} armas con precio de armería contrastado por dos fuentes o con ubicación documentada. Las estadísticas de daño, precisión, alcance, cadencia y capacidad no se han publicado de forma fiable ${tags(['SIN CONFIRMAR'])}, así que no las inventamos.</p></div>
  <div class="row"><span class="badge">♥ ${Object.keys(d.weapons.fav).length} favoritas</span><span class="badge">✓ ${Object.keys(d.weapons.owned).length} conseguidas</span></div></div>

  <div class="toolbar" role="search">
    <label class="sr-only" for="wq">Buscar arma</label><input id="wq" type="search" placeholder="Buscar arma…">
    <label class="sr-only" for="wcat">Categoría</label><select id="wcat"><option value="">Todas las categorías</option>${cats.map(c => `<option>${esc(c)}</option>`).join('')}</select>
    <label class="sr-only" for="wsort">Ordenar</label><select id="wsort"><option value="cat">Por categoría</option><option value="name">Nombre (A-Z)</option><option value="price-asc">Precio ↑</option><option value="price-desc">Precio ↓</option></select>
    <button class="chip" type="button" aria-pressed="false" data-wf="fav">♥ Favoritas</button>
    <button class="chip" type="button" aria-pressed="false" data-wf="owned">✓ Conseguidas</button>
    <button class="chip" type="button" aria-pressed="false" data-wf="unique">★ Con variante única</button>
  </div>
  <p class="tiny muted" id="wcount"></p>
  <div class="grid grid-auto" id="wgrid"></div>

  <div class="compare-bar" id="wcompare" hidden>
    <span><strong id="wcmpN">0</strong> / ${MAX_COMPARE} para comparar: <span id="wcmpNames" class="muted"></span></span>
    <span class="row"><button class="btn btn-sm" data-wcmp="clear">Vaciar</button><button class="btn btn-sm btn-primary" data-wcmp="go">⇄ Comparar</button></span>
  </div>

  <section class="section grid grid-2">
    <div class="card"><h2>Las más caras en armería</h2><div class="chart-box"><canvas id="wTop" role="img" aria-label="Armas más caras"></canvas></div></div>
    <div class="card"><h2>Armas base por categoría</h2><div class="chart-box"><canvas id="wCats" role="img" aria-label="Número de armas por categoría"></canvas></div>
      <p class="tiny muted">Recuento de una guía de comunidad (118 armas base) ${tags(['COMUNIDAD'])}.</p></div>
  </section>

  <section class="section grid grid-2">
    <div class="card"><h2>Lo básico</h2><ul>${wf.basics.map(t => `<li>${richText(t)}</li>`).join('')}</ul></div>
    <div class="card"><h2>Técnicas que marcan la diferencia</h2><ul>${wf.techniques.map(t => `<li>${esc(t)}</li>`).join('')}</ul>
      <h3 class="mt-2">Mejores para cada estilo</h3><div class="table-wrap"><table><thead><tr><th>Estilo</th><th>Recomendación</th></tr></thead><tbody>
      ${groupStyles(list).map(([s, ws]) => `<tr><td><strong>${esc(s)}</strong></td><td>${ws.map(w => `<a href="#/armas/${w.id}">${esc(w.name)}</a>`).join(', ')}</td></tr>`).join('')}
      </tbody></table></div><p class="tiny muted mt-1">Según Conquest Capped ${tags(['COMUNIDAD'])}.</p></div>
  </section>`;

  const state = { q: '', cat: '', sort: 'cat', fav: false, owned: false, unique: false };
  const grid = view.querySelector('#wgrid');

  function filtered() {
    const q = normalize(state.q);
    const out = list.filter(w => {
      if (state.cat && w.category !== state.cat) return false;
      if (state.fav && !d.weapons.fav[w.id]) return false;
      if (state.owned && !d.weapons.owned[w.id]) return false;
      if (state.unique && !w.unique) return false;
      if (q && !normalize(`${w.name} ${w.category} ${w.unique || ''} ${w.location || ''}`).includes(q)) return false;
      return true;
    });
    const num = (x, dir) => x == null ? (dir > 0 ? Infinity : -Infinity) : x;
    const s = { cat: (a, b) => cats.indexOf(a.category) - cats.indexOf(b.category) || num(a.price, 1) - num(b.price, 1), name: (a, b) => a.name.localeCompare(b.name, 'es'), 'price-asc': (a, b) => num(a.price, 1) - num(b.price, 1), 'price-desc': (a, b) => num(b.price, -1) - num(a.price, -1) };
    return out.sort(s[state.sort]);
  }
  function card(w) {
    const own = !!d.weapons.owned[w.id], fav = !!d.weapons.fav[w.id], cmp = compareSet.has(w.id);
    return `<article class="card card-hover item-card">
      <div class="item-art">${weaponArt(w.category)}<span class="art-label">Silueta ilustrativa</span></div>
      <div class="item-body">
        <div class="row-between"><h3>${esc(w.name)}</h3>${tags(w.tags)}</div>
        <div class="item-meta">${esc(w.category)}${w.unique ? ' · <span style="color:var(--yellow)">★ variante única</span>' : ''}</div>
        <dl class="kv"><dt>Precio</dt><dd>${w.priceNote ? esc(w.priceNote) : val(w.price, fmtMoney)}</dd><dt>Daño</dt><dd>${val(null)}</dd><dt>Ubicación</dt><dd>${val(w.location)}</dd></dl>
        <div class="item-actions">
          <a class="btn btn-xs" href="#/armas/${w.id}">Ficha</a>
          <button class="btn btn-xs btn-fav ${fav ? 'is-on' : ''}" data-wact="fav" data-id="${w.id}" aria-pressed="${fav}">${fav ? '♥' : '♡'} Favorita</button>
          <button class="btn btn-xs ${own ? 'is-on' : ''}" data-wact="own" data-id="${w.id}" aria-pressed="${own}">${own ? '✓ Conseguida' : '＋ Conseguida'}</button>
          <button class="btn btn-xs ${cmp ? 'is-on' : ''}" data-wact="cmp" data-id="${w.id}" aria-pressed="${cmp}">⇄ Comparar</button>
        </div></div></article>`;
  }
  function draw() {
    const items = filtered();
    view.querySelector('#wcount').textContent = `${items.length} de ${list.length} armas`;
    grid.innerHTML = items.length ? items.map(card).join('') : '<div class="empty">No hay armas con esos filtros.</div>';
    const bar = view.querySelector('#wcompare');
    bar.hidden = compareSet.size === 0;
    view.querySelector('#wcmpN').textContent = compareSet.size;
    view.querySelector('#wcmpNames').textContent = [...compareSet].map(id => byId('weapons', id)?.name).join(', ');
  }

  view.querySelector('#wq').addEventListener('input', e => { state.q = e.target.value; draw(); });
  view.querySelector('#wcat').addEventListener('change', e => { state.cat = e.target.value; draw(); });
  view.querySelector('#wsort').addEventListener('change', e => { state.sort = e.target.value; draw(); });
  view.querySelectorAll('[data-wf]').forEach(c => c.addEventListener('click', () => { state[c.dataset.wf] = !state[c.dataset.wf]; c.setAttribute('aria-pressed', String(state[c.dataset.wf])); draw(); }));
  grid.addEventListener('click', e => { const b = e.target.closest('[data-wact]'); if (!b) return; weaponAction(b.dataset.wact, b.dataset.id); draw(); });
  view.querySelector('[data-wcmp="clear"]').addEventListener('click', () => { compareSet.clear(); draw(); });
  view.querySelector('[data-wcmp="go"]').addEventListener('click', openCompare);
  draw();

  const top = list.filter(w => w.price).sort((a, b) => b.price - a.price).slice(0, 8);
  makeChart(view.querySelector('#wTop'), { type: 'bar', data: { labels: top.map(w => `${w.name} (${w.category})`), datasets: [{ data: top.map(w => w.price), backgroundColor: PALETTE[0], borderRadius: 8 }] }, options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } } });
  makeChart(view.querySelector('#wCats'), { type: 'doughnut', data: { labels: wf.categoryCounts.map(c => c.cat), datasets: [{ data: wf.categoryCounts.map(c => c.n), backgroundColor: wf.categoryCounts.map((_, i) => PALETTE[i % PALETTE.length]), borderWidth: 0 }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'right' } } } });

  if (param) { const w = byId('weapons', param); if (w) openWeapon(w); else toast('No existe esa arma.', { type: 'error' }); }
  window.addEventListener('weapons-refresh', draw);
  return () => window.removeEventListener('weapons-refresh', draw);
}

function groupStyles(list) {
  const m = new Map();
  for (const w of list) if (w.style) { const k = w.style.split(' (')[0]; if (!m.has(k)) m.set(k, []); m.get(k).push(w); }
  return [...m.entries()];
}

function weaponAction(act, id) {
  const d = P(); const w = byId('weapons', id);
  if (act === 'fav') { if (d.weapons.fav[id]) delete d.weapons.fav[id]; else d.weapons.fav[id] = new Date().toISOString(); commit('weapon-fav'); }
  if (act === 'own') { if (d.weapons.owned[id]) delete d.weapons.owned[id]; else { d.weapons.owned[id] = new Date().toISOString(); toast(`${w.name} registrada en tu arsenal.`, { type: 'success', duration: 2000 }); } commit('weapon-own'); }
  if (act === 'cmp') {
    if (compareSet.has(id)) compareSet.delete(id);
    else if (compareSet.size >= MAX_COMPARE) toast(`Puedes comparar como máximo ${MAX_COMPARE} armas.`, { type: 'error' });
    else compareSet.add(id);
  }
}

export function openWeapon(w) {
  const d = P();
  const rows = [['Categoría', esc(w.category)], ['Precio', w.priceNote ? esc(w.priceNote) : val(w.price, fmtMoney)], ['Daño', val(null)], ['Precisión', val(null)], ['Alcance', val(null)], ['Cadencia', val(null)], ['Capacidad', val(null)],
    ['Accesorios', esc(ACCESSORIES)], ['Variante única', val(w.unique)], ['Ubicación', val(w.location)], ['Desbloqueo', val(w.unlock)], ['Estilo recomendado', val(w.style)]];
  const body = openModal(esc(w.name), `
    <div class="item-art" style="border-radius:14px">${weaponArt(w.category)}<span class="art-label">Silueta ilustrativa · no es el modelo del juego</span></div>
    <p class="mt-2">${tags(w.tags)}</p>
    <div class="table-wrap"><table><tbody>${rows.map(([k, x]) => `<tr><th scope="row">${k}</th><td>${x}</td></tr>`).join('')}</tbody></table></div>
    <p class="mt-1">${sourceLinks(w.sources)}</p>
    <div class="modal-actions">
      <button class="btn btn-fav ${d.weapons.fav[w.id] ? 'is-on' : ''}" data-m="fav">${d.weapons.fav[w.id] ? '♥ En favoritas' : '♡ Añadir a favoritas'}</button>
      <button class="btn ${d.weapons.owned[w.id] ? 'is-on' : ''}" data-m="own">${d.weapons.owned[w.id] ? '✓ Conseguida' : '＋ Marcar como conseguida'}</button>
      <button class="btn" data-m="share">🔗 Copiar enlace</button></div>`,
    { onClose: () => { if (location.hash === '#/armas/' + w.id) history.replaceState(null, '', '#/armas'); } });
  body.querySelectorAll('[data-m]').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.m === 'share') return copyLink('#/armas/' + w.id);
    weaponAction(b.dataset.m, w.id);
    const on = b.dataset.m === 'fav' ? !!P().weapons.fav[w.id] : !!P().weapons.owned[w.id];
    b.classList.toggle('is-on', on);
    b.textContent = b.dataset.m === 'fav' ? (on ? '♥ En favoritas' : '♡ Añadir a favoritas') : (on ? '✓ Conseguida' : '＋ Marcar como conseguida');
    window.dispatchEvent(new Event('weapons-refresh'));
  }));
}

function openCompare() {
  const items = [...compareSet].map(id => byId('weapons', id)).filter(Boolean);
  if (items.length < 2) return toast('Elige al menos dos armas para comparar.', { type: 'error' });
  P().stats.compares = (P().stats.compares || 0) + 1; commit('compare');
  const fields = [['Categoría', w => esc(w.category)], ['Precio', w => w.priceNote ? esc(w.priceNote) : val(w.price, fmtMoney)], ['Daño', () => val(null)], ['Precisión', () => val(null)], ['Alcance', () => val(null)], ['Cadencia', () => val(null)], ['Capacidad', () => val(null)], ['Variante única', w => val(w.unique)], ['Estilo', w => val(w.style)]];
  const body = openModal('Comparador de armas', `
    <div class="table-wrap"><table><thead><tr><th></th>${items.map(w => `<th>${esc(w.name)}</th>`).join('')}</tr></thead>
    <tbody>${fields.map(([k, f]) => `<tr><th scope="row">${k}</th>${items.map(w => `<td>${f(w)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <h3 class="mt-2">Precio en armería</h3><div class="chart-box sm"><canvas id="wcmpP"></canvas></div>
    <p class="tiny muted">Solo se compara el precio porque es la única cifra contrastada.</p>`, { wide: true });
  makeChart(body.querySelector('#wcmpP'), { type: 'bar', data: { labels: items.map(w => w.name), datasets: [{ data: items.map(w => w.price), backgroundColor: PALETTE.slice(0, 4), borderRadius: 8 }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } } });
}
export { fmtNum };
