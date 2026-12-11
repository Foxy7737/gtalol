/**
 * compare.js — Comparador universal.
 * Vehículos, armas, ediciones, plataformas y propiedades. Cada valor indica de
 * dónde sale (etiqueta de la ficha: OFICIAL, RESEÑAS, COMUNIDAD, SIN CONFIRMAR)
 * y los huecos se muestran como «sin dato»: nunca se rellenan con estimaciones.
 * La selección se guarda en la URL (#/comparar/vehiculos/id1,id2) para compartirla.
 */
import { DB } from './data.js';
import { P, commit } from './storage.js';
import { esc, fmtMoney, makeChart, PALETTE, tags, isHidden, shareLink } from './ui.js';

const MAX = 4;
const TABS = { vehiculos: '🚗 Vehículos', armas: '🎯 Armas', ediciones: '💿 Ediciones', plataformas: '🎮 Plataformas', propiedades: '🏠 Propiedades' };
const none = '<span class="muted tiny">sin dato</span>';
const origin = t => (t || []).includes('OFICIAL') ? '<span class="official-badge">Oficial</span>' : (t || []).includes('SIN CONFIRMAR') ? '<span class="est-badge">Sin confirmar</span>' : (t || []).length ? `<span class="est-badge">${esc((t || [])[0] === 'RESEÑAS' ? 'Reseñas' : 'Comunidad')}</span>` : '';

const VEH_ROWS = [
  ['Fabricante', v => v.manufacturer ? esc(v.manufacturer) : null], ['Tipo', v => v.category ? esc(v.category) : null],
  ['Precio', v => v.price ? `${fmtMoney(v.price)} <span class="tiny muted">${esc(v.priceLabel || '')}</span>` : null],
  ['Velocidad (registro, /10)', v => v.speed ?? null, 'speed'], ['Manejo (puntuación)', v => v.handling != null ? `${v.handling}${v.handlingSurface ? ` <span class="tiny muted">${esc(v.handlingSurface)}</span>` : ''}` : null, 'handling'],
  ['Aceleración', v => v.acceleration ?? null, 'acceleration'], ['Frenada', v => v.braking ?? null, 'braking'], ['Plazas', v => v.seats ?? null], ['Maletero', v => v.trunk ?? null],
  ['Localizador', v => v.tracker ? esc(v.tracker) : null], ['Cómo conseguirlo', v => v.unlock ? esc(v.unlock) : null]
];
const WPN_ROWS = [
  ['Categoría', w => w.category ? esc(w.category) : null], ['Precio', w => w.price ? fmtMoney(w.price) + (w.priceNote ? ` <span class="tiny muted">${esc(w.priceNote)}</span>` : '') : null],
  ['Estilo', w => w.style ? esc(w.style) : null], ['Variante única', w => w.unique ? esc(w.unique) : null], ['Dónde', w => w.location ? esc(w.location) : null], ['Cómo conseguirla', w => w.unlock ? esc(w.unlock) : null]
];

