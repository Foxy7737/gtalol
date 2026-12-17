/**
 * map.js — Mapa interactivo de Leonida con Leaflet.
 *
 * Fondo: imagen del mapa turístico «Visit Leonida» (assets/images/leonida-map.webp,
 * 640×872 px) aportada por el propietario de la web. Las coordenadas del mapa
 * son píxeles de esa imagen. Cada condado tiene una caja (data/locations.json →
 * box) trazada sobre sus rótulos en la imagen. Como no hay coordenadas exactas
 * publicadas para cada lugar, los puntos se reparten de forma ordenada dentro de
 * su condado: la posición es APROXIMADA, nunca inventada como exacta.
 * Los lugares sin condado conocido van a la lista «Sin ubicar».
 */
import { DB, places, regions, byId } from './data.js';
import { P, commit } from './storage.js';
import { esc, tags, sourceLinks, spoiler, isHidden, ensureLeaflet, libError, formDialog, confirmDialog, toast, normalize, uid, fmtMoney, downloadJSON, pickJSONFile } from './ui.js';
import { copyLink } from './vehicles.js';
/** Color del número sobre un color de región: blanco u oscuro, el que más contraste dé (P0-09, WCAG AA). */
function inkFor(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '')); if (!m) return '#fff';
  const lum = [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)).reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
  const dark = 0.0086; // luminancia de #1e0f33
  return (1.05 / (lum + 0.05)) >= ((lum + 0.05) / (dark + 0.05)) ? '#fff' : '#1e0f33';
}

/** Las 16 categorías pedidas (+ bandas). note: explica por qué no hay puntos. */
export const MAP_CATS = [
  { id: 'misiones', name: 'Misiones', icon: '★', color: '#ff2e88' },
  { id: 'coleccionables', name: 'Coleccionables', icon: '◆', color: '#ffd23f' },
  { id: 'armas', name: 'Armas', icon: '⌖', color: '#ff4d5e' },
  { id: 'vehiculos', name: 'Vehículos especiales', icon: '🚗', color: '#ff8a3d' },
  { id: 'garajes', name: 'Garajes', icon: 'P', color: '#6bb8ff' },
  { id: 'negocios', name: 'Negocios', icon: '$', color: '#3ddc84' },
  { id: 'tiendas', name: 'Tiendas', icon: '🛍', color: '#c77dff', note: 'Hay 67 tiendas de ropa, 24 Ammu-Nation, 17 zapaterías… según guías de comunidad, pero sin ubicaciones publicadas.' },
  { id: 'gasolineras', name: 'Gasolineras', icon: '⛽', color: '#b9a9d4', note: 'Ninguna fuente fiable lista las gasolineras.' },
  { id: 'aeropuertos', name: 'Aeropuertos', icon: '✈', color: '#19e6d4' },
  { id: 'hospitales', name: 'Hospitales', icon: '✚', color: '#ff6b8a', note: 'Sin datos verificados de hospitales.' },
  { id: 'comisarias', name: 'Comisarías', icon: '🛡', color: '#4d7cff', note: 'Sin datos verificados de comisarías.' },
  { id: 'secretos', name: 'Secretos', icon: '?', color: '#8b3dff' },
  { id: 'easter-eggs', name: 'Easter eggs', icon: '🥚', color: '#e4c1f9' },
  { id: 'animales', name: 'Animales', icon: '🐾', color: '#a3d977' },
  { id: 'eventos', name: 'Eventos aleatorios', icon: '!', color: '#ffb36b' },
  { id: 'turisticos', name: 'Lugares turísticos', icon: '📸', color: '#00c2ff' },
  { id: 'bandas', name: 'Bandas', icon: '☠', color: '#ff2e2e' }
];
const catOf = id => MAP_CATS.find(c => c.id === id) || { id, name: id, icon: '•', color: '#fff' };
/** Imagen del mapa y su tamaño en píxeles (= unidades del mapa). */
const MAP_IMG = 'assets/images/leonida-map.webp';
const W = 640, H = 872;
const toLatLng = (x, y) => [H - y, x];

/** Pasa los marcadores personales guardados con el esquema antiguo (1000×1000) a la imagen nueva. */
function migrateMarkers(d) {
  if (d.mapV === 2) return;
  (d.markers || []).forEach(m => { m.lat = m.lat * H / 1000; m.lng = m.lng * W / 1000; });
  d.mapV = 2; commit('marker');
}

