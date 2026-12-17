/**
 * vehicles.js — Enciclopedia de vehículos: buscador, filtros, ordenación,
 * favoritos, «Lo tengo», comparador de hasta cuatro vehículos con gráficos
 * y ranking basado solo en datos publicados (registro del juego según las guías).
 */
import { DB, byId } from './data.js';
import { P, commit } from './storage.js';
import { esc, fmtMoney, fmtNum, val, tags, sourceLinks, vehicleArt, openModal, toast, makeChart, PALETTE, normalize, spoiler, isHidden, richText } from './ui.js';

const compareSet = new Set();
const MAX_COMPARE = 4;

export function renderVehicles(view, param) {
  const list = DB.vehicles;
  const d = P();
  const cats = [...new Set(list.map(v => v.category || 'Sin dato'))].sort();
  const makers = [...new Set(list.map(v => v.manufacturer).filter(Boolean))].sort();
  const g = DB.guide;

  view.innerHTML = `
  <div class="page-head"><div><div class="eyebrow">Enciclopedia</div><h1>Vehículos</h1>
  <p>${list.length} fichas con los datos publicados por las guías. Robar un coche es solo el principio: casi todos llevan localizador y sin registrarlo no podrás quedártelo ${tags(['COMUNIDAD'])}. Lo que no está contrastado aparece como <span class="pending">Pendiente de verificar</span>.</p></div>
  <div class="row"><span class="badge">♥ ${Object.keys(d.vehicles.fav).length} favoritos</span><span class="badge">✓ ${Object.keys(d.vehicles.owned).length} en tu garaje</span></div></div>

  <div class="toolbar" role="search">
    <label class="sr-only" for="vq">Buscar vehículo</label><input id="vq" type="search" placeholder="Buscar por nombre, fabricante o categoría…">
    <label class="sr-only" for="vcat">Categoría</label><select id="vcat"><option value="">Todas las categorías</option>${cats.map(c => `<option>${esc(c)}</option>`).join('')}</select>
    <label class="sr-only" for="vmk">Fabricante</label><select id="vmk"><option value="">Todos los fabricantes</option>${makers.map(c => `<option>${esc(c)}</option>`).join('')}</select>
    <label class="sr-only" for="vsort">Ordenar</label><select id="vsort">
      <option value="name">Nombre (A-Z)</option><option value="price-asc">Precio de registro ↑</option><option value="price-desc">Precio de registro ↓</option>
      <option value="speed">Velocidad (registro) ↓</option><option value="handling">Manejo (registro) ↓</option></select>
    <button class="chip" type="button" aria-pressed="false" data-vf="fav">♥ Favoritos</button>
    <button class="chip" type="button" aria-pressed="false" data-vf="owned">✓ Los tengo</button>
    <button class="chip" type="button" aria-pressed="false" data-vf="data">Con estadísticas</button>
  </div>
  <p class="tiny muted" id="vcount"></p>
  <div class="grid grid-auto" id="vgrid"></div>

  <div class="compare-bar" id="vcompare" hidden>
    <span><strong id="vcmpN">0</strong> / ${MAX_COMPARE} para comparar: <span id="vcmpNames" class="muted"></span></span>
    <span class="row"><button class="btn btn-sm" data-vcmp="clear">Vaciar</button><button class="btn btn-sm btn-primary" data-vcmp="go">⇄ Comparar</button></span>
  </div>

  <section class="section">
    <h2 class="section-title">Ranking (datos verificables)</h2>
    <p class="muted small">Notas del registro de vehículos del propio juego según gta6motors.com y Dexerto ${tags(['COMUNIDAD'])}. Faltan aceleración, frenada y plazas porque no hay datos contrastados ${tags(['SIN CONFIRMAR'])}.</p>
    <div class="grid grid-3">
      <div class="card"><h3>Velocidad (sobre 10)</h3><div class="chart-box sm"><canvas id="rkSpeed" role="img" aria-label="Ranking de velocidad"></canvas></div></div>
      <div class="card"><h3>Manejo (asfalto o tierra)</h3><div class="chart-box sm"><canvas id="rkHandling" role="img" aria-label="Ranking de manejo"></canvas></div></div>
      <div class="card"><h3>Registro más barato</h3><ol>${list.filter(v => v.price).sort((a, b) => a.price - b.price).map(v => `<li><a href="#/vehiculos/${v.id}">${esc(v.name)}</a> — <strong>${fmtMoney(v.price)}</strong></li>`).join('')}</ol></div>
    </div>
  </section>

  <section class="section grid grid-2">
    <div class="card"><h2>Los tres tipos de localizador</h2><div class="table-wrap"><table><thead><tr><th>Localizador</th><th>Dónde se registra</th><th>Cuándo</th></tr></thead><tbody>
      ${g.trackers.map(t => `<tr><td><strong>${esc(t.type)}</strong></td><td>${esc(t.where)}</td><td>${esc(t.when)}</td></tr>`).join('')}</tbody></table></div>
      <p class="tiny muted mt-1">Registrar un coche cuesta dinero y necesitas plaza libre en un garaje. Los coches registrados se piden con la app Scooter Bros ${tags(['COMUNIDAD'])}.</p></div>
    <div class="card"><h2>El parque de vehículos en cifras</h2><ul>${g.vehicleFacts.map(f => `<li>${richText(f)}</li>`).join('')}</ul></div>
  </section>`;

  const state = { q: '', cat: '', mk: '', sort: 'name', fav: false, owned: false, data: false };
  const grid = view.querySelector('#vgrid');

  function filtered() {
    const q = normalize(state.q);
    let out = list.filter(v => {
      if (state.cat && (v.category || 'Sin dato') !== state.cat) return false;
      if (state.mk && v.manufacturer !== state.mk) return false;
      if (state.fav && !d.vehicles.fav[v.id]) return false;
      if (state.owned && !d.vehicles.owned[v.id]) return false;
      if (state.data && v.speed == null && v.handling == null && v.price == null) return false;
      if (q && !normalize(`${v.name} ${v.manufacturer || ''} ${v.category || ''} ${v.notes || ''}`).includes(q)) return false;
      return true;
    });
    const num = (x, dir) => x == null ? (dir > 0 ? Infinity : -Infinity) : x;
    const sorters = {
      name: (a, b) => a.name.localeCompare(b.name, 'es'),
      'price-asc': (a, b) => num(a.price, 1) - num(b.price, 1),
      'price-desc': (a, b) => num(b.price, -1) - num(a.price, -1),
      speed: (a, b) => num(b.speed, -1) - num(a.speed, -1),
      handling: (a, b) => num(b.handling, -1) - num(a.handling, -1)
    };
    return out.sort(sorters[state.sort]);
  }

  function card(v) {
    const own = !!d.vehicles.owned[v.id], fav = !!d.vehicles.fav[v.id], cmp = compareSet.has(v.id);
    const inner = `
      <div class="item-art">${vehicleArt(v.category)}<span class="art-label">Silueta ilustrativa</span></div>
      <div class="item-body">
        <div class="row-between"><h3>${esc(v.name)}</h3>${tags(v.tags)}</div>
        <div class="item-meta">${esc(v.manufacturer || 'Fabricante sin dato')} · ${esc(v.category || 'Categoría sin dato')}</div>
        <dl class="kv">
          <dt>Registro</dt><dd>${val(v.price, fmtMoney)}</dd>
          <dt>Velocidad</dt><dd>${val(v.speed, x => fmtNum(x) + '/10')}</dd>
          <dt>Manejo</dt><dd>${val(v.handling, x => `${fmtNum(x)} (${esc(v.handlingSurface)})`)}</dd>
          <dt>Localizador</dt><dd>${val(v.tracker)}</dd>
        </dl>
        <div class="item-actions">
          <a class="btn btn-xs" href="#/vehiculos/${v.id}">Ficha</a>
          <button class="btn btn-xs btn-fav ${fav ? 'is-on' : ''}" data-vact="fav" data-id="${v.id}" aria-pressed="${fav}">${fav ? '♥' : '♡'} Favorito</button>
          <button class="btn btn-xs ${own ? 'is-on' : ''}" data-vact="own" data-id="${v.id}" aria-pressed="${own}">${own ? '✓ Lo tengo' : '＋ Lo tengo'}</button>
          <button class="btn btn-xs ${cmp ? 'is-on' : ''}" data-vact="cmp" data-id="${v.id}" aria-pressed="${cmp}">⇄ Comparar</button>
        </div>
      </div>`;
    return `<article class="card card-hover item-card">${spoiler(v.spoiler, inner)}</article>`;
  }

  function draw() {
    const items = filtered();
    view.querySelector('#vcount').textContent = `${items.length} de ${list.length} vehículos`;
    grid.innerHTML = items.length ? items.map(card).join('') : '<div class="empty">No hay vehículos con esos filtros.</div>';
    drawCompareBar();
  }
  function drawCompareBar() {
    const bar = view.querySelector('#vcompare');
    bar.hidden = compareSet.size === 0;
    view.querySelector('#vcmpN').textContent = compareSet.size;
    view.querySelector('#vcmpNames').textContent = [...compareSet].map(id => byId('vehicles', id)?.name).join(', ');
  }

  // Filtros
  view.querySelector('#vq').addEventListener('input', e => { state.q = e.target.value; draw(); });
  view.querySelector('#vcat').addEventListener('change', e => { state.cat = e.target.value; draw(); });
  view.querySelector('#vmk').addEventListener('change', e => { state.mk = e.target.value; draw(); });
  view.querySelector('#vsort').addEventListener('change', e => { state.sort = e.target.value; draw(); });
  view.querySelectorAll('[data-vf]').forEach(c => c.addEventListener('click', () => {
    state[c.dataset.vf] = !state[c.dataset.vf]; c.setAttribute('aria-pressed', String(state[c.dataset.vf])); draw();
  }));

  // Acciones de las tarjetas (delegación)
  grid.addEventListener('click', e => {
    const b = e.target.closest('[data-vact]'); if (!b) return;
    const id = b.dataset.id;
    vehicleAction(b.dataset.vact, id);
    draw();
  });
  view.querySelector('[data-vcmp="clear"]').addEventListener('click', () => { compareSet.clear(); draw(); });
  view.querySelector('[data-vcmp="go"]').addEventListener('click', openCompare);

  draw();

  // Rankings
  const sp = list.filter(v => v.speed != null).sort((a, b) => b.speed - a.speed);
  makeChart(view.querySelector('#rkSpeed'), { type: 'bar', data: { labels: sp.map(v => v.name), datasets: [{ data: sp.map(v => v.speed), backgroundColor: PALETTE[0], borderRadius: 8 }] }, options: hbar(10) });
  const hd = list.filter(v => v.handling != null).sort((a, b) => b.handling - a.handling);
  makeChart(view.querySelector('#rkHandling'), { type: 'bar', data: { labels: hd.map(v => `${v.name} (${v.handlingSurface})`), datasets: [{ data: hd.map(v => v.handling), backgroundColor: PALETTE[1], borderRadius: 8 }] }, options: hbar() });

  if (param) { const v = byId('vehicles', param); if (v) openVehicle(v); else toast('No existe ese vehículo.', { type: 'error' }); }
  window.addEventListener('vehicles-refresh', draw);
  return () => window.removeEventListener('vehicles-refresh', draw);
}