export function renderCompare(view, param) {
  const [tabRaw, idsRaw] = String(param || '').split('/');
  const tab = TABS[tabRaw] ? tabRaw : 'vehiculos';
  const ids = (idsRaw || '').split(',').filter(Boolean).slice(0, MAX);
  view.innerHTML = `
  <div class="page-head"><div><div class="eyebrow">Herramienta</div><h1>Comparador universal</h1>
  <p>Compara hasta ${MAX} elementos. Cada dato lleva su origen y los huecos aparecen como «sin dato»: no inventamos ni promediamos cifras.</p></div></div>
  <nav class="tabs" aria-label="Qué comparar">${Object.entries(TABS).map(([k, l]) => `<a class="tab" href="#/comparar/${k}" ${k === tab ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</nav>
  <div id="cmpBody" class="mt-2"></div>`;
  const body = view.querySelector('#cmpBody');
  if (tab === 'vehiculos' || tab === 'armas') itemsCompare(body, tab, ids);
  else if (tab === 'ediciones') editions(body);
  else if (tab === 'plataformas') platforms(body, ids);
  else properties(body);
}

function itemsCompare(body, tab, ids) {
  const isVeh = tab === 'vehiculos';
  const list = isVeh ? DB.vehicles : DB.weapons;
  const sel = ids.map(id => list.find(x => x.id === id)).filter(Boolean);
  const label = x => isHidden(x.spoiler || 0) ? 'Elemento con spoiler' : x.name;
  const rows = isVeh ? VEH_ROWS : WPN_ROWS;
  body.innerHTML = `
  <div class="card row" style="align-items:flex-end">
    <label class="field" for="cmpPick" style="flex:1;min-width:220px">Añadir ${isVeh ? 'vehículo' : 'arma'}<select id="cmpPick"><option value="">Elige…</option>${[...list].sort((a, b) => label(a).localeCompare(label(b), 'es')).filter(x => !ids.includes(x.id)).map(x => `<option value="${x.id}">${esc(label(x))}${x.category ? ' · ' + esc(x.category) : ''}</option>`).join('')}</select></label>
    <button class="btn" type="button" id="cmpShare" ${sel.length ? '' : 'disabled'}>🔗 Compartir comparación</button>
  </div>
  ${sel.length ? `<div class="table-wrap mt-2"><table class="cmp-table"><thead><tr><th scope="col">Dato</th>${sel.map(x => `<th scope="col">${esc(label(x))} ${origin(x.tags)}<button class="icon-btn" type="button" data-rm="${x.id}" aria-label="Quitar ${esc(label(x))}">✕</button></th>`).join('')}</tr></thead>
    <tbody>${rows.map(([name, fn, key]) => { const vals = sel.map(x => { try { return fn(x); } catch { return null; } }); const nums = key ? sel.map(x => typeof x[key] === 'number' ? x[key] : null) : []; const best = nums.filter(n => n != null).length > 1 ? Math.max(...nums.filter(n => n != null)) : null; return `<tr><th scope="row">${esc(name)}</th>${vals.map((v, i) => `<td class="${best != null && nums[i] === best ? 'cmp-best' : ''}">${v == null || v === '' ? none : v}</td>`).join('')}</tr>`; }).join('')}
    <tr><th scope="row">Fuentes</th>${sel.map(x => `<td>${tags(x.tags)}</td>`).join('')}</tr></tbody></table></div>
    ${isVeh ? `<div class="grid grid-2 mt-2"><div class="card"><h2 class="h3">Precio</h2><div class="chart-box sm"><canvas id="cmpPrice" role="img" aria-label="Barras de precio"></canvas></div></div><div class="card"><h2 class="h3">Estadísticas disponibles</h2><div class="chart-box sm" id="cmpRadarBox"><canvas id="cmpRadar" role="img" aria-label="Gráfico radial de estadísticas"></canvas></div><p class="tiny muted mb-0">Solo se dibujan las estadísticas que tienen dato para al menos dos de los elegidos. La velocidad se muestra sobre 10 y el manejo sobre 1000, como en sus fuentes.</p></div></div>`
      : `<div class="card mt-2"><h2 class="h3">Precio</h2><div class="chart-box sm"><canvas id="cmpPrice" role="img" aria-label="Barras de precio"></canvas></div><p class="tiny muted mb-0">Las fuentes aún no publican daño, cadencia ni alcance de las armas; por eso no se comparan.</p></div>`}`
    : '<p class="muted mt-2">Elige al menos un elemento para empezar. Consejo: en Vehículos y Armas también puedes marcar «Comparar» en cada ficha.</p>'}`;
  const go = next => { location.hash = `#/comparar/${tab}/${next.join(',')}`; };
  body.querySelector('#cmpPick').addEventListener('change', e => { if (!e.target.value) return; if (ids.length >= MAX) return; const d = P(); d.stats.compares = (d.stats.compares || 0) + 1; commit('compare'); go([...ids, e.target.value]); });
  body.querySelectorAll('[data-rm]').forEach(b => b.addEventListener('click', () => go(ids.filter(i => i !== b.dataset.rm))));
  body.querySelector('#cmpShare')?.addEventListener('click', () => shareLink(location.href, 'Comparación en Leonida Hub'));
  if (!sel.length) return;
  const priced = sel.filter(x => x.price);
  if (priced.length) makeChart(body.querySelector('#cmpPrice'), { type: 'bar', data: { labels: priced.map(label), datasets: [{ label: 'Precio ($)', data: priced.map(x => x.price), backgroundColor: priced.map((_, i) => PALETTE[i]), borderRadius: 6 }] }, options: { maintainAspectRatio: false, plugins: { legend: { display: false } } } });
  else body.querySelector('#cmpPrice').parentElement.innerHTML = '<p class="muted small">Ninguno de los elegidos tiene precio publicado.</p>';
  if (isVeh) {
    const metrics = [['speed', 'Velocidad', 10], ['handling', 'Manejo', 1000], ['acceleration', 'Aceleración', 10], ['braking', 'Frenada', 10]].filter(([k]) => sel.filter(x => typeof x[k] === 'number').length >= 2);
    if (metrics.length >= 1 && sel.length >= 2) makeChart(body.querySelector('#cmpRadar'), { type: metrics.length >= 3 ? 'radar' : 'bar', data: { labels: metrics.map(m => m[1]), datasets: sel.map((x, i) => ({ label: label(x), data: metrics.map(([k, , max]) => typeof x[k] === 'number' ? Math.round(x[k] / max * 100) : null), backgroundColor: PALETTE[i] + (metrics.length >= 3 ? '33' : ''), borderColor: PALETTE[i] })) }, options: { maintainAspectRatio: false, scales: metrics.length >= 3 ? { r: { min: 0, max: 100 } } : { y: { min: 0, max: 100, title: { display: true, text: '% del máximo de la escala' } } } } });
    else body.querySelector('#cmpRadarBox').innerHTML = '<p class="muted small">No hay suficientes estadísticas publicadas en común para dibujar el gráfico.</p>';
  }
}

function editions(body) {
  const e = DB.guide.editions || { rows: [] };
  body.innerHTML = `<div class="table-wrap"><table class="cmp-table"><thead><tr><th scope="col">Qué incluye</th><th scope="col">Estándar</th><th scope="col">Ultimate</th></tr></thead>
    <tbody>${e.rows.map(r => `<tr><th scope="row">${esc(r[0])}</th><td>${esc(r[1])}</td><td>${esc(r[2])}</td></tr>`).join('')}</tbody></table></div>
    ${e.note ? `<div class="callout info mt-2"><span class="callout-ico">ℹ</span><p>${esc(e.note)}</p></div>` : ''}
    <p class="tiny muted">Precios de lanzamiento recogidos en la guía base. Pueden variar según tienda, región y ofertas.</p>`;
}
function platforms(body) {
  const rows = DB.guide.performance || [];
  body.innerHTML = `<div class="table-wrap"><table class="cmp-table"><thead><tr><th scope="col">Plataforma</th><th scope="col">Resolución</th><th scope="col">Notas</th></tr></thead>
    <tbody>${rows.map(r => `<tr><th scope="row">${esc(r.console)}</th><td>${esc(r.res)}</td><td>${esc(r.notes)}</td></tr>`).join('')}</tbody></table></div>
    <p class="tiny muted">Datos de análisis técnicos publicados tras el lanzamiento (consulta <a href="#/fuentes">Fuentes</a>). No es una medición propia. PC: sin versión anunciada.</p>`;
}
function properties(body) {
  const p = DB.guide.properties || [];
  body.innerHTML = `<div class="callout warn"><span class="callout-ico">⚠</span><p>Las fuentes no publican una tabla de propiedades con precios, plazas e ingresos para cada una, así que no hay cifras que comparar lado a lado. Esto es lo que sí está documentado:</p></div>
    <ul class="mt-2">${p.map(t => `<li class="mb-1">${esc(t)}</li>`).join('')}</ul>
    <p class="tiny muted">Cuando se publiquen datos verificables se añadirá la comparación numérica.</p>`;
}
