/**
 * search.js — Buscador global 2.0 (Ctrl+K o «/»).
 * - Índice invertido por prefijos para buscar rápido en todas las fichas.
 * - Tolera erratas (Damerau-Levenshtein) y entiende sinónimos (coche = vehículo…).
 * - Filtros por categoría y por fiabilidad, historial local, sugerencias,
 *   autocompletado, resultado destacado y navegación con teclado.
 * - Respeta los spoilers: los resultados bloqueados se muestran enmascarados
 *   (sin título ni descripción) también en sugerencias y autocompletado.
 */
import { DB, places } from './data.js';
import { P, commit, settings, saveSettings } from './storage.js';
import { esc, normalize, isHidden, closeModal, tags as tagsHTML } from './ui.js';

export const SEARCH_TYPES = {
  vehicle: { name: 'Vehículos', icon: '🚗' }, weapon: { name: 'Armas', icon: '🎯' }, mission: { name: 'Misiones', icon: '🎬' },
  character: { name: 'Personajes', icon: '👤' }, trophy: { name: 'Trofeos', icon: '🏆' }, place: { name: 'Lugares', icon: '📍' },
  collectible: { name: 'Coleccionables', icon: '◆' }, secret: { name: 'Expedientes', icon: '🗂' }, business: { name: 'Negocios', icon: '$' },
  ency: { name: 'Enciclopedia', icon: '📖' }, news: { name: 'Noticias', icon: '📰' }, tip: { name: 'Consejos', icon: '💡' }
};
const RELIABILITY = [['', 'Cualquier fiabilidad'], ['OFICIAL', 'Oficial'], ['RESEÑAS', 'Prensa'], ['COMUNIDAD', 'Comunidad'], ['SIN CONFIRMAR', 'Sin confirmar']];

/** Sinónimos (en ambos sentidos). Todo normalizado sin tildes. */
const SYN_GROUPS = [
  ['coche', 'carro', 'auto', 'vehiculo', 'vehiculos', 'coches'], ['moto', 'motocicleta', 'motos'], ['barco', 'lancha', 'yate', 'bote'],
  ['avion', 'aeroplano', 'avioneta', 'aereo'], ['arma', 'armas', 'pistola', 'fusil', 'rifle'], ['mision', 'misiones', 'encargo', 'trabajo'],
  ['trofeo', 'trofeos', 'logro', 'logros', 'platino'], ['lugar', 'sitio', 'zona', 'ubicacion', 'localizacion'], ['dinero', 'pasta', 'plata', 'pasta'],
  ['secreto', 'secretos', 'easter', 'misterio', 'huevo'], ['personaje', 'personajes', 'protagonista'], ['tienda', 'comercio', 'negocio'],
  ['coleccionable', 'coleccionables', 'objeto', 'objetos'], ['robo', 'golpe', 'atraco', 'heist'], ['policia', 'heat', 'busca'],
  ['garaje', 'garajes', 'parking'], ['radio', 'emisora', 'emisoras', 'musica'], ['animal', 'animales', 'fauna']
];
const SYN = {};
SYN_GROUPS.forEach(g => g.forEach(w => { SYN[w] = [...new Set([...(SYN[w] || []), ...g.filter(x => x !== w)])]; }));

