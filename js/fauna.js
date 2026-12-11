/**
 * fauna.js — Atlas de fauna de Leonida.
 * - Especies: SOLO las citadas en la guía (data/guide.json → animals). No se
 *   inventan hábitats, horarios ni ubicaciones: si no están documentados, no se muestran.
 * - Avistamientos: registro MANUAL del jugador. La web no detecta lo que pasa en el juego.
 * - Registrar el primer avistamiento de una especie desbloquea su carta de fan y da XP una vez.
 * - Los datos zoológicos reales no forman parte de esta web: se enlaza a una búsqueda
 *   externa para quien quiera consultarlos, separada de las mecánicas del juego.
 */
import { DB, regions } from './data.js';
import { P, commit } from './storage.js';
import { esc, fmtDate, uid, formDialog, confirmDialog, toast, richText, bar, pct } from './ui.js';
import { animalSpecies, unlockCard } from './cards.js';
import { grantXP, logActivity, checkAchievements } from './achievements.js';

const GROUP_ICON = { Terrestres: '🦌', Marinos: '🐬', Aves: '🦩', 'Reptiles y anfibios': '🐊' };
let faunaState = { group: '', q: '', onlyFav: false };

function F() { const d = P(); if (!d.fauna) d.fauna = { sightings: [], fav: {} }; return d.fauna; }