/** Posición ordenada (aproximada, no exacta) de cada lugar dentro de su condado. */
function layoutPositions() {
  const pos = {};
  for (const r of regions()) {
    const inR = places().filter(p => p.region === r.id);
    const [x0, y0, x1, y1] = r.box;
    const pad = 16; const w = x1 - x0 - pad * 2; const h = y1 - y0 - pad * 2;
    const cols = Math.max(1, Math.ceil(Math.sqrt(inR.length * w / Math.max(h, 1))));
    const rows = Math.max(1, Math.ceil(inR.length / cols));
    inR.forEach((p, i) => {
      const c = i % cols, rr = Math.floor(i / cols);
      pos[p.id] = toLatLng(x0 + pad + (c + .5) * w / cols, y0 + pad + (rr + .5) * h / rows);
    });
  }
  return pos;
}

export async function renderMap(view, param) {
  const d = P();
  const all = places();
  const placed = all.filter(p => p.region);
  const unplaced = all.filter(p => !p.region);
  const active = new Set(MAP_CATS.map(c => c.id));
  let addMode = false;

  view.innerHTML = `
  <div class="page-head"><div><div class="eyebrow">Explorar</div><h1>Leonida Maps</h1>
  <p><strong>Mapa orientativo.</strong> El fondo es el mapa turístico de Leonida; los puntos se reparten dentro de su condado porque no hay coordenadas exactas publicadas para cada lugar, así que su posición es aproximada. Úsalo para organizar y registrar lo que visitas.</p></div>
  <div class="row"><span class="badge">${placed.length} en el mapa</span><span class="badge">${unplaced.length} sin ubicar</span><span class="badge" id="visitedBadge"></span></div></div>
  <div class="map-layout">
    <aside class="card card-tight map-panel" aria-label="Panel del mapa">
      <label class="sr-only" for="mapSearch">Buscar lugar</label>
      <input id="mapSearch" type="search" placeholder="Buscar lugar…" autocomplete="off">
      <ul class="search-results" id="mapResults" style="max-height:200px;margin:6px 0" hidden></ul>
      <label class="field mt-1" for="regionSel">Condado<select id="regionSel"><option value="">Todo Leonida</option>${regions().map(r => `<option value="${r.id}">${esc(r.name)}</option>`).join('')}</select></label>
      <label class="field mt-1" for="stateSel">Mostrar<select id="stateSel"><option value="">Todos los lugares</option><option value="pending">Solo pendientes</option><option value="visited">Solo visitados / encontrados</option><option value="fav">Solo favoritos</option></select></label>
      <div id="regionInfo" class="small mt-1"></div>
      <div class="row-between mt-2"><h3 class="mb-0">Leyenda y categorías</h3><span class="row"><button class="btn btn-xs" data-cats="all">Todas</button><button class="btn btn-xs" data-cats="none">Ninguna</button></span></div>
      <p class="tiny muted mb-1">Pulsa una categoría para mostrarla u ocultarla. ✓ = visitado · ★ = favorito.</p>
      <div id="catList"></div>
      <h3 class="mt-2">Progreso por condado</h3>
      <div class="region-progress" id="regionProgress"></div>
      <h3 class="mt-2">Planificador de ruta</h3>
      <p class="tiny muted mb-1">Añade lugares desde su ficha emergente («➜ Ruta»). La distancia no se calcula porque el mapa no tiene una escala documentada.</p>
      <ol class="small" id="routeList" style="padding-left:20px"></ol>
      <div class="row"><button class="btn btn-xs" id="routeClear">Vaciar ruta</button></div>
      <h3 class="mt-2">Mis marcadores</h3>
      <button class="btn btn-sm btn-block" id="addMarker" aria-pressed="false">＋ Añadir marcador</button>
      <ul class="checklist mt-1" id="myMarkers"></ul>
      <div class="row mt-1"><button class="btn btn-xs" id="mkExport">⬇ Exportar</button><button class="btn btn-xs" id="mkImport">⬆ Importar</button></div>
      <h3 class="mt-2">Historial de exploración</h3>
      <ul class="checklist" id="exploreHistory"></ul>
      <h3 class="mt-2">Sin ubicar <span class="tiny muted">(condado desconocido)</span></h3>
      <ul class="checklist" id="unplacedList"></ul>
    </aside>
    <div class="map-wrap" id="mapWrap"><div id="leonidaMap" role="application" aria-label="Mapa esquemático de Leonida"></div>
      <div class="map-toolbar" role="toolbar" aria-label="Herramientas del mapa">
        <button type="button" id="tFull" title="Pantalla completa" aria-label="Pantalla completa" aria-pressed="false">⛶</button>
        <button type="button" id="tCluster" title="Agrupar por condado al alejar" aria-label="Agrupar marcadores por condado" aria-pressed="true">◎</button>
        <button type="button" id="tRoute" title="Mostrar la ruta" aria-label="Mostrar la ruta planificada" aria-pressed="true">➜</button>
        <button type="button" id="tMini" title="Minimapa" aria-label="Mostrar minimapa" aria-pressed="true">▣</button>
        <button type="button" disabled title="Medir distancias: no disponible, el mapa no tiene escala documentada" aria-label="Medir distancias (no disponible: sin escala documentada)">📏</button>
      </div>
      <div class="minimap" id="miniMap" title="Minimapa: pulsa para centrar"><img src="${MAP_IMG}" alt=""><div class="vp" id="miniVp"></div></div>
      <div class="map-disclaimer">Mapa orientativo · posiciones aproximadas por condado</div></div>
  </div>`;

  const counts = id => all.filter(p => p.category === id).length;
  const updateBadge = () => { view.querySelector('#visitedBadge').textContent = `✓ ${all.filter(p => d.places.visited[p.id]).length} visitados`; };
  updateBadge();

  view.querySelector('#catList').innerHTML = MAP_CATS.map(c => `<label class="map-cat" ${c.note ? `title="${esc(c.note)}"` : ''}><input type="checkbox" data-cat="${c.id}" checked>
    <span class="chip dot" style="background:${c.color};padding:0" aria-hidden="true"></span>${c.icon} ${esc(c.name)}<span class="count">${counts(c.id) || '—'}</span></label>
    ${c.note ? `<div class="tiny muted" style="margin:-4px 0 6px 30px">${esc(c.note)}</div>` : ''}`).join('');

  let L;
  try { L = await ensureLeaflet(); } catch { libError(view.querySelector('#leonidaMap'), 'el mapa (Leaflet)'); return; }
  if (!view.isConnected) return;

  migrateMarkers(d);
  const map = L.map('leonidaMap', { crs: L.CRS.Simple, minZoom: -1.5, maxZoom: 2, zoomSnap: .25, attributionControl: true, maxBounds: [[-150, -150], [H + 150, W + 150]] });
  const bounds = [[0, 0], [H, W]];
  L.imageOverlay(MAP_IMG, bounds, { alt: 'Mapa de Leonida' }).addTo(map);
  map.attributionControl.setPrefix('Leaflet').addAttribution('Imagen del mapa: material promocional de Rockstar Games · Leonida Hub no es oficial');
  map.fitBounds(bounds);
  const clusterBelow = map.getBoundsZoom(bounds) + .5;

  // Condados (los nombres ya vienen rotulados en la imagen: la etiqueta sale al pasar el ratón)
  const regionLayers = {};
  for (const r of regions()) {
    const [x0, y0, x1, y1] = r.box;
    const rect = L.rectangle([toLatLng(x0, y1), toLatLng(x1, y0)], { color: r.color, weight: 1.5, opacity: .7, fillOpacity: .05, dashArray: '5 6' }).addTo(map);
    rect.bindTooltip(esc(r.name), { direction: 'center', className: 'region-label' });
    rect.on('click', () => selectRegion(r.id));
    regionLayers[r.id] = rect;
  }

  // Lugares
  const pos = layoutPositions();
  const markers = {};
  d.places.fav ||= {}; d.places.notes ||= {}; d.route ||= [];
  const pinIcon = (p, done) => {
    const c = catOf(p.category); const fav = !!d.places.fav[p.id];
    return L.divIcon({ className: '', html: `<div class="map-pin ${done ? 'done' : ''} ${fav ? 'fav' : ''}" style="background:${c.color}"><span>${done ? '✓' : c.icon}</span></div>`, iconSize: [30, 30], iconAnchor: [15, 30], popupAnchor: [0, -28] });
  };
  function popupHTML(p) {
    const c = catOf(p.category); const r = byId('locations', p.region); const v = !!d.places.visited[p.id];
    const fav = !!d.places.fav[p.id]; const inRoute = d.route.includes(p.id); const note = d.places.notes[p.id];
    const label = ['coleccionables', 'secretos', 'easter-eggs'].includes(p.category) ? 'Encontrado' : 'Visitado';
    return `<div style="max-width:270px">${spoiler(p.spoiler, `<strong>${esc(p.name)}</strong>`)}
      <div class="tiny muted">${c.icon} ${esc(c.name)}${r ? ' · ' + esc(r.name) : ' · condado sin confirmar'}</div>
      ${spoiler(p.spoiler, `<p class="small mt-1 mb-1">${esc(p.description)}</p>${p.price ? `<p class="small mb-1"><strong>Precio:</strong> ${fmtMoney(p.price)}</p>` : ''}`)}
      ${note ? `<p class="small mb-1">📝 <em>${esc(note)}</em></p>` : ''}
      <div>${tags(p.tags)}</div><div class="mt-1">${sourceLinks(p.sources)}</div>
      <div class="row mt-1" style="flex-wrap:wrap"><button class="btn btn-xs ${v ? 'is-on' : ''}" data-pact="visit" data-id="${p.id}">${v ? '✓ ' + label : '＋ Marcar ' + label.toLowerCase()}</button>
      <button class="btn btn-xs ${fav ? 'is-on' : ''}" data-pact="fav" data-id="${p.id}" aria-pressed="${fav}">${fav ? '★' : '☆'} Favorito</button>
      <button class="btn btn-xs ${inRoute ? 'is-on' : ''}" data-pact="route" data-id="${p.id}" aria-pressed="${inRoute}">➜ Ruta</button>
      <button class="btn btn-xs" data-pact="note" data-id="${p.id}">📝 Nota</button>
      <button class="btn btn-xs" data-pact="share" data-id="${p.id}" aria-label="Copiar enlace">🔗</button></div></div>`;
  }
  for (const p of placed) {
    const m = L.marker(pos[p.id], { icon: pinIcon(p, d.places.visited[p.id]), title: isHidden(p.spoiler) ? 'Lugar con spoiler' : p.name, keyboard: true });
    m.bindPopup(() => popupHTML(p));
    m.addTo(map); markers[p.id] = m;
  }

  // Marcadores personales
  const userLayer = L.layerGroup().addTo(map);
  function drawUserMarkers() {
    userLayer.clearLayers();
    d.markers.forEach(mk => {
      const icon = L.divIcon({ className: '', html: `<div class="map-pin user ${mk.visited ? 'done' : ''}" style="background:#ffffff;color:#0b0614"><span>${mk.visited ? '✓' : '📍'}</span></div>`, iconSize: [30, 30], iconAnchor: [15, 15], popupAnchor: [0, -14] });
      L.marker([mk.lat, mk.lng], { icon, title: mk.name, draggable: true }).addTo(userLayer)
        .bindPopup(`<strong>${esc(mk.name)}</strong>${mk.note ? `<p class="small mb-1">${esc(mk.note)}</p>` : ''}<p class="tiny muted">Marcador personal · arrástralo para moverlo</p>
          <div class="row"><button class="btn btn-xs ${mk.visited ? 'is-on' : ''}" data-mact="visit" data-id="${mk.id}">${mk.visited ? '✓ Visitado' : 'Marcar visitado'}</button><button class="btn btn-xs" data-mact="edit" data-id="${mk.id}">Editar</button><button class="btn btn-xs btn-danger" data-mact="del" data-id="${mk.id}">Borrar</button></div>`)
        .on('dragend', e => { const ll = e.target.getLatLng(); mk.lat = ll.lat; mk.lng = ll.lng; commit('marker'); });
    });
    view.querySelector('#myMarkers').innerHTML = d.markers.length ? d.markers.map(mk => `<li class="${mk.visited ? 'done' : ''}"><input type="checkbox" data-mvis="${mk.id}" ${mk.visited ? 'checked' : ''} aria-label="Visitado"><button class="btn btn-xs cl-text" style="flex:1;justify-content:flex-start" data-mgo="${mk.id}">${esc(mk.name)}</button></li>`).join('') : '<li class="tiny muted">Pulsa «Añadir marcador» y luego toca el mapa.</li>';
  }
  drawUserMarkers();

  function drawUnplaced() {
    view.querySelector('#unplacedList').innerHTML = unplaced.map(p => `<li class="${d.places.visited[p.id] ? 'done' : ''}"><input type="checkbox" id="up-${p.id}" data-uvis="${p.id}" ${d.places.visited[p.id] ? 'checked' : ''}>
      <label class="cl-text small" for="up-${p.id}">${catOf(p.category).icon} ${isHidden(p.spoiler) ? 'Lugar con spoiler' : `<strong>${esc(p.name)}</strong> — ${esc(p.description)}`}</label></li>`).join('');
  }
  drawUnplaced();

  function refreshPin(id) {
    const p = byId('locations', id);
    if (markers[id]) { markers[id].setIcon(pinIcon(p, d.places.visited[id])); if (markers[id].isPopupOpen()) markers[id].setPopupContent(popupHTML(p)); }
  }
  function toggleVisited(id) {
    if (d.places.visited[id]) delete d.places.visited[id]; else d.places.visited[id] = new Date().toISOString();
    commit('place');
    refreshPin(id);
    updateBadge(); drawUnplaced(); drawRegionProgress(); drawHistory(); applyFilters();
  }

  // ---- Filtros: categoría + estado + agrupación por condado al alejar ----
  let stateFilter = ''; let clusterOn = true;
  const clusterLayer = L.layerGroup().addTo(map);
  const passes = p => active.has(p.category) && (!stateFilter ||
    (stateFilter === 'pending' && !d.places.visited[p.id]) || (stateFilter === 'visited' && !!d.places.visited[p.id]) || (stateFilter === 'fav' && !!d.places.fav[p.id]));
  function applyFilters() {
    const clustered = clusterOn && map.getZoom() < clusterBelow;
    clusterLayer.clearLayers();
    for (const p of placed) {
      const show = passes(p) && !clustered;
      if (show && !map.hasLayer(markers[p.id])) markers[p.id].addTo(map);
      if (!show && map.hasLayer(markers[p.id])) map.removeLayer(markers[p.id]);
    }
    if (clustered) {
      for (const r of regions()) {
        const n = placed.filter(p => p.region === r.id && passes(p)).length;
        if (!n) continue;
        const [x0, y0, x1, y1] = r.box;
        L.marker(toLatLng((x0 + x1) / 2, (y0 + y1) / 2), { icon: L.divIcon({ className: '', html: `<div class="map-cluster" style="background:${r.color};color:${inkFor(r.color)}">${n}</div>`, iconSize: [46, 46], iconAnchor: [23, 23] }), title: `${r.name}: ${n} lugares`, keyboard: true })
          .on('click', () => selectRegion(r.id)).addTo(clusterLayer);
      }
    }
  }
  map.on('zoomend', applyFilters);

  // ---- Progreso por condado ----
  function drawRegionProgress() {
    view.querySelector('#regionProgress').innerHTML = regions().map(r => {
      const inR = placed.filter(p => p.region === r.id); const v = inR.filter(p => d.places.visited[p.id]).length;
      const pc = inR.length ? Math.round(v / inR.length * 100) : 0;
      return `<div class="rp" data-rp="${r.id}" role="button" tabindex="0"><span>${esc(r.name)}</span><span class="tiny">${v}/${inR.length}</span><div class="progress" aria-hidden="true"><span style="width:${pc}%;background:${r.color}"></span></div></div>`;
    }).join('');
  }
  // ---- Historial de exploración (lugares marcados, más recientes primero) ----
  function drawHistory() {
    const h = Object.entries(d.places.visited).filter(([id]) => byId('locations', id)).sort((a, b) => String(b[1]).localeCompare(String(a[1]))).slice(0, 10);
    view.querySelector('#exploreHistory').innerHTML = h.length ? h.map(([id, when]) => { const p = byId('locations', id); return `<li class="small"><span class="cl-text">${catOf(p.category).icon} ${isHidden(p.spoiler) ? 'Lugar con spoiler' : esc(p.name)} <span class="tiny muted">${typeof when === 'string' ? new Date(when).toLocaleDateString('es-ES') : ''}</span></span></li>`; }).join('') : '<li class="tiny muted">Aún no has marcado lugares.</li>';
  }
  // ---- Ruta ----
  let routeOn = true; const routeLayer = L.layerGroup().addTo(map);
  function drawRoute() {
    d.route = d.route.filter(id => byId('locations', id) && pos[id]);
    routeLayer.clearLayers();
    if (routeOn && d.route.length > 1) L.polyline(d.route.map(id => pos[id]), { color: '#19e6d4', weight: 4, dashArray: '10 8', opacity: .9 }).addTo(routeLayer);
    if (routeOn) d.route.forEach((id, i) => L.marker(pos[id], { icon: L.divIcon({ className: '', html: `<div class="badge" style="transform:translate(10px,-38px)">${i + 1}</div>`, iconSize: [0, 0] }), interactive: false }).addTo(routeLayer));
    view.querySelector('#routeList').innerHTML = d.route.length ? d.route.map((id, i) => { const p = byId('locations', id); return `<li><span>${isHidden(p.spoiler) ? 'Lugar con spoiler' : esc(p.name)}</span> <button class="btn btn-xs" data-rup="${i}" aria-label="Subir" ${i === 0 ? 'disabled' : ''}>↑</button><button class="btn btn-xs" data-rrm="${i}" aria-label="Quitar de la ruta">✕</button></li>`; }).join('') + `<li class="tiny muted" style="list-style:none">${d.route.length} paradas · distancia no disponible (sin escala documentada)</li>` : '<li class="tiny muted" style="list-style:none">Ruta vacía.</li>';
  }
  drawRegionProgress(); drawHistory(); drawRoute();
  function selectRegion(id) {
    view.querySelector('#regionSel').value = id || '';
    const info = view.querySelector('#regionInfo');
    if (!id) { map.flyToBounds(bounds, { duration: .6 }); info.innerHTML = ''; return; }
    const r = byId('locations', id);
    map.flyToBounds(regionLayers[id].getBounds(), { padding: [20, 20], duration: .6 });
    const inR = placed.filter(p => p.region === id);
    info.innerHTML = `<div class="callout info"><div><strong>${esc(r.name)}</strong><p class="mb-0">${esc(r.places)}</p><p class="mb-0 muted">${esc(r.interest)}</p>
      <p class="tiny mb-0">${inR.length} lugares · ${inR.filter(p => d.places.visited[p.id]).length} visitados ${tags(r.tags)}</p></div></div>`;
  }
  function focusPlace(id) {
    const p = byId('locations', id); if (!p) return false;
    if (!p.region) { const li = view.querySelector(`#up-${id}`); if (li) { li.closest('li').scrollIntoView({ block: 'center' }); li.focus(); } toast('Este lugar no tiene condado confirmado: aparece en la lista «Sin ubicar».'); return true; }
    if (!active.has(p.category)) { active.add(p.category); view.querySelector(`[data-cat="${p.category}"]`).checked = true; applyFilters(); }
    map.flyTo(pos[id], 1.25, { duration: .6 });
    setTimeout(() => { if (!map.hasLayer(markers[id])) markers[id].addTo(map); markers[id].openPopup(); }, 650);
    return true;
  }

  // Eventos del panel
  view.querySelector('#catList').addEventListener('change', e => { const c = e.target.dataset.cat; if (!c) return; if (e.target.checked) active.add(c); else active.delete(c); applyFilters(); });
  view.querySelectorAll('[data-cats]').forEach(b => b.addEventListener('click', () => {
    const on = b.dataset.cats === 'all';
    MAP_CATS.forEach(c => { if (on) active.add(c.id); else active.delete(c.id); });
    view.querySelectorAll('[data-cat]').forEach(i => { i.checked = on; }); applyFilters();
  }));
  view.querySelector('#regionSel').addEventListener('change', e => selectRegion(e.target.value));
  const results = view.querySelector('#mapResults');
  view.querySelector('#mapSearch').addEventListener('input', e => {
    const q = normalize(e.target.value);
    if (!q) { results.hidden = true; return; }
    const found = all.filter(p => !isHidden(p.spoiler) && normalize(`${p.name} ${p.description} ${catOf(p.category).name}`).includes(q)).slice(0, 12);
    results.hidden = false;
    results.innerHTML = found.length ? found.map(p => `<li><a href="#/mapa/${p.id}" data-go="${p.id}"><span class="res-ico">${catOf(p.category).icon}</span><span class="res-main">${esc(p.name)}<small>${esc(byId('locations', p.region)?.name || 'Sin ubicar')}</small></span></a></li>`).join('') : '<li class="tiny muted" style="padding:8px">Sin resultados</li>';
  });
  results.addEventListener('click', e => { const a = e.target.closest('[data-go]'); if (!a) return; e.preventDefault(); history.replaceState(null, '', '#/mapa/' + a.dataset.go); focusPlace(a.dataset.go); });

  const addBtn = view.querySelector('#addMarker');
  const setAdd = on => { addMode = on; addBtn.setAttribute('aria-pressed', String(on)); addBtn.classList.toggle('is-on', on); addBtn.textContent = on ? 'Toca el mapa… (cancelar)' : '＋ Añadir marcador'; map.getContainer().style.cursor = on ? 'crosshair' : ''; };
  addBtn.addEventListener('click', () => setAdd(!addMode));
  map.on('click', async e => {
    if (!addMode) return;
    setAdd(false);
    const r = await formDialog('Nuevo marcador personal', [{ name: 'name', label: 'Nombre', required: true, placeholder: 'Ej.: Escondite con botín' }, { name: 'note', label: 'Nota (opcional)', type: 'textarea' }]);
    if (!r) return;
    d.markers.push({ id: uid('mk'), name: r.name.slice(0, 80), note: r.note.slice(0, 400), lat: e.latlng.lat, lng: e.latlng.lng, visited: false, created: new Date().toISOString() });
    commit('marker'); drawUserMarkers(); toast('Marcador guardado en tu perfil.', { type: 'success' });
  });

  view.querySelector('#myMarkers').addEventListener('click', e => {
    const b = e.target.closest('[data-mgo]'); if (!b) return;
    const mk = d.markers.find(x => x.id === b.dataset.mgo); map.flyTo([mk.lat, mk.lng], 1.25, { duration: .6 });
  });
  view.querySelector('#myMarkers').addEventListener('change', e => {
    const id = e.target.dataset.mvis; if (!id) return;
    const mk = d.markers.find(x => x.id === id); mk.visited = e.target.checked; commit('marker'); drawUserMarkers();
  });
  view.querySelector('#unplacedList').addEventListener('change', e => { const id = e.target.dataset.uvis; if (id) toggleVisited(id); });

  // Botones dentro de los popups (delegación en el contenedor del mapa)
  map.getContainer().addEventListener('click', async e => {
    const b = e.target.closest('[data-pact],[data-mact]'); if (!b) return;
    const id = b.dataset.id;
    if (b.dataset.pact === 'visit') toggleVisited(id);
    if (b.dataset.pact === 'share') copyLink('#/mapa/' + id);
    if (b.dataset.pact === 'fav') {
      if (d.places.fav[id]) delete d.places.fav[id]; else d.places.fav[id] = true;
      commit('place'); refreshPin(id); applyFilters();
    }
    if (b.dataset.pact === 'route') {
      const i = d.route.indexOf(id);
      if (i >= 0) d.route.splice(i, 1); else if (d.route.length < 25) d.route.push(id); else toast('La ruta admite 25 paradas como máximo.', { type: 'error' });
      commit('route'); drawRoute(); refreshPin(id);
    }
    if (b.dataset.pact === 'note') {
      const r = await formDialog('Nota del lugar', [{ name: 'note', label: 'Tu nota (vacía para borrarla)', type: 'textarea', value: d.places.notes[id] || '' }]);
      if (r) { const t = r.note.trim().slice(0, 400); if (t) d.places.notes[id] = t; else delete d.places.notes[id]; commit('place'); refreshPin(id); }
    }
    if (b.dataset.mact) {
      const mk = d.markers.find(x => x.id === id); if (!mk) return;
      map.closePopup();
      if (b.dataset.mact === 'visit') { mk.visited = !mk.visited; commit('marker'); drawUserMarkers(); }
      if (b.dataset.mact === 'edit') {
        const r = await formDialog('Editar marcador', [{ name: 'name', label: 'Nombre', required: true, value: mk.name }, { name: 'note', label: 'Nota', type: 'textarea', value: mk.note }]);
        if (r) { mk.name = r.name.slice(0, 80); mk.note = r.note.slice(0, 400); commit('marker'); drawUserMarkers(); }
      }
      if (b.dataset.mact === 'del' && await confirmDialog(`¿Borrar el marcador «${esc(mk.name)}»?`, { title: 'Borrar marcador', okText: 'Borrar', danger: true })) {
        d.markers.splice(d.markers.indexOf(mk), 1); commit('marker'); drawUserMarkers(); toast('Marcador borrado.');
      }
    }
  });

  // ---- Panel: estado, progreso por condado, ruta, exportar/importar ----
  view.querySelector('#stateSel').addEventListener('change', e => { stateFilter = e.target.value; applyFilters(); });
  const rp = view.querySelector('#regionProgress');
  rp.addEventListener('click', e => { const x = e.target.closest('[data-rp]'); if (x) selectRegion(x.dataset.rp); });
  rp.addEventListener('keydown', e => { const x = e.target.closest('[data-rp]'); if (x && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); selectRegion(x.dataset.rp); } });
  view.querySelector('#routeList').addEventListener('click', e => {
    const up = e.target.closest('[data-rup]'); const rm = e.target.closest('[data-rrm]');
    if (up) { const i = Number(up.dataset.rup); [d.route[i - 1], d.route[i]] = [d.route[i], d.route[i - 1]]; }
    else if (rm) { const [id] = d.route.splice(Number(rm.dataset.rrm), 1); refreshPin(id); }
    else return;
    commit('route'); drawRoute();
  });
  view.querySelector('#routeClear').addEventListener('click', async () => {
    if (!d.route.length) return;
    if (await confirmDialog('¿Vaciar la ruta planificada?', { title: 'Vaciar ruta', okText: 'Vaciar', danger: true })) { const old = d.route; d.route = []; commit('route'); drawRoute(); old.forEach(refreshPin); }
  });
  view.querySelector('#mkExport').addEventListener('click', () => {
    downloadJSON({ app: 'leonida-hub', kind: 'map', version: 1, exported: new Date().toISOString(), markers: d.markers, fav: d.places.fav, notes: d.places.notes, route: d.route }, 'leonida-hub-mapa.json');
  });
  view.querySelector('#mkImport').addEventListener('click', async () => {
    let obj; try { obj = await pickJSONFile(); } catch (e) { toast(e.message || 'No se pudo leer el archivo.', { type: 'error' }); return; }
    if (!obj) return;
    if (obj.kind !== 'map' || !Array.isArray(obj.markers)) { toast('El archivo no es una exportación del mapa de Leonida Hub.', { type: 'error' }); return; }
    const num = v => typeof v === 'number' && isFinite(v) && v > -500 && v < Math.max(W, H) + 500;
    const txt = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').slice(0, n);
    const clean = obj.markers.slice(0, 300).filter(m => m && num(m.lat) && num(m.lng)).map(m => ({ id: uid('mk'), name: txt(m.name, 80) || 'Marcador', note: txt(m.note, 400), lat: m.lat, lng: m.lng, visited: !!m.visited, created: new Date().toISOString() }));
    const ok = await confirmDialog(`Se añadirán ${clean.length} marcadores, y los favoritos, notas y ruta del archivo que correspondan a lugares existentes. Tus datos actuales se conservan.`, { title: 'Importar mapa', okText: 'Importar' });
    if (!ok) return;
    d.markers.push(...clean); if (d.markers.length > 500) d.markers.length = 500;
    const valid = id => typeof id === 'string' && !!byId('locations', id);
    if (obj.fav && typeof obj.fav === 'object') Object.keys(obj.fav).filter(valid).forEach(id => { d.places.fav[id] = true; });
    if (obj.notes && typeof obj.notes === 'object') Object.entries(obj.notes).filter(([id, t]) => valid(id) && typeof t === 'string').forEach(([id, t]) => { d.places.notes[id] = txt(t, 400); });
    if (Array.isArray(obj.route)) obj.route.filter(valid).forEach(id => { if (!d.route.includes(id) && d.route.length < 25) d.route.push(id); });
    commit('marker'); drawUserMarkers(); drawRoute(); placed.forEach(p => refreshPin(p.id)); applyFilters();
    toast('Mapa importado.', { type: 'success' });
  });

  // ---- Barra de herramientas ----
  const wrap = view.querySelector('#mapWrap');
  const tFull = view.querySelector('#tFull');
  tFull.addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else if (wrap.requestFullscreen) wrap.requestFullscreen().catch(() => toast('Tu navegador no permite la pantalla completa aquí.', { type: 'error' }));
  });
  const onFs = () => { tFull.setAttribute('aria-pressed', String(document.fullscreenElement === wrap)); setTimeout(() => map.invalidateSize(), 120); };
  document.addEventListener('fullscreenchange', onFs);
  view.querySelector('#tCluster').addEventListener('click', e => { clusterOn = !clusterOn; e.currentTarget.setAttribute('aria-pressed', String(clusterOn)); applyFilters(); });
  view.querySelector('#tRoute').addEventListener('click', e => { routeOn = !routeOn; e.currentTarget.setAttribute('aria-pressed', String(routeOn)); drawRoute(); });
  const mini = view.querySelector('#miniMap'); const vp = view.querySelector('#miniVp');
  view.querySelector('#tMini').addEventListener('click', e => { const on = mini.hidden; mini.hidden = !on; e.currentTarget.setAttribute('aria-pressed', String(on)); });
  const drawMini = () => {
    const b = map.getBounds(); const clamp = v => Math.max(0, Math.min(100, v));
    const l = clamp(b.getWest() / W * 100), r = clamp(b.getEast() / W * 100), t = clamp((H - b.getNorth()) / H * 100), bo = clamp((H - b.getSouth()) / H * 100);
    Object.assign(vp.style, { left: l + '%', top: t + '%', width: Math.max(2, r - l) + '%', height: Math.max(2, bo - t) + '%' });
  };
  map.on('moveend zoomend', drawMini);
  mini.addEventListener('click', e => { const rc = mini.getBoundingClientRect(); const x = (e.clientX - rc.left) / rc.width * W; const y = (e.clientY - rc.top) / rc.height * H; map.panTo(toLatLng(x, y)); });
  applyFilters(); drawMini();

  // El mapa necesita recalcular su tamaño si cambia el diseño
  const ro = new ResizeObserver(() => map.invalidateSize());
  ro.observe(map.getContainer());
  if (param) setTimeout(() => { if (!focusPlace(param)) toast('No existe ese lugar.', { type: 'error' }); }, 200);

  return () => { ro.disconnect(); document.removeEventListener('fullscreenchange', onFs); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); map.remove(); };
}
