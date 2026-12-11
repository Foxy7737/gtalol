/**
 * radio.js — Radio Leonida: emisoras documentadas, favoritas y listas personales.
 * No se aloja ni se reproduce música: solo hay enlaces de BÚSQUEDA en plataformas
 * legales (se abren fuera de la web). La lista de emisoras procede de la guía
 * (data/guide.json → radio) y está marcada como información de la comunidad.
 */
import { DB } from './data.js';
import { P, commit } from './storage.js';
import { esc, uid, formDialog, confirmDialog, toast, normalize, tag } from './ui.js';

let radioGenre = '';
const sid = name => normalize(name).replace(/\s+/g, '-');
const searchLinks = name => {
  const q = encodeURIComponent(`GTA VI ${name}`);
  return [['Spotify', `https://open.spotify.com/search/${q}`], ['YouTube Music', `https://music.youtube.com/search?q=${q}`], ['Apple Music', `https://music.apple.com/es/search?term=${q}`]];
};

export function renderRadio(view) {
  const d = P(); if (!d.radio) d.radio = { fav: {}, lists: [] };
  const R = d.radio;
  const stations = (DB.guide?.radio || []).map(([name, genre]) => ({ id: sid(name), name, genre }));
  const genres = [...new Set(stations.map(s => s.genre))].sort((a, b) => a.localeCompare(b, 'es'));
  const shown = stations.filter(s => !radioGenre || (radioGenre === 'fav' ? R.fav[s.id] : s.genre === radioGenre));
  view.innerHTML = `
  <div class="page-head"><div><div class="eyebrow">Enciclopedia</div><h1>Radio Leonida</h1>
    <p>Las ${stations.length} emisoras citadas por la comunidad, tus favoritas y tus listas. ${tag('COMUNIDAD')}</p></div></div>
  <div class="callout info mb-2"><span class="callout-ico">🎧</span><p>Leonida Hub <strong>no aloja ni reproduce música</strong>. Los botones abren una búsqueda en plataformas legales, fuera de esta web. Puede que no encuentren una lista exacta de cada emisora.</p></div>
  <div class="grid grid-2-1">
    <div class="stack">
      <label class="field" for="rGenre" style="max-width:320px">Género<select id="rGenre"><option value="">Todas las emisoras</option><option value="fav" ${radioGenre === 'fav' ? 'selected' : ''}>★ Favoritas</option>${genres.map(g => `<option value="${esc(g)}" ${radioGenre === g ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select></label>
      <ul class="radio-grid" id="rList">${shown.map(s => `<li class="card radio-card"><div class="row-between"><div><strong>${esc(s.name)}</strong><small class="muted" style="display:block">${esc(s.genre)}</small></div>
        <button class="icon-btn" type="button" data-fav="${s.id}" aria-pressed="${!!R.fav[s.id]}" aria-label="${R.fav[s.id] ? 'Quitar de' : 'Añadir a'} favoritas: ${esc(s.name)}">${R.fav[s.id] ? '★' : '☆'}</button></div>
        <div class="row mt-1" style="flex-wrap:wrap">${searchLinks(s.name).map(([n, u]) => `<a class="btn btn-xs" href="${u}" target="_blank" rel="noopener noreferrer" aria-label="Buscar ${esc(s.name)} en ${n} (se abre fuera)">${n} ↗</a>`).join('')}<button class="btn btn-xs" type="button" data-addl="${s.id}">+ Lista</button></div></li>`).join('') || '<li class="muted small">No hay emisoras con este filtro.</li>'}</ul>
    </div>
    <div class="card stack"><div class="row-between"><h2 class="mb-0">Mis listas</h2><button class="btn btn-sm" type="button" id="lNew">+ Nueva</button></div>
      <div id="lList">${R.lists.map(l => `<div class="itinerary"><div class="row-between"><strong>${esc(l.name)}</strong><button class="icon-btn" type="button" data-ldel="${l.id}" aria-label="Borrar lista ${esc(l.name)}">✕</button></div>
        <ul class="list-plain small">${l.stations.map(id => { const s = stations.find(x => x.id === id); return s ? `<li class="row-between"><span>📻 ${esc(s.name)}</span><button class="icon-btn" type="button" data-lrm="${l.id}:${id}" aria-label="Quitar ${esc(s.name)}">✕</button></li>` : ''; }).join('') || '<li class="muted">Vacía.</li>'}</ul></div>`).join('') || '<p class="small muted mb-0">Ej.: «Para conducir de noche».</p>'}</div>
      <p class="tiny muted mb-0">La interfaz de Leonida Hub no tiene sonidos, así que no hay volumen que ajustar.</p>
    </div>
  </div>`;
  const rerender = () => renderRadio(view);
  view.querySelector('#rGenre').addEventListener('change', e => { radioGenre = e.target.value; rerender(); });
  const newList = async () => {
    const v = await formDialog('Nueva lista', [{ name: 'name', label: 'Nombre', required: true }], { okText: 'Crear' });
    if (!v || !v.name) return null;
    if (R.lists.length >= 20) { toast('Máximo 20 listas.', { type: 'warn' }); return null; }
    const l = { id: uid('rl'), name: v.name.slice(0, 60), stations: [] }; R.lists.push(l); commit('radio'); return l;
  };
  view.querySelector('#lNew').addEventListener('click', async () => { if (await newList()) rerender(); });
  view.querySelector('#rList').addEventListener('click', async e => {
    const f = e.target.closest('[data-fav]'); if (f) { const id = f.dataset.fav; if (R.fav[id]) delete R.fav[id]; else R.fav[id] = new Date().toISOString(); commit('radio'); rerender(); return; }
    const a = e.target.closest('[data-addl]'); if (!a) return;
    let target = R.lists[0] || await newList(); if (!target) return;
    if (R.lists.length > 1) { const v = await formDialog('Añadir a una lista', [{ name: 'l', label: 'Lista', type: 'select', options: R.lists.map(l => ({ value: l.id, label: l.name })), value: R.lists[0].id }], { okText: 'Añadir' }); if (!v) return; target = R.lists.find(l => l.id === v.l); if (!target) return; }
    if (!target.stations.includes(a.dataset.addl)) target.stations.push(a.dataset.addl);
    commit('radio'); toast(`Añadida a «${target.name}».`, { type: 'success' }); rerender();
  });
  view.querySelector('#lList').addEventListener('click', async e => {
    const del = e.target.closest('[data-ldel]'); if (del) { if (await confirmDialog('Se borrará la lista.', { title: 'Borrar lista', okText: 'Borrar', danger: true })) { R.lists = R.lists.filter(l => l.id !== del.dataset.ldel); commit('radio'); rerender(); } return; }
    const rm = e.target.closest('[data-lrm]'); if (!rm) return;
    const [lid, sidv] = rm.dataset.lrm.split(':'); const l = R.lists.find(x => x.id === lid); if (!l) return;
    l.stations = l.stations.filter(x => x !== sidv); commit('radio'); rerender();
  });
}