function hbar(max) {
  return { indexAxis: 'y', responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true, ...(max ? { max } : {}) } } };
}

function vehicleAction(act, id) {
  const d = P();
  const v = byId('vehicles', id);
  if (act === 'fav') { if (d.vehicles.fav[id]) delete d.vehicles.fav[id]; else d.vehicles.fav[id] = new Date().toISOString(); commit('vehicle-fav'); }
  if (act === 'own') { if (d.vehicles.owned[id]) delete d.vehicles.owned[id]; else { d.vehicles.owned[id] = new Date().toISOString(); toast(`${v.name} añadido a tu garaje.`, { type: 'success', duration: 2000 }); } commit('vehicle-own'); }
  if (act === 'cmp') {
    if (compareSet.has(id)) compareSet.delete(id);
    else if (compareSet.size >= MAX_COMPARE) toast(`Puedes comparar como máximo ${MAX_COMPARE} vehículos.`, { type: 'error' });
    else compareSet.add(id);
  }
}

/** Ficha completa de un vehículo en un modal (URL compartible #/vehiculos/id). */
export function openVehicle(v) {
  const d = P();
  const rows = [
    ['Fabricante', val(v.manufacturer)], ['Categoría', val(v.category)], [v.priceLabel || 'Precio', val(v.price, fmtMoney)],
    ['Velocidad máxima', v.speed != null ? `${fmtNum(v.speed)}/10 <span class="tiny muted">(nota del registro del juego, no km/h)</span>` : val(null)],
    ['Aceleración', val(v.acceleration, fmtNum)], ['Frenada', val(v.braking, fmtNum)],
    ['Manejo', val(v.handling, x => `${fmtNum(x)} en ${esc(v.handlingSurface)}`)],
    ['Capacidad (plazas)', val(v.seats)], ['Maletero', val(v.trunk, x => `${x} huecos`)], ['Localizador', val(v.tracker)],
    ['Ubicación', val(v.location)], ['Desbloqueo', val(v.unlock)], ['Personalización', val(v.customization)]
  ];
  const body = openModal(esc(v.name), spoiler(v.spoiler, `
    <div class="item-art" style="border-radius:14px">${vehicleArt(v.category)}<span class="art-label">Silueta ilustrativa · no es el modelo del juego</span></div>
    <p class="mt-2">${esc(v.notes || '')} ${tags(v.tags)}</p>
    <div class="table-wrap"><table><tbody>${rows.map(([k, x]) => `<tr><th scope="row">${k}</th><td>${x}</td></tr>`).join('')}</tbody></table></div>
    <p class="mt-1">${sourceLinks(v.sources)}</p>
    <div class="modal-actions">
      <button class="btn btn-fav ${d.vehicles.fav[v.id] ? 'is-on' : ''}" data-m="fav">${d.vehicles.fav[v.id] ? '♥ En favoritos' : '♡ Añadir a favoritos'}</button>
      <button class="btn ${d.vehicles.owned[v.id] ? 'is-on' : ''}" data-m="own">${d.vehicles.owned[v.id] ? '✓ Lo tengo' : '＋ Lo tengo'}</button>
      <button class="btn" data-m="share">🔗 Copiar enlace</button>
    </div>`), { onClose: () => { if (location.hash === '#/vehiculos/' + v.id) history.replaceState(null, '', '#/vehiculos'); } });
  body.querySelectorAll('[data-m]').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.m === 'share') return copyLink('#/vehiculos/' + v.id);
    vehicleAction(b.dataset.m, v.id);
    const on = b.dataset.m === 'fav' ? !!P().vehicles.fav[v.id] : !!P().vehicles.owned[v.id];
    b.classList.toggle('is-on', on);
    b.textContent = b.dataset.m === 'fav' ? (on ? '♥ En favoritos' : '♡ Añadir a favoritos') : (on ? '✓ Lo tengo' : '＋ Lo tengo');
    window.dispatchEvent(new Event('vehicles-refresh'));
  }));
}

