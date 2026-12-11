/**
 * museum.js — Museo GTA: línea temporal interactiva de la saga.
 * Los datos viven en data/museum.json (solo hechos históricos contrastados,
 * cada uno con su etiqueta y fuentes). El motor de GTA VI queda «Pendiente de
 * verificar» hasta que haya una fuente fiable.
 */
import { DB } from './data.js';
import { esc, tag, tags, richText, sourceLinks } from './ui.js';

let cache = null;
async function loadMuseum() {
  if (cache) return cache;
  const r = await fetch('data/museum.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error('No se pudo cargar el museo (' + r.status + ')');
  cache = await r.json();
  return cache;
}

const TYPES = { principal: 'Juego principal', expansion: 'Expansión', portatil: 'Portátil', online: 'Online' };

export async function renderMuseum(view) {
  import('./achievements.js').then(m => m.grantXP('museum:visit', 10, 'Primera visita al Museo GTA')).catch(() => {});
  view.innerHTML = '<div class="page-head"><div><div class="eyebrow">Enciclopedia</div><h1>Museo GTA</h1><p>Cargando la colección…</p></div></div>';
  let M;
  try { M = await loadMuseum(); } catch (e) {
    view.innerHTML = `<div class="callout warn"><div><strong>No se pudo abrir el museo.</strong> ${esc(e.message)}. Comprueba la conexión y recarga.</div></div>`;
    return;
  }
  const state = { era: '', type: '', q: '' };
  view.innerHTML = `
  <div class="page-head"><div><div class="eyebrow">Enciclopedia</div><h1>Museo GTA</h1>
    <p>${esc(M.intro)}</p></div></div>
  <div id="musRoot">
    <div class="card stack">
      <div class="chips" id="musEras" role="group" aria-label="Filtrar por era">
        <button class="chip" type="button" data-era="" aria-pressed="true">Todas las eras</button>
        ${M.eras.map(e => `<button class="chip" type="button" data-era="${esc(e.id)}" aria-pressed="false">${esc(e.name)} <span class="tiny muted">${esc(e.years)}</span></button>`).join('')}
      </div>
      <div class="row" style="flex-wrap:wrap;gap:10px">
        <label class="field" for="musType" style="min-width:180px">Tipo<select id="musType"><option value="">Todos</option>${Object.entries(TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
        <label class="field" for="musQ" style="flex:1;min-width:200px">Buscar en la colección<input id="musQ" type="search" placeholder="Ciudad, protagonista, plataforma…"></label>
      </div>
      <div id="musEraInfo"></div>
    </div>
    <div class="museum-hall"><div class="museum-line" id="musLine"></div></div>

    <section class="section"><h2 class="section-title">Evolución de las mecánicas</h2>
      <div class="grid grid-2">${M.mechanics.map(m => `<article class="card"><h3>${esc(m.t)} ${tag(m.tag)}</h3><p class="mb-0">${esc(m.d)}</p></article>`).join('')}</div></section>

    ${Array.isArray(DB.guide.comparison) && DB.guide.comparison.length ? `<section class="section"><h2 class="section-title">GTA V frente a GTA VI</h2>
      <div class="table-wrap card"><table class="table"><thead><tr><th scope="col">Aspecto</th><th scope="col">GTA V</th><th scope="col">GTA VI</th></tr></thead>
      <tbody>${DB.guide.comparison.map(r => `<tr><th scope="row">${esc(r[0])}</th><td>${richText(r[1])}</td><td>${richText(r[2])}</td></tr>`).join('')}</tbody></table></div></section>` : ''}

    <section class="section"><h2 class="section-title">Curiosidades del museo</h2>
      <div class="grid grid-2">${M.trivia.map(t => `<div class="plaque"><p class="mb-0">${esc(t.t)} ${tag(t.tag)}</p></div>`).join('')}</div></section>

    <section class="section"><h2 class="section-title">Plataformas de estreno</h2><div id="musPlat" class="card"></div></section>
    <p class="tiny muted">Leonida Hub es una web no oficial. Fuentes: ${sourceLinks(['rs-games', 'wiki-gta'])}</p>
  </div>`;

  const root = view.querySelector('#musRoot');
  const line = root.querySelector('#musLine');

  const draw = () => {
    const q = state.q.trim().toLowerCase();
    const list = M.games.filter(g => (!state.era || g.era === state.era) && (!state.type || g.type === state.type) &&
      (!q || [g.title, g.city, g.protagonists, g.platforms, g.note, String(g.year)].join(' ').toLowerCase().includes(q)));
    const era = M.eras.find(e => e.id === state.era);
    root.querySelector('#musEraInfo').innerHTML = era ? `<div class="plaque"><strong>${esc(era.name)} (${esc(era.years)})</strong> · Motor: ${era.engine === 'Pendiente de verificar' ? '<em class="muted">Pendiente de verificar</em>' : esc(era.engine)}<br>${esc(era.desc)}</div>` : '';
    line.innerHTML = list.length ? list.map(g => `
      <article class="exhibit card" id="ex-${esc(g.id)}">
        <div class="row-between" style="flex-wrap:wrap;gap:8px"><span class="year">${g.year}</span><span class="badge">${esc(TYPES[g.type] || g.type)}</span></div>
        <h3 class="mb-0">${esc(g.title)}</h3>
        <dl class="mt-1" style="display:grid;grid-template-columns:auto 1fr;gap:4px 12px;margin:8px 0">
          <dt class="muted small">Ciudad</dt><dd class="mb-0">${esc(g.city)}</dd>
          <dt class="muted small">Protagonista</dt><dd class="mb-0">${esc(g.protagonists)}</dd>
          <dt class="muted small">Plataformas</dt><dd class="mb-0">${esc(g.platforms)}</dd>
          <dt class="muted small">Era</dt><dd class="mb-0">${esc((M.eras.find(e => e.id === g.era) || {}).name || '')}</dd>
        </dl>
        <p class="small">${esc(g.note)}</p>
        <div class="row-between" style="flex-wrap:wrap;gap:6px">${tags(g.tags)}<span class="tiny muted">${sourceLinks(g.sources)}</span></div>
      </article>`).join('') : '<p class="muted">Ninguna pieza coincide con los filtros.</p>';
  };

  // Plataformas: cuenta juegos por plataforma de estreno mencionada (texto, sin inventar cifras)
  const PLAT = [['PC', /\bPC\b/], ['PlayStation', /PlayStation(?!\s?\d)/], ['PlayStation 2', /PlayStation 2/], ['PSP', /\bPSP\b/], ['Game Boy Advance', /Game Boy Advance/], ['Nintendo DS', /Nintendo DS/], ['PlayStation 3', /PlayStation 3|\bPS3\b/], ['Xbox 360', /Xbox 360/], ['PlayStation 5', /PlayStation 5/], ['Xbox Series X|S', /Xbox Series/]];
  root.querySelector('#musPlat').innerHTML = `<ul class="checklist">${PLAT.map(([p, re]) => {
    const gs = M.games.filter(g => g.type !== 'online' && re.test(g.platforms.split(/;|\(después/)[0]));
    return gs.length ? `<li><span class="cl-text"><strong>${esc(p)}</strong>: ${gs.map(g => esc(g.title.replace('Grand Theft Auto', 'GTA')) + ' (' + g.year + ')').join(', ')}</span></li>` : '';
  }).join('')}</ul><p class="tiny muted mb-0">Solo plataformas de estreno; muchos juegos se adaptaron después a otros sistemas.</p>`;

  root.querySelector('#musEras').addEventListener('click', e => {
    const b = e.target.closest('[data-era]'); if (!b) return;
    state.era = b.dataset.era;
    root.querySelectorAll('[data-era]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    draw();
  });
  root.querySelector('#musType').addEventListener('change', e => { state.type = e.target.value; draw(); });
  root.querySelector('#musQ').addEventListener('input', e => { state.q = e.target.value; draw(); });
  draw();
}

/** Para el quiz: devuelve los datos del museo (o null si no cargan). */
export async function museumData() { try { return await loadMuseum(); } catch { return null; } }
