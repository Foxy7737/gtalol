/**
 * encyclopedia.js — Enciclopedia avanzada.
 * Reúne todas las categorías en un único índice con fichas individuales
 * (#/ficha/categoria/id): enlaces relacionados, fuentes, fiabilidad, fecha de
 * actualización, nivel de spoiler, favoritos y navegación anterior/siguiente.
 * Las categorías que ya tienen sección propia (vehículos, armas…) enlazan a ella.
 * Todo procede de los JSON de /data: aquí no se crea información nueva.
 */
import { DB, places, byId } from './data.js';
import { P, commit } from './storage.js';
import { esc, tags, richText, sourceLinks, spoiler, isHidden, normalize, fmtDate, fmtNum, toast, shareLink } from './ui.js';
import { grantXP } from './achievements.js';
import { search, SEARCH_TYPES } from './search.js';

const sl = s => normalize(s).replace(/\s+/g, '-').slice(0, 60);
const firstClause = t => String(t).replace(/\[[^\]]+\]/g, '').split(/[:.]/)[0].trim().slice(0, 70);

/** Definición de categorías. items() devuelve fichas genéricas; page = sección propia. */
export function categories() {
  const g = DB.guide;
  return [
    { id: 'personajes', name: 'Personajes', icon: '👤', page: '#/personajes', count: () => DB.characters.filter(c => !['banda', 'organizacion'].includes(c.type)).length },
    { id: 'vehiculos', name: 'Vehículos', icon: '🚗', page: '#/vehiculos', count: () => DB.vehicles.length },
    { id: 'armas', name: 'Armas del videojuego', icon: '🎯', page: '#/armas', count: () => DB.weapons.length },
    { id: 'misiones', name: 'Misiones', icon: '🎬', page: '#/misiones', count: () => DB.missions.length },
    { id: 'trofeos', name: 'Trofeos', icon: '🏆', page: '#/trofeos', count: () => DB.trophies.length },
    { id: 'lugares', name: 'Lugares', icon: '📍', page: '#/mapa', count: () => places().length },
    { id: 'easter-eggs', name: 'Easter eggs y misterios', icon: '🗂', page: '#/secretos', count: () => DB.secrets.length },
    { id: 'organizaciones', name: 'Organizaciones y bandas', icon: '☠', items: () => DB.characters.filter(c => ['banda', 'organizacion'].includes(c.type)).map(c => ({ id: c.id, name: c.name, summary: c.bio, fields: [['Tipo', c.type === 'banda' ? 'Banda' : 'Organización'], ['Papel', c.role]], body: c.story, tags: c.tags, sources: c.sources, spoiler: c.spoiler, link: ['Ficha completa', '#/personajes/' + c.id] })) },
    { id: 'coleccionables', name: 'Coleccionables', icon: '◆', items: () => DB.collectibles.map(c => ({ id: c.id, name: c.name, summary: c.detail, fields: [['Total', `${fmtNum(c.total)} ${c.unit}`], ['Necesarios para el 100 %', c.need100 != null ? fmtNum(c.need100) : null], ['Recompensa', c.reward]], tags: c.tags, sources: c.sources, spoiler: 0, link: ['Registrar en la guía del 100 %', '#/100'] })) },
    { id: 'animales', name: 'Animales', icon: '🐾', items: () => [{ id: 'registro', name: 'Registro de fauna', summary: g.animals.intro, fields: g.animals.registry.map(r => [r.c, fmtNum(r.n) + ' entradas']), tags: ['OFICIAL', 'RESEÑAS'], sources: [] }, ...g.animals.examples.map(e => ({ id: sl(e.t), name: 'Fauna: ' + e.t, summary: e.s, fields: [], tags: ['RESEÑAS'], sources: [] }))] },
    { id: 'propiedades', name: 'Propiedades y garajes', icon: '🏠', items: () => g.properties.map(t => ({ id: sl(firstClause(t)), name: firstClause(t), summary: t, fields: [], tags: ['COMUNIDAD'], sources: [] })) },
    { id: 'negocios', name: 'Negocios y servicios', icon: '$', items: () => [...g.services.map(s => ({ id: sl(s.s), name: s.s, summary: s.for, fields: [['Locales en Leonida', fmtNum(s.n)]], tags: ['COMUNIDAD'], sources: [] })), ...g.economy.profitability.map(e => ({ id: sl(e.method), name: e.method, summary: `Botín: ${e.loot}`, fields: [['Disponible desde', e.from], ['Botín', e.loot]], tags: e.tag ? [e.tag] : ['COMUNIDAD'], sources: [], link: ['Economía', '#/economia'] }))] },
    { id: 'marcas', name: 'Marcas', icon: '™', items: () => Object.entries(g.brands).flatMap(([cat, arr]) => arr.map(b => { const name = b.split(' (')[0]; const models = (b.match(/\(([^)]+)\)/) || [])[1]; return { id: sl(name), name, summary: `${cat}${models ? ': ' + models : ''}`, fields: [['Tipo', cat], ['Modelos o productos citados', models || null]], tags: ['COMUNIDAD'], sources: [] }; })) },
    { id: 'ropa', name: 'Ropa y estilo', icon: '👕', items: () => g.services.filter(s => /ropa|zapat|peluq|tatu|belleza/i.test(s.s)).map(s => ({ id: sl(s.s), name: s.s, summary: s.for, fields: [['Locales', fmtNum(s.n)]], tags: ['COMUNIDAD'], sources: [], note: 'No hay un catálogo verificado de prendas: solo se documentan las tiendas.' })) },
    { id: 'actividades', name: 'Actividades', icon: '🎳', items: () => g.activities.map(a => ({ id: sl(a.a), name: a.a, summary: a.what, fields: [['Qué incluye', a.what], ['Recompensa', a.gives]], tags: ['COMUNIDAD'], sources: [] })) },
    { id: 'radios', name: 'Radios', icon: '📻', items: () => g.radio.map(r => ({ id: sl(r[0]), name: r[0], summary: r[1], fields: [['Género', r[1]]], tags: ['COMUNIDAD'], sources: [], note: 'Leonida Hub no reproduce música: solo describe las emisoras.' })) },
    { id: 'apps', name: 'Apps del teléfono del juego', icon: '📱', items: () => g.phoneApps.map(a => ({ id: sl(a.app), name: a.app, summary: a.use, fields: [], tags: ['COMUNIDAD'], sources: [] })) },
    { id: 'interiores', name: 'Interiores', icon: '🚪', items: () => [], empty: 'Ninguna fuente fiable publica todavía una lista de interiores accesibles. Se añadirán cuando estén documentados.' }
  ];
}
const catById = id => categories().find(c => c.id === id);
const favKey = (c, id) => `${c}:${id}`;

