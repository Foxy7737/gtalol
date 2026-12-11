/**
 * visit.js — Visit Leonida: guía turística de fan.
 * - Usa SOLO lugares de data/locations.json (los mismos del mapa). No se inventan sitios.
 * - Pasaporte digital: cada lugar que marcas como visitado (aquí o en el mapa) es un sello.
 *   Comparte el mismo registro que el mapa (places.visited), así no se duplica el progreso.
 * - Itinerarios personales: listas ordenadas de lugares documentados.
 */
import { DB, places, regions } from './data.js';
import { P, commit } from './storage.js';
import { esc, fmtDate, uid, formDialog, confirmDialog, isHidden, tags, bar, pct, toast } from './ui.js';
import { grantXP, logActivity, checkAchievements } from './achievements.js';

const CAT = { turisticos: ['🏖', 'Lugares emblemáticos'], eventos: ['🎉', 'Eventos'], animales: ['🐾', 'Naturaleza y fauna'], aeropuertos: ['✈', 'Aeropuertos'], garajes: ['🅿', 'Garajes'] };
const TOURIST = Object.keys(CAT);
let visitRegion = '';

export function renderVisit(view) {
  const d = P();
  const visited = d.places.visited || {};
  if (!d.visit) d.visit = { itineraries: [] };
  const regs = regions();
  const all = places().filter(p => TOURIST.includes(p.category));
  const shown = all.filter(p => !visitRegion || p.region === visitRegion);
  const stamps = all.filter(p => visited[p.id]);
  view.innerHTML = `
  <div class="page-head"><div><div class="eyebrow">Explorar · guía de fan</div><h1>Visit Leonida</h1>
    <p>Regiones, playas, naturaleza y lugares emblemáticos documentados. Sella tu pasaporte al visitarlos en el juego y prepara itinerarios. No es una guía oficial.</p></div>
    <a class="btn" href="#/mapa">◎ Ver en el mapa</a></div>
  <section class="card passport mb-2" aria-labelledby="ppTitle">
    <div class="row-between"><h2 id="ppTitle" class="mb-0">🛂 Pasaporte de Leonida</h2><span class="small">${stamps.length} de ${all.length} sellos</span></div>
    ${bar(pct(stamps.length, all.length), '', 'Sellos del pasaporte')}
    <ul class="pp-stamps mt-2">${all.map(p => {
      const hid = isHidden(p.spoiler);
      return `<li class="pp-stamp ${visited[p.id] ? 'on' : ''}" title="${hid ? 'Lugar con spoiler' : esc(p.name)}"><span aria-hidden="true">${(CAT[p.category] || ['📍'])[0]}</span><small>${hid ? '???' : esc(p.name)}</small>${visited[p.id] ? `<time class="tiny">${fmtDate(visited[p.id], { day: 'numeric', month: 'short' })}</time>` : ''}</li>`;
    }).join('')}</ul>
  </section>
  <div class="grid grid-2-1">
    <div class="stack">
      <div class="chips" role="group" aria-label="Filtrar por condado"><button class="chip" type="button" data-r="" aria-pressed="${!visitRegion}">Todo Leonida</button>${regs.map(r => `<button class="chip" type="button" data-r="${r.id}" aria-pressed="${visitRegion === r.id}">${esc(r.name)}</button>`).join('')}</div>
      ${visitRegion ? (() => { const r = regs.find(x => x.id === visitRegion); return r ? `<div class="card"><h2>${esc(r.name)}</h2><p class="small mb-1"><strong>Zonas:</strong> ${esc(r.places)}</p><p class="small mb-0"><strong>Interés:</strong> ${esc(r.interest)}</p>${tags(r.tags)}</div>` : ''; })() : ''}
      <ul class="visit-list" id="vList">${shown.map(p => {
        const hid = isHidden(p.spoiler); const r = regs.find(x => x.id === p.region);
        return `<li class="card visit-item"><div class="row-between"><div><span class="tiny muted">${(CAT[p.category] || ['📍', ''])[0]} ${esc((CAT[p.category] || ['', 'Lugar'])[1])}${r ? ' · ' + esc(r.name) : ''}</span>
          <h3 class="mb-0">${hid ? 'Lugar con spoiler' : esc(p.name)}</h3></div>
          <button class="btn btn-sm ${visited[p.id] ? 'btn-primary' : ''}" type="button" data-stamp="${p.id}" aria-pressed="${!!visited[p.id]}">${visited[p.id] ? '✓ Sellado' : 'Sellar'}</button></div>
          ${hid ? '<p class="small muted mb-0">Cambia el nivel de spoilers para verlo.</p>' : `<p class="small mb-1">${esc(p.description)}</p>${tags(p.tags)}`}
          <div class="row mt-1"><a class="btn btn-xs" href="#/mapa/${p.id}">Ver en el mapa</a><button class="btn btn-xs" type="button" data-addit="${p.id}">+ Itinerario</button></div></li>`;
      }).join('') || '<li class="muted small">No hay lugares turísticos documentados en este condado.</li>'}</ul>
    </div>
    <div class="stack">
      <div class="card stack"><div class="row-between"><h2 class="mb-0">Mis itinerarios</h2><button class="btn btn-sm" type="button" id="itNew">+ Nuevo</button></div>
        <div id="itList">${d.visit.itineraries.map(it => `<div class="itinerary"><div class="row-between"><strong>${esc(it.name)}</strong><span class="row"><button class="icon-btn" type="button" data-itdel="${it.id}" aria-label="Borrar itinerario ${esc(it.name)}">✕</button></span></div>
          <ol class="small">${it.stops.map((s, i) => { const p = all.find(x => x.id === s); return p ? `<li class="row-between"><span>${visited[s] ? '✓ ' : ''}${isHidden(p.spoiler) ? 'Lugar con spoiler' : esc(p.name)}</span><span class="row"><button class="icon-btn" type="button" data-up="${it.id}:${i}" aria-label="Subir parada" ${i ? '' : 'disabled'}>↑</button><button class="icon-btn" type="button" data-rm="${it.id}:${i}" aria-label="Quitar parada">✕</button></span></li>` : ''; }).join('') || '<li class="muted">Sin paradas: usa «+ Itinerario» en un lugar.</li>'}</ol>
          ${it.stops.length ? `<p class="tiny muted mb-0">${it.stops.filter(s => visited[s]).length}/${it.stops.length} paradas selladas</p>` : ''}</div>`).join('') || '<p class="small muted mb-0">Crea un itinerario y añade lugares, por ejemplo «Ruta de playas».</p>'}</div>
      </div>
      <div class="card"><h2>Postales y fotos</h2><p class="small">Sube tus capturas del juego a <a href="#/snapmatic">Snapmatic</a> y conviértelas en postales.</p></div>
    </div>
  </div>`;

  const rerender = () => renderVisit(view);
  view.querySelector('[aria-label="Filtrar por condado"]').addEventListener('click', e => { const b = e.target.closest('[data-r]'); if (b) { visitRegion = b.dataset.r; rerender(); } });
  view.querySelector('#vList').addEventListener('click', async e => {
    const st = e.target.closest('[data-stamp]');
    if (st) {
      const id = st.dataset.stamp; const p = all.find(x => x.id === id);
      if (visited[id]) delete d.places.visited[id];
      else { d.places.visited[id] = new Date().toISOString(); logActivity('place', id, 'Sello: ' + p.name); grantXP('stamp:' + id, 5, 'Sello del pasaporte: ' + p.name); }
      commit('places'); checkAchievements(); rerender(); return;
    }
    const ad = e.target.closest('[data-addit]');
    if (ad) {
      let its = d.visit.itineraries;
      if (!its.length) { const it = await newItinerary(); if (!it) return; its = d.visit.itineraries; }
      let target = its[0];
      if (its.length > 1) {
        const v = await formDialog('Añadir a un itinerario', [{ name: 'it', label: 'Itinerario', type: 'select', options: its.map(i => ({ value: i.id, label: i.name })), value: its[0].id }], { okText: 'Añadir' });
        if (!v) return; target = its.find(i => i.id === v.it); if (!target) return;
      }
      if (target.stops.includes(ad.dataset.addit)) { toast('Ese lugar ya está en el itinerario.'); return; }
      if (target.stops.length >= 30) { toast('Máximo 30 paradas por itinerario.', { type: 'warn' }); return; }
      target.stops.push(ad.dataset.addit); commit('visit'); toast(`Añadido a «${target.name}».`, { type: 'success' }); rerender();
    }
  });
  const newItinerary = async () => {
    const v = await formDialog('Nuevo itinerario', [{ name: 'name', label: 'Nombre', required: true, placeholder: 'Ruta de playas' }], { okText: 'Crear' });
    if (!v || !v.name) return null;
    if (d.visit.itineraries.length >= 20) { toast('Máximo 20 itinerarios.', { type: 'warn' }); return null; }
    const it = { id: uid('it'), name: v.name.slice(0, 60), stops: [], created: new Date().toISOString() };
    d.visit.itineraries.push(it); commit('visit'); return it;
  };
  view.querySelector('#itNew').addEventListener('click', async () => { if (await newItinerary()) rerender(); });
  view.querySelector('#itList').addEventListener('click', async e => {
    const del = e.target.closest('[data-itdel]');
    if (del) { if (!(await confirmDialog('Se borrará el itinerario (los sellos no se tocan).', { title: 'Borrar itinerario', okText: 'Borrar', danger: true }))) return; d.visit.itineraries = d.visit.itineraries.filter(i => i.id !== del.dataset.itdel); commit('visit'); rerender(); return; }
    const mv = e.target.closest('[data-up],[data-rm]'); if (!mv) return;
    const [itId, idx] = (mv.dataset.up || mv.dataset.rm).split(':'); const it = d.visit.itineraries.find(i => i.id === itId); const i = Number(idx); if (!it) return;
    if (mv.dataset.up && i > 0) [it.stops[i - 1], it.stops[i]] = [it.stops[i], it.stops[i - 1]];
    if (mv.dataset.rm) it.stops.splice(i, 1);
    commit('visit'); rerender();
  });
}