export function renderFauna(view) {
  const an = DB.guide?.animals || {};
  const species = animalSpecies();
  const f = F();
  const seen = new Set(f.sightings.map(s => s.species));
  const groups = [...new Set(species.map(s => s.group))];
  const st = faunaState;
  const q = st.q.trim().toLowerCase();
  const list = species.filter(s => (!st.group || s.group === st.group) && (!st.onlyFav || f.fav[s.id]) && (!q || s.name.toLowerCase().includes(q)));
  const regs = regions();
  view.innerHTML = `
  <div class="page-head"><div><div class="eyebrow">Explorar</div><h1>Atlas de fauna</h1>
    <p>Especies citadas en la información publicada sobre Leonida y tu diario de avistamientos. ${richText(an.intro || '')}</p></div></div>
  <div class="callout info mb-2"><span class="callout-ico">📝</span><p><strong>Registro manual.</strong> Leonida Hub no está conectada al juego: los avistamientos los apuntas tú. Al registrar la primera vez una especie desbloqueas su carta de fan.</p></div>
  <div class="grid grid-2-1">
    <div class="stack">
      <div class="card">
        <div class="row-between"><h2 class="mb-0">Especies documentadas</h2><span class="small muted">${seen.size} de ${species.length} con avistamiento</span></div>
        ${bar(pct(seen.size, species.length), '', 'Especies con avistamiento')}
        <div class="row mt-2" style="flex-wrap:wrap;gap:8px">
          <label class="sr-only" for="fq">Buscar especie</label><input id="fq" type="search" placeholder="Buscar especie…" value="${esc(st.q)}" style="max-width:220px">
          <div class="chips" role="group" aria-label="Filtrar por grupo"><button class="chip" type="button" data-g="" aria-pressed="${!st.group}">Todas</button>${groups.map(g => `<button class="chip" type="button" data-g="${esc(g)}" aria-pressed="${st.group === g}">${GROUP_ICON[g] || '🐾'} ${esc(g)}</button>`).join('')}</div>
          <label class="check"><input type="checkbox" id="ffav" ${st.onlyFav ? 'checked' : ''}> Solo favoritas</label>
        </div>
        <ul class="fauna-grid mt-2" id="fList">${list.map(s => {
          const n = f.sightings.filter(x => x.species === s.id).length;
          return `<li class="fauna-card ${n ? 'seen' : ''}"><span class="fauna-ic" aria-hidden="true">${GROUP_ICON[s.group] || '🐾'}</span>
            <div style="flex:1;min-width:0"><strong>${esc(s.name)}</strong><small class="muted" style="display:block">${esc(s.group)} · ${n ? `${n} avistamiento${n > 1 ? 's' : ''}` : 'sin registrar'}</small></div>
            <button class="icon-btn" type="button" data-fav="${s.id}" aria-pressed="${!!f.fav[s.id]}" aria-label="${f.fav[s.id] ? 'Quitar de' : 'Añadir a'} favoritas: ${esc(s.name)}">${f.fav[s.id] ? '★' : '☆'}</button>
            <button class="btn btn-sm" type="button" data-add="${s.id}">+ Avistamiento</button>
            <a class="icon-btn" href="https://es.wikipedia.org/w/index.php?search=${encodeURIComponent(s.name)}" target="_blank" rel="noopener noreferrer" aria-label="Datos zoológicos reales de ${esc(s.name)} (Wikipedia, se abre fuera)" title="Datos zoológicos reales (fuera de la web)">🌐</a></li>`;
        }).join('') || '<li class="muted small">No hay especies con ese filtro.</li>'}</ul>
        <p class="tiny muted mb-0">🌐 abre la especie real en Wikipedia: son datos de zoología, no del juego. Las mecánicas del juego son las de la columna «En el juego».</p>
      </div>
      <div class="card">
        <div class="row-between"><h2 class="mb-0">Diario de naturaleza</h2><button class="btn btn-sm" type="button" id="fNew">+ Avistamiento</button></div>
        <ul class="list-plain mt-2" id="fLog">${f.sightings.slice().sort((a, b) => b.date.localeCompare(a.date)).map(s => {
          const sp = species.find(x => x.id === s.species); const r = regs.find(x => x.id === s.region);
          return `<li class="row-between"><span><strong>${esc(sp ? sp.name : s.species)}</strong> <span class="tiny muted">· ${fmtDate(s.date)}${r ? ' · ' + esc(r.name) : ''}</span>${s.note ? `<br><span class="small">${esc(s.note)}</span>` : ''}</span>
            <button class="icon-btn" type="button" data-del="${s.id}" aria-label="Borrar avistamiento">✕</button></li>`;
        }).join('') || '<li class="muted small">Aún no has registrado avistamientos.</li>'}</ul>
      </div>
    </div>
    <div class="stack">
      <div class="card"><h2>En el juego</h2>
        ${(an.registry || []).length ? `<p class="small">Registro de especies según las reseñas (${an.registry.reduce((a, r) => a + r.n, 0)} entradas):</p>
        <ul class="list-plain small">${an.registry.map(r => `<li class="row-between"><span>${esc(r.c)}</span><strong>${r.n}</strong></li>`).join('')}</ul>` : ''}
        <ul class="small">${(an.tips || []).map(t => `<li>${richText(t)}</li>`).join('')}</ul>
      </div>
      <div class="card"><h2>Lo que no está documentado</h2><p class="small mb-0">No hay datos públicos fiables de hábitats exactos, horarios ni coordenadas de cada especie en el juego. Por eso esta página no los muestra: anota los tuyos en cada avistamiento.</p></div>
    </div>
  </div>`;

  const rerender = () => renderFauna(view);
  view.querySelector('#fq').addEventListener('input', e => { st.q = e.target.value; const pos = e.target.selectionStart; rerender(); const i = view.querySelector('#fq'); i.focus(); i.setSelectionRange(pos, pos); });
  view.querySelector('[aria-label="Filtrar por grupo"]').addEventListener('click', e => { const b = e.target.closest('[data-g]'); if (b) { st.group = b.dataset.g; rerender(); } });
  view.querySelector('#ffav').addEventListener('change', e => { st.onlyFav = e.target.checked; rerender(); });
  const addSighting = async (spId = '') => {
    const v = await formDialog('Nuevo avistamiento', [
      { name: 'species', label: 'Especie', type: 'select', options: species.map(s => ({ value: s.id, label: `${s.name} (${s.group})` })), value: spId, required: true },
      { name: 'date', label: 'Fecha', type: 'date', value: new Date().toISOString().slice(0, 10), required: true },
      { name: 'region', label: 'Condado (opcional)', type: 'select', options: [{ value: '', label: '— Sin indicar —' }, ...regs.map(r => ({ value: r.id, label: r.name }))] },
      { name: 'note', label: 'Notas (dónde, a qué hora, qué hacía…)', maxlength: 200 }
    ], { okText: 'Registrar' });
    if (!v || !species.some(s => s.id === v.species) || isNaN(Date.parse(v.date))) return;
    const first = !f.sightings.some(s => s.species === v.species);
    f.sightings.push({ id: uid('av'), species: v.species, date: v.date, region: regs.some(r => r.id === v.region) ? v.region : null, note: String(v.note || '').slice(0, 200) });
    if (f.sightings.length > 1000) f.sightings.splice(0, f.sightings.length - 1000);
    const sp = species.find(s => s.id === v.species);
    logActivity('fauna', v.species, 'Avistamiento: ' + sp.name);
    commit('fauna');
    if (first) {
      grantXP('fauna:' + v.species, 10, 'Primera vez que registras: ' + sp.name);
      if (unlockCard('animal:' + v.species)) toast(`Carta desbloqueada: ${sp.name}`, { type: 'success', icon: '🃏' });
      checkAchievements();
    }
    rerender();
  };
  view.querySelector('#fList').addEventListener('click', e => {
    const fav = e.target.closest('[data-fav]'); if (fav) { const id = fav.dataset.fav; if (f.fav[id]) delete f.fav[id]; else f.fav[id] = new Date().toISOString(); commit('fauna'); rerender(); return; }
    const add = e.target.closest('[data-add]'); if (add) addSighting(add.dataset.add);
  });
  view.querySelector('#fNew').addEventListener('click', () => addSighting());
  view.querySelector('#fLog').addEventListener('click', async e => {
    const b = e.target.closest('[data-del]'); if (!b) return;
    if (!(await confirmDialog('Se borrará este avistamiento del diario.', { title: 'Borrar avistamiento', okText: 'Borrar', danger: true }))) return;
    f.sightings = f.sightings.filter(s => s.id !== b.dataset.del); commit('fauna'); rerender();
  });
}