let index = null;
let prefixMap = null; // prefijo de 3 letras -> Set de posiciones del índice
/** Construye (o reconstruye tras editar datos) el índice de búsqueda. */
export function buildIndex() {
  const g = DB.guide;
  const out = [];
  const add = (type, id, title, sub, href, extra = '', spoilerLvl = 0, tagList = [], chapter = null) => {
    const full = normalize(`${title} ${sub} ${extra}`);
    out.push({ type, id, title, sub, href, spoiler: spoilerLvl || 0, chapter, tags: tagList || [], words: [...new Set(full.split(/\s+/).filter(Boolean))], full, ntitle: normalize(title) });
  };
  DB.vehicles.forEach(v => add('vehicle', v.id, v.name, `${v.category}${v.manufacturer ? ' · ' + v.manufacturer : ''}`, `#/vehiculos/${v.id}`, `${v.location || ''} ${v.notes || ''}`, v.spoiler, v.tags));
  DB.weapons.forEach(w => add('weapon', w.id, w.name, w.category + (w.unique ? ' · ' + w.unique : ''), `#/armas/${w.id}`, w.location || '', 0, w.tags));
  DB.missions.forEach(m => add('mission', m.id, m.name, `Capítulo ${m.chapter} · misión ${m.order}`, `#/misiones/${m.id}`, m.note || '', m.spoiler, m.tags, m.chapter));
  DB.characters.forEach(c => add('character', c.id, c.name, c.role || c.type, `#/personajes/${c.id}`, `${c.bio || ''} ${c.voice || ''}`, c.spoiler, c.tags));
  DB.trophies.forEach(t => add('trophy', t.id, t.name, t.description, `#/trofeos`, t.guide || '', Math.max(t.spoiler, t.hidden ? 1 : 0), t.tags));
  DB.locations.filter(l => l.kind === 'region').forEach(r => add('place', r.id, r.name, 'Condado · ' + r.places, '#/mapa', r.interest, 0, r.tags));
  places().forEach(p => add(p.category === 'negocios' ? 'business' : 'place', p.id, p.name, p.description, `#/mapa/${p.id}`, p.category, p.spoiler, p.tags));
  DB.collectibles.forEach(c => add('collectible', c.id, c.name, `${c.total} ${c.unit} · ${c.detail}`, `#/ficha/coleccionables/${c.id}`, c.reward, 0, c.tags));
  DB.secrets.forEach(s => add('secret', s.id, s.name, s.where || s.type, `#/secretos/${s.id}`, s.description, s.spoiler, s.tags));
  DB.news.forEach(n => add('news', n.id, n.title, n.date, '#/noticias', n.summary, n.spoiler || 0, n.tags));
  (g.radio || []).forEach(r => add('ency', 'radio-' + normalize(r[0]).replace(/\s+/g, '-'), r[0], 'Emisora · ' + r[1], '#/ficha/radios/' + normalize(r[0]).replace(/\s+/g, '-'), '', 0, ['COMUNIDAD']));
  Object.entries(g.brands || {}).forEach(([cat, arr]) => arr.forEach(b => { const name = b.split(' (')[0]; add('ency', 'marca-' + normalize(name).replace(/\s+/g, '-'), name, `Marca · ${cat}`, '#/ficha/marcas/' + normalize(name).replace(/\s+/g, '-'), b, 0, ['COMUNIDAD']); }));
  (g.activities || []).forEach(a => add('ency', 'act-' + normalize(a.a).replace(/\s+/g, '-'), a.a, 'Actividad · ' + a.what, '#/ficha/actividades/' + normalize(a.a).replace(/\s+/g, '-'), a.gives, 0, ['COMUNIDAD']));
  g.economy.profitability.forEach(e => add('business', '', e.method, `Desde ${e.from} · botín ${e.loot}`, '#/economia'));
  g.quickTips.forEach(t => add('tip', '', t.t, t.d, '#/guia'));
  g.faq.forEach(f => add('tip', '', f.q, f.a, '#/guia'));
  g.tips30.forEach((t, i) => add('tip', '', `Consejo ${i + 1}`, t, '#/guia'));
  index = out;
  // Índice de prefijos: reduce el número de entradas a puntuar en cada tecla
  prefixMap = new Map();
  out.forEach((e, i) => e.words.forEach(w => { const k = w.slice(0, 3); if (!prefixMap.has(k)) prefixMap.set(k, new Set()); prefixMap.get(k).add(i); }));
  return out;
}

/** Distancia de edición (con transposiciones: «trhax» ≈ «thrax») y corte temprano. */
function lev(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2 = null;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]; let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], prev2[j - 2] + 1);
      best = Math.min(best, cur[j]);
    }
    if (best > max) return max + 1;
    prev2 = prev; prev = cur;
  }
  return prev[b.length];
}

function termScore(e, t) {
  let best = 0;
  for (const w of e.words) {
    if (w === t) return 12;
    if (w.startsWith(t)) best = Math.max(best, 9);
    else if (t.length >= 3 && w.includes(t)) best = Math.max(best, 5);
    else if (t.length >= 4) { const max = t.length >= 7 ? 2 : 1; if (lev(t, w.slice(0, t.length + max), max) <= max) best = Math.max(best, 4); }
  }
  return best;
}
/** Puntúa una entrada frente a la consulta. 0 = no coincide. */
function score(e, terms, qn) {
  let s = 0;
  if (e.ntitle === qn) s += 100; else if (e.ntitle.startsWith(qn)) s += 60; else if (e.ntitle.includes(qn)) s += 40; else if (e.full.includes(qn)) s += 15;
  for (const t of terms) {
    // Cada término (o alguno de sus sinónimos) debe aparecer de alguna forma
    let best = termScore(e, t);
    if (best < 12 && SYN[t]) for (const v of SYN[t]) best = Math.max(best, termScore(e, v) - 1);
    if (best <= 0) return 0;
    s += best;
  }
  return s;
}