export function renderEncyclopedia(view) {
  const cats = categories();
  const d = P();
  view.innerHTML = `
  <div class="page-head"><div><div class="eyebrow">Wiki</div><h1>Enciclopedia de Leonida</h1>
  <p>Todas las categorías en un mismo sitio. Cada ficha indica su <strong>fiabilidad</strong>, sus <strong>fuentes</strong>, la fecha de actualización y si contiene spoilers. Nada se inventa: lo que no está documentado aparece como «Pendiente de verificar».</p></div></div>
  <div class="toolbar"><label class="sr-only" for="eq">Buscar en la enciclopedia</label><input id="eq" type="search" placeholder="Buscar en todas las fichas…" autocomplete="off"></div>
  <div id="eresults"></div>
  <div class="ency-cats stagger" id="ecats">${cats.map(c => { const nItems = c.items ? c.items().length : c.count(); return `<a class="card card-hover ency-cat" href="${c.page || '#/enciclopedia/' + c.id}" data-cat="${c.id}"><span class="ico" aria-hidden="true">${c.icon}</span><strong>${esc(c.name)}</strong><span class="tiny muted">${nItems ? fmtNum(nItems) + ' fichas' : 'Sin datos verificados'}${c.page ? ' · sección propia' : ''}</span></a>`; }).join('')}</div>
  <div id="ecat" class="mt-3"></div>
  <section class="mt-3"><h2 class="section-title">⭐ Tus favoritos</h2><div id="efavs"></div></section>`;

  const favs = Object.keys(d.favs);
  view.querySelector('#efavs').innerHTML = favs.length ? `<ul class="mini-list">${favs.map(k => { const [c, id] = k.split(':'); const cat = catById(c); const it = cat?.items?.().find(x => x.id === id); return it ? `<li><span aria-hidden="true">${cat.icon}</span><a class="grow" href="#/ficha/${c}/${id}">${esc(isHidden(it.spoiler) ? 'Ficha con spoiler' : it.name)}</a><span class="tiny muted">${esc(cat.name)}</span></li>` : ''; }).join('')}</ul>` : '<p class="muted small">Marca fichas con ☆ para tenerlas a mano.</p>';

  const showCat = id => {
    const c = catById(id); const box = view.querySelector('#ecat');
    if (!c || !c.items) { box.innerHTML = ''; return; }
    const items = c.items();
    box.innerHTML = `<div class="row-between"><h2 class="section-title mb-0">${c.icon} ${esc(c.name)} <span class="badge">${items.length}</span></h2><a class="btn btn-sm" href="#/enciclopedia">✕ Cerrar</a></div>
      ${items.length ? `<div class="grid grid-auto mt-1">${items.map(it => `<a class="card card-hover" href="#/ficha/${c.id}/${it.id}" style="color:inherit;text-decoration:none">${spoiler(it.spoiler, `<h3 class="mb-0">${esc(it.name)}</h3><p class="small muted mb-1">${esc(String(it.summary || '').replace(/\[[^\]]+\]/g, '').slice(0, 140))}</p>`)}${tags(it.tags)} ${d.favs[favKey(c.id, it.id)] ? '<span aria-label="Favorito">⭐</span>' : ''}</a>`).join('')}</div>` : `<div class="empty mt-1">${esc(c.empty || 'Sin datos.')}</div>`}`;
    box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const hashCat = location.hash.split('/')[2];
  if (hashCat) showCat(decodeURIComponent(hashCat));

  const res = view.querySelector('#eresults');
  view.querySelector('#eq').addEventListener('input', e => {
    const q = e.target.value.trim();
    if (q.length < 2) { res.innerHTML = ''; return; }
    const found = search(q, '', { limit: 15 });
    res.innerHTML = `<ul class="mini-list mb-2">${found.map(r => `<li><span aria-hidden="true">${SEARCH_TYPES[r.type].icon}</span><a class="grow" href="${r.href}">${esc(isHidden(r.spoiler, r.chapter) ? 'Resultado con spoiler' : r.title)}</a><span class="tiny muted">${SEARCH_TYPES[r.type].name}</span></li>`).join('') || '<li class="muted small">Sin resultados.</li>'}</ul>`;
  });
}