/** Estadísticas numéricas que pueden ir al radar (solo si TODOS los elegidos tienen el dato). */
const RADAR_STATS = [['speed', 'Velocidad'], ['acceleration', 'Aceleración'], ['braking', 'Frenada'], ['handling', 'Manejo'], ['seats', 'Plazas']];

/** Comparador Pro: hasta 4 vehículos, tabla completa, orden, radar y barras sin inventar datos. */
export function openCompare(ids = [...compareSet]) {
  let items = ids.map(id => byId('vehicles', id)).filter(Boolean).slice(0, MAX_COMPARE);
  if (items.length < 2) return toast('Elige al menos dos vehículos para comparar.', { type: 'error' });
  P().stats.compares = (P().stats.compares || 0) + 1; commit('compare');
  const fields = [['Fabricante', v => val(v.manufacturer)], ['Categoría', v => val(v.category)], ['Precio / registro', v => val(v.price, fmtMoney), 'price', -1], ['Velocidad (/10)', v => val(v.speed, fmtNum), 'speed', 1],
    ['Aceleración', v => val(v.acceleration, fmtNum), 'acceleration', 1], ['Frenada', v => val(v.braking, fmtNum), 'braking', 1], ['Manejo', v => val(v.handling, x => `${fmtNum(x)} (${esc(v.handlingSurface)})`), 'handling', 1],
    ['Capacidad (plazas)', v => val(v.seats), 'seats', 1], ['Maletero', v => val(v.trunk)], ['Rareza', () => val(null)], ['Personalización', v => val(v.customization)],
    ['Disponibilidad', v => val(v.unlock || v.location)], ['Localizador', v => val(v.tracker)]];
  const body = openModal('Comparador de vehículos Pro', `
    <div class="toolbar"><label class="field" for="cmpSort">Ordenar por<select id="cmpSort"><option value="">Orden elegido</option><option value="speed">Velocidad ↓</option><option value="price">Precio ↑</option><option value="handling">Manejo ↓</option><option value="name">Nombre</option></select></label>
      <label class="check"><input type="checkbox" id="cmpOnly"> Solo filas con datos</label></div>
    <div id="cmpTable"></div>
    <p class="tiny muted mt-1">★ = mejor valor publicado de la fila. Los gráficos solo usan valores publicados: <strong>no se rellenan huecos con puntuaciones inventadas</strong>. «Rareza» no está documentada por ninguna fuente fiable.</p>
    <div class="grid grid-2 mt-2">
      <div><h3>Radar</h3><div id="radarBox" class="chart-box"><canvas id="cmpR"></canvas></div></div>
      <div><h3>Barras comparativas</h3><div class="chart-box"><canvas id="cmpB"></canvas></div></div>
    </div>`, { wide: true });
  const name = v => isHidden(v.spoiler) ? 'Vehículo con spoiler' : v.name;
  let onlyData = false;
  const drawTable = () => {
    const rows = fields.filter(([, , key]) => !onlyData || (key && items.some(v => v[key] != null)));
    body.querySelector('#cmpTable').innerHTML = `<div class="table-wrap"><table><thead><tr><th></th>${items.map(v => `<th>${esc(name(v))}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(([k, f, key, dir]) => {
        const nums = key ? items.map(v => v[key]).filter(x => x != null) : [];
        const best = nums.length > 1 ? (dir > 0 ? Math.max(...nums) : Math.min(...nums)) : null;
        return `<tr><th scope="row">${k}</th>${items.map(v => `<td>${f(v)}${best != null && v[key] === best ? ' <span title="Mejor valor publicado" style="color:var(--yellow)">★</span>' : ''}</td>`).join('')}</tr>`;
      }).join('')}</tbody></table></div>`;
  };
  let charts = [];
  const drawCharts = async () => {
    charts.forEach(c => c && c.destroy()); charts = [];
    const labels = items.map(v => isHidden(v.spoiler) ? '—' : v.name);
    const axes = RADAR_STATS.filter(([k]) => items.every(v => typeof v[k] === 'number'));
    const box = body.querySelector('#radarBox');
    if (axes.length >= 3) {
      box.innerHTML = '<canvas id="cmpR"></canvas>';
      charts.push(await makeChart(box.querySelector('canvas'), { type: 'radar', data: { labels: axes.map(a => a[1]), datasets: items.map((v, i) => ({ label: labels[i], data: axes.map(([k]) => v[k]), borderColor: PALETTE[i], backgroundColor: PALETTE[i] + '33' })) }, options: { responsive: true, maintainAspectRatio: false, scales: { r: { beginAtZero: true } } } }));
    } else box.innerHTML = `<div class="callout info"><span class="callout-ico">ℹ</span><p>Para dibujar un radar hacen falta al menos 3 estadísticas publicadas comunes a todos. Con estos vehículos hay ${axes.length}: no se dibuja para no inventar puntuaciones.</p></div>`;
    const bars = [['speed', 'Velocidad (/10)'], ['handling', 'Manejo']].filter(([k]) => items.some(v => v[k] != null));
    charts.push(await makeChart(body.querySelector('#cmpB'), { type: 'bar', data: { labels, datasets: bars.map(([k, l], i) => ({ label: l, data: items.map(v => v[k]), backgroundColor: PALETTE[i], borderRadius: 8 })) }, options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true } } } }));
  };
  drawTable(); drawCharts();
  body.querySelector('#cmpOnly').addEventListener('change', e => { onlyData = e.target.checked; drawTable(); });
  body.querySelector('#cmpSort').addEventListener('change', e => {
    const k = e.target.value; const num = (x, d) => x == null ? d : x;
    items = k === 'name' ? [...items].sort((a, b) => a.name.localeCompare(b.name, 'es')) : k === 'price' ? [...items].sort((a, b) => num(a.price, Infinity) - num(b.price, Infinity)) : k ? [...items].sort((a, b) => num(b[k], -Infinity) - num(a[k], -Infinity)) : ids.map(id => byId('vehicles', id)).filter(Boolean);
    drawTable(); drawCharts();
  });
}

export function copyLink(hash) {
  const url = location.origin + location.pathname + hash;
  (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(
    () => toast('Enlace copiado al portapapeles.', { type: 'success', duration: 2000 }),
    () => toast(url, { title: 'Copia este enlace', duration: 8000 })
  );
}