/** Busca. opts: { type, tag, limit } */
export function search(q, type = '', { tag = '', limit = 40 } = {}) {
  if (!index) buildIndex();
  const qn = normalize(q); if (!qn) return [];
  const terms = qn.split(/\s+/).filter(Boolean);
  // Candidatos: si todas las palabras son cortas o hay erratas, se recorre todo (sigue siendo rápido)
  let pool = index;
  const first = terms.find(t => t.length >= 3);
  if (first && prefixMap) {
    const keys = [first, ...(SYN[first] || [])].map(t => t.slice(0, 3));
    const cand = new Set(); keys.forEach(k => (prefixMap.get(k) || []).forEach(i => cand.add(i)));
    if (cand.size >= 3) pool = [...cand].map(i => index[i]);
  }
  const run = list => list.filter(e => (!type || e.type === type) && (!tag || e.tags.includes(tag))).map(e => ({ e, s: score(e, terms, qn) })).filter(x => x.s > 0);
  let res = run(pool);
  if (pool !== index && res.length < 5) res = run(index);
  return res.sort((a, b) => b.s - a.s || a.e.title.localeCompare(b.e.title, 'es')).slice(0, limit).map(x => x.e);
}

/** «¿Quisiste decir…?»: título visible más parecido a la consulta. */
function didYouMean(q) {
  const qn = normalize(q); if (qn.length < 3) return null;
  let best = null, bd = 3;
  for (const e of index) {
    if (isHidden(e.spoiler, e.chapter)) continue;
    const d = lev(qn, e.ntitle.slice(0, qn.length + 2), 2);
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}

function highlight(text, q) {
  const safe = esc(text);
  const terms = normalize(q).split(/\s+/).filter(t => t.length > 1);
  if (!terms.length) return safe;
  const plain = text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  if (plain.length !== text.length) return safe;
  const marks = new Array(text.length).fill(false);
  terms.forEach(t => { let i = plain.indexOf(t); while (i >= 0) { for (let k = i; k < i + t.length; k++) marks[k] = true; i = plain.indexOf(t, i + t.length); } });
  let out = '', open = false;
  for (let i = 0; i < text.length; i++) {
    if (marks[i] && !open) { out += '<mark>'; open = true; }
    if (!marks[i] && open) { out += '</mark>'; open = false; }
    out += esc(text[i]);
  }
  return out + (open ? '</mark>' : '');
}

let activeType = '';
let activeTag = '';
let sel = -1;
let countedQuery = '';

export function openSearch(initial = '') {
  const modal = document.getElementById('searchModal');
  const input = document.getElementById('searchInput');
  modal.hidden = false;
  document.body.style.overflow = 'hidden';
  input.value = initial; draw();
  setTimeout(() => input.focus(), 20);
}

function draw() {
  const input = document.getElementById('searchInput');
  const list = document.getElementById('searchResults');
  const sugg = document.getElementById('searchSuggest');
  const q = input.value.trim();
  sel = -1;
  input.removeAttribute('aria-activedescendant');
  if (!q) {
    sugg.innerHTML = '';
    const hist = (settings.searchHistory || []).slice(0, 8);
    list.innerHTML = (hist.length ? `<li class="search-group"><span class="tiny muted">Búsquedas recientes</span> <button class="btn btn-xs" type="button" data-clear-hist>Borrar historial</button></li>` + hist.map((h, i) => `<li role="option" id="sr-${i}" aria-selected="false"><a href="#" data-hist="${esc(h)}"><span class="res-ico" aria-hidden="true">🕘</span><span class="res-main">${esc(h)}</span></a></li>`).join('') : '')
      + `<li class="search-hint tiny muted" style="padding:10px">Prueba con «Thrax», «coche más rápido», «pecios», «platino» o «Vice Beach». Admite erratas y sinónimos.</li>`;
    return;
  }
  const res = search(q, activeType, { tag: activeTag });
  // Autocompletado: títulos visibles que empiezan por lo escrito
  const qn = normalize(q);
  const completions = [...new Set(res.filter(r => !isHidden(r.spoiler, r.chapter) && r.ntitle.startsWith(qn) && r.ntitle !== qn).map(r => r.title))].slice(0, 4);
  sugg.innerHTML = completions.map(t => `<button class="chip" type="button" data-complete="${esc(t)}">↳ ${esc(t)}</button>`).join('');
  if (!res.length) {
    const dym = didYouMean(q);
    list.innerHTML = `<li class="tiny muted" style="padding:10px">Sin resultados para «${esc(q)}».${dym ? ` ¿Quisiste decir <button class="btn btn-xs" type="button" data-complete="${esc(dym.title)}">${esc(dym.title)}</button>?` : ''}${activeTag || activeType ? ' Prueba a quitar filtros.' : ''} También puedes <a href="#/asistente">preguntar a Leonida AI</a>.</li>`;
    return;
  }
  list.innerHTML = res.map((r, i) => {
    const hidden = isHidden(r.spoiler, r.chapter);
    const t = SEARCH_TYPES[r.type];
    const featured = i === 0 && !hidden;
    return `<li role="option" id="sr-${i}" aria-selected="false" class="${featured ? 'featured' : ''}"><a href="${r.href}" data-i="${i}"><span class="res-ico" aria-hidden="true">${t.icon}</span>
      <span class="res-main">${hidden ? '<em>Resultado con spoiler</em>' : highlight(r.title, q)}<small>${t.name}${hidden ? ' · cambia el nivel de spoilers para verlo' : ' · ' + esc(featured ? r.sub : r.sub.slice(0, 110))}</small>${featured && r.tags.length ? `<span>${tagsHTML(r.tags)}</span>` : ''}</span></a></li>`;
  }).join('');
}

function move(dir) {
  const items = [...document.querySelectorAll('#searchResults li[role="option"]')];
  if (!items.length) return;
  sel = (sel + dir + items.length) % items.length;
  items.forEach((li, i) => li.setAttribute('aria-selected', String(i === sel)));
  items[sel].scrollIntoView({ block: 'nearest' });
  document.getElementById('searchInput').setAttribute('aria-activedescendant', items[sel].id);
}

function remember(q) {
  q = q.trim(); if (q.length < 2) return;
  const h = [q, ...(settings.searchHistory || []).filter(x => x.toLowerCase() !== q.toLowerCase())].slice(0, 10);
  saveSettings({ searchHistory: h });
}
function countSearch() {
  const q = document.getElementById('searchInput').value.trim();
  if (q.length < 2 || q === countedQuery) return;
  countedQuery = q;
  P().stats.searches = (P().stats.searches || 0) + 1; commit('search');
}

export function initSearch() {
  const input = document.getElementById('searchInput');
  const filters = document.getElementById('searchFilters');
  filters.innerHTML = `<button class="chip" type="button" data-st="" aria-pressed="true">Todo</button>` + Object.entries(SEARCH_TYPES).map(([k, t]) => `<button class="chip" type="button" data-st="${k}" aria-pressed="false">${t.icon} ${t.name}</button>`).join('');
  filters.insertAdjacentHTML('afterend', `<div class="row" style="gap:8px;margin:6px 0"><label class="sr-only" for="searchTag">Fiabilidad</label><select id="searchTag" style="max-width:220px">${RELIABILITY.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select><div id="searchSuggest" class="chips" aria-label="Sugerencias"></div></div>`);
  filters.addEventListener('click', e => {
    const b = e.target.closest('[data-st]'); if (!b) return;
    activeType = b.dataset.st;
    filters.querySelectorAll('[data-st]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    draw(); input.focus();
  });
  document.getElementById('searchTag').addEventListener('change', e => { activeTag = e.target.value; draw(); input.focus(); });
  document.getElementById('searchSuggest').addEventListener('click', e => { const b = e.target.closest('[data-complete]'); if (!b) return; input.value = b.dataset.complete; draw(); input.focus(); });
  let t = null;
  input.addEventListener('input', () => { draw(); clearTimeout(t); t = setTimeout(countSearch, 1200); });
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Tab' && !e.shiftKey) { const c = document.querySelector('#searchSuggest [data-complete]'); if (c && input.value.trim()) { e.preventDefault(); input.value = c.dataset.complete; draw(); } }
    else if (e.key === 'Enter') {
      const a = document.querySelector(`#searchResults li[aria-selected="true"] a`) || document.querySelector('#searchResults a');
      if (!a) return;
      e.preventDefault();
      if (a.dataset.hist) { input.value = a.dataset.hist; draw(); return; }
      countSearch(); remember(input.value); closeModal(); location.hash = a.getAttribute('href');
    }
  });
  document.getElementById('searchResults').addEventListener('click', e => {
    if (e.target.closest('[data-clear-hist]')) { saveSettings({ searchHistory: [] }); draw(); input.focus(); return; }
    if (e.target.closest('[data-complete]')) { input.value = e.target.closest('[data-complete]').dataset.complete; draw(); input.focus(); return; }
    const a = e.target.closest('a'); if (!a) return;
    if (a.dataset.hist) { e.preventDefault(); input.value = a.dataset.hist; draw(); input.focus(); return; }
    countSearch(); remember(input.value); closeModal();
  });

  document.addEventListener('keydown', e => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearch(); }
    else if (e.key === '/' && !typing) { e.preventDefault(); openSearch(); }
    else if (e.key === 'Escape') { if (!document.getElementById('searchModal').hidden || !document.getElementById('modal').hidden) closeModal(); }
  });
}