/** Ficha individual: #/ficha/categoria/id */
export function renderEntry(view, param) {
  const [cid, id] = String(param || '').split('/');
  const c = catById(cid);
  if (!c || !c.items) { view.innerHTML = `<div class="empty"><h1>Ficha no encontrada</h1><p>Puede que el enlace sea antiguo.</p><a class="btn btn-primary" href="#/enciclopedia">Ir a la enciclopedia</a></div>`; return; }
  const items = c.items();
  const i = items.findIndex(x => x.id === id);
  const it = items[i];
  if (!it) { view.innerHTML = `<div class="empty"><h1>Ficha no encontrada</h1><a class="btn btn-primary" href="#/enciclopedia/${c.id}">Ver ${esc(c.name)}</a></div>`; return; }
  const d = P();
  const key = favKey(c.id, it.id);
  const prev = items[i - 1], next = items[i + 1];
  const related = search(it.name, '', { limit: 7 }).filter(r => r.title !== it.name).slice(0, 6);
  document.title = (isHidden(it.spoiler) ? 'Ficha' : it.name) + ' · Leonida Hub';
  grantXP('ency:' + key, 2);

  view.innerHTML = `
  <nav class="tiny muted" aria-label="Ruta"><a href="#/enciclopedia">Enciclopedia</a> › <a href="#/enciclopedia/${c.id}">${esc(c.name)}</a></nav>
  <article class="mt-1">
    <div class="page-head"><div><div class="eyebrow">${c.icon} ${esc(c.name)}</div>
      <h1>${spoiler(it.spoiler, esc(it.name), 'Nombre con spoiler')}</h1>
      <div class="meta-row"><span>${tags(it.tags)}</span><span>Actualizado: ${fmtDate(DB.meta.lastUpdate)}</span><span>Spoiler: ${['ninguno', 'leve', 'importante'][it.spoiler || 0]}</span></div></div>
      <div class="row"><button class="btn btn-sm" id="fav" aria-pressed="${!!d.favs[key]}">${d.favs[key] ? '⭐ En favoritos' : '☆ Favorito'}</button><button class="btn btn-sm" id="share">🔗 Compartir</button></div></div>
    <div class="grid grid-2">
      <div class="card">${spoiler(it.spoiler, `<p>${richText(it.summary || '')}</p>
        ${it.fields.length ? `<div class="table-wrap"><table><tbody>${it.fields.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${v == null || v === '' ? '<span class="pending">Pendiente de verificar</span>' : richText(String(v))}</td></tr>`).join('')}</tbody></table></div>` : ''}
        ${it.body ? `<h3 class="mt-2">Historia</h3><p>${richText(it.body)}</p>` : ''}
        ${it.note ? `<div class="callout info mt-1"><span class="callout-ico">ℹ</span><p>${esc(it.note)}</p></div>` : ''}`)}
        ${it.link ? `<a class="btn btn-primary mt-1" href="${it.link[1]}">${esc(it.link[0])}</a>` : ''}
        <p class="mt-2">${sourceLinks(it.sources)}</p></div>
      <aside class="card"><h2>Relacionado</h2>${related.length ? `<ul class="mini-list">${related.map(r => `<li><span aria-hidden="true">${SEARCH_TYPES[r.type].icon}</span><a class="grow" href="${r.href}">${esc(isHidden(r.spoiler, r.chapter) ? 'Resultado con spoiler' : r.title)}</a></li>`).join('')}</ul>` : '<p class="muted small">Sin fichas relacionadas.</p>'}
        <h3 class="mt-2">Más en ${esc(c.name)}</h3><ul class="mini-list">${items.filter(x => x !== it).slice(0, 5).map(x => `<li><a class="grow" href="#/ficha/${c.id}/${x.id}">${esc(isHidden(x.spoiler) ? 'Ficha con spoiler' : x.name)}</a></li>`).join('')}</ul></aside>
    </div>
    <nav class="entry-nav" aria-label="Fichas anteriores y siguientes">
      ${prev ? `<a class="btn" href="#/ficha/${c.id}/${prev.id}">← ${esc(isHidden(prev.spoiler) ? 'Anterior' : prev.name)}</a>` : '<span></span>'}
      ${next ? `<a class="btn" href="#/ficha/${c.id}/${next.id}">${esc(isHidden(next.spoiler) ? 'Siguiente' : next.name)} →</a>` : ''}
    </nav>
  </article>`;
  view.querySelector('#fav').addEventListener('click', e => {
    if (d.favs[key]) delete d.favs[key]; else d.favs[key] = new Date().toISOString();
    commit('fav'); e.currentTarget.setAttribute('aria-pressed', String(!!d.favs[key])); e.currentTarget.textContent = d.favs[key] ? '⭐ En favoritos' : '☆ Favorito';
    toast(d.favs[key] ? 'Añadida a favoritos.' : 'Quitada de favoritos.', { duration: 1400 });
  });
  view.querySelector('#share').addEventListener('click', () => shareLink(location.href, it.name));
}
