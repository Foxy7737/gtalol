/**
 * cards.js — Cartas coleccionables de Leonida Hub.
 * Son cartas de FAN, no oficiales. Se desbloquean SOLO cumpliendo objetivos dentro
 * de esta web (registrar vehículos, visitar lugares, abrir fichas, minijuegos…).
 * No hay compras, sobres de pago ni azar con dinero.
 * La rareza se deriva de los datos (p. ej. protagonistas o armas únicas) y no
 * pretende reflejar ninguna rareza del juego.
 */
import { DB, places } from './data.js';
import { P, commit } from './storage.js';
import { esc, isHidden, vehicleArt, weaponArt, avatar, toast, normalize, fmtDate } from './ui.js';

export const RARITIES = {
  comun: { name: 'Común', order: 1 },
  poco: { name: 'Poco común', order: 2 },
  rara: { name: 'Rara', order: 3 },
  epica: { name: 'Épica', order: 4 },
  legendaria: { name: 'Legendaria', order: 5 },
  coleccionista: { name: 'Coleccionista', order: 6 }
};
export const CARD_SETS = { personajes: '👤 Personajes', vehiculos: '🚗 Vehículos', armas: '🎯 Armas', lugares: '📍 Lugares', fauna: '🐾 Fauna', expedientes: '🗂 Expedientes', especiales: '👑 Especiales' };
const sl = s => normalize(s).replace(/\s+/g, '-');
const has = (o, k) => !!(o && o[k]);

/** Lista de especies de ejemplo documentadas en la guía (para las cartas de fauna). */
export function animalSpecies() {
  const ex = DB.guide?.animals?.examples || [];
  return ex.flatMap(g => g.s.split(/,\s*/).map(name => ({ id: sl(name), name: name.trim(), group: g.t })));
}

let cache = null;
/** Construye (una vez por carga de datos) la colección completa de cartas. */
export function allCards() {
  if (cache && cache.src === DB.vehicles) return cache.list;
  const list = [];
  const chars = DB.characters || [];
  chars.forEach((c, i) => list.push({
    id: 'char:' + c.id, set: 'personajes', name: c.name, spoiler: c.spoiler || 0,
    rarity: c.type === 'protagonista' ? 'legendaria' : ['banda', 'organizacion'].includes(c.type) ? 'rara' : c.type === 'secundario' ? 'poco' : 'comun',
    art: () => avatar(c.name, i), sub: c.role || c.type, back: c.bio || c.role || '', tags: c.tags,
    how: 'Abre su ficha en Personajes.', test: d => has(d.xp, 'char:' + c.id) || has(d.xp, 'ency:personajes:' + c.id) || has(d.xp, 'ency:organizaciones:' + c.id)
  }));
  const prices = (DB.vehicles || []).map(v => v.price || 0).filter(Boolean).sort((a, b) => b - a);
  (DB.vehicles || []).forEach(v => list.push({
    id: 'veh:' + v.id, set: 'vehiculos', name: v.name, spoiler: v.spoiler || 0,
    rarity: /superdeportivo|militar/i.test(v.category || '') ? 'legendaria' : v.price && v.price >= (prices[1] || Infinity) ? 'epica' : /deportivo|clásico|barco/i.test(v.category || '') ? 'rara' : /muscle|moto|eléctrico/i.test(v.category || '') ? 'poco' : 'comun',
    art: () => vehicleArt(v.category), sub: [v.manufacturer, v.category].filter(Boolean).join(' · ') || 'Vehículo',
    back: v.notes || v.location || '', stats: [['Velocidad', v.speed], ['Manejo', v.handling], ['Aceleración', v.acceleration], ['Frenada', v.braking]].filter(s => s[1] != null), tags: v.tags,
    how: 'Márcalo con «Lo tengo» en Vehículos.', test: d => has(d.vehicles.owned, v.id)
  }));
  (DB.weapons || []).forEach(w => list.push({
    id: 'wpn:' + w.id, set: 'armas', name: w.name, spoiler: 0,
    rarity: w.unique ? 'epica' : /lanzador|pesada|ametralladora/i.test(w.category || '') ? 'rara' : /francotirador|fusil/i.test(w.category || '') ? 'poco' : 'comun',
    art: () => weaponArt(w.category), sub: w.category || 'Arma', back: w.unlock || w.location || '', tags: w.tags,
    how: 'Márcala como conseguida en Armas.', test: d => has(d.weapons.owned, w.id)
  }));
  places().forEach(p => list.push({
    id: 'place:' + p.id, set: 'lugares', name: p.name, spoiler: p.spoiler || 0,
    rarity: p.category === 'easter-eggs' || p.category === 'secretos' ? 'epica' : p.category === 'turisticos' ? 'poco' : p.category === 'coleccionables' ? 'rara' : 'comun',
    art: () => `<span class="card-emoji" aria-hidden="true">📍</span>`, sub: (DB.locations.find(r => r.id === p.region) || {}).name || 'Leonida', back: p.description || '', tags: p.tags,
    how: 'Márcalo como visitado en Leonida Maps.', test: d => has(d.places.visited, p.id)
  }));
  animalSpecies().forEach(a => list.push({
    id: 'animal:' + a.id, set: 'fauna', name: a.name, spoiler: 0,
    rarity: /pantera|pigargo|tiburón|cocodrilo|oso/i.test(a.name) ? 'rara' : /manatí|delfín|grulla|lince/i.test(a.name) ? 'poco' : 'comun',
    art: () => `<span class="card-emoji" aria-hidden="true">${{ Terrestres: '🦌', Marinos: '🐬', Aves: '🦩', 'Reptiles y anfibios': '🐊' }[a.group] || '🐾'}</span>`, sub: a.group, back: 'Especie citada en la información publicada sobre la fauna de Leonida.', tags: ['RESEÑAS'],
    how: 'Acierta esta especie en el minijuego «¿Qué animal es?».', test: () => false, persistOnly: true
  }));
  (DB.secrets || []).forEach(s => list.push({
    id: 'secret:' + s.id, set: 'expedientes', name: s.name, spoiler: s.spoiler || 0,
    rarity: s.type === 'misterio' || s.type === 'lugar-oculto' ? 'epica' : s.type === 'teoria' ? 'rara' : 'poco',
    art: () => `<span class="card-emoji" aria-hidden="true">🗂</span>`, sub: s.type, back: s.description || '', tags: s.tags,
    how: 'Márcalo como descubierto en Leonida Files.', test: d => has(d.secrets, s.id)
  }));
  const ach = id => d => has(d.achievements, id);
  [['completista', 'Completista', '👑'], ['rumbo-platino', 'Rumbo al platino', '💎'], ['maestro-misiones', 'Maestro de las misiones', '🎬'], ['todos-condados', 'Seis condados', '🧳'], ['cazador-secretos', 'Cazador de secretos', '👁'], ['coleccionista-vehiculos', 'Coleccionista de vehículos', '🏎']].forEach(([id, name, ic]) => list.push({
    id: 'special:' + id, set: 'especiales', name, spoiler: 0, rarity: 'coleccionista',
    art: () => `<span class="card-emoji" aria-hidden="true">${ic}</span>`, sub: 'Carta de coleccionista', back: 'Se consigue al desbloquear la insignia de Leonida Hub del mismo nombre.',
    how: `Desbloquea la insignia «${name}».`, test: ach(id)
  }));
  cache = { src: DB.vehicles, list };
  return list;
}

/** Sincroniza las cartas desbloqueadas (guarda la fecha de la primera vez). Devuelve las nuevas. */
export function syncCards({ silent = true } = {}) {
  const d = P(); if (!d.cards) d.cards = { unlocked: {}, fav: {} };
  const fresh = [];
  for (const c of allCards()) {
    if (d.cards.unlocked[c.id] || c.persistOnly) continue;
    let ok = false; try { ok = c.test(d); } catch { ok = false; }
    if (ok) { d.cards.unlocked[c.id] = new Date().toISOString(); fresh.push(c); }
  }
  if (fresh.length) {
    commit('cards');
    if (!silent && fresh.length <= 3) fresh.forEach(c => toast(`Nueva carta: ${isHidden(c.spoiler) ? 'carta con spoiler' : c.name}`, { icon: '🃏', type: 'success', duration: 2600 }));
    else if (!silent) toast(`${fresh.length} cartas nuevas en tu álbum`, { icon: '🃏', type: 'success' });
  }
  return fresh;
}
/** Desbloquea una carta concreta (la usan los minijuegos). */
export function unlockCard(id) {
  const d = P(); if (!d.cards) d.cards = { unlocked: {}, fav: {} };
  if (d.cards.unlocked[id] || !allCards().some(c => c.id === id)) return false;
  d.cards.unlocked[id] = new Date().toISOString(); commit('cards'); return true;
}

function cardHTML(c, d, flipped) {
  const got = d.cards.unlocked[c.id];
  const hide = isHidden(c.spoiler);
  if (!got) return `<div class="tcard locked r-${c.rarity}" role="listitem"><div class="tcard-face"><span class="card-emoji" aria-hidden="true">？</span><strong>${hide ? 'Carta con spoiler' : '???'}</strong><span class="tiny">${RARITIES[c.rarity].name}</span><span class="tiny muted">${esc(c.how)}</span></div></div>`;
  const name = hide ? 'Carta con spoiler' : esc(c.name);
  return `<div class="tcard r-${c.rarity} ${flipped ? 'flipped' : ''}" role="listitem">
    <button class="tcard-inner" type="button" data-flip="${esc(c.id)}" aria-pressed="${!!flipped}" aria-label="${name}, ${RARITIES[c.rarity].name}. Pulsa para ${flipped ? 'ver el frente' : 'ver el reverso'}">
      <span class="tcard-face front"><span class="tcard-rar">${RARITIES[c.rarity].name}</span><span class="tcard-art">${hide ? '<span class="card-emoji" aria-hidden="true">🔒</span>' : c.art()}</span><strong>${name}</strong><span class="tiny muted">${hide ? '' : esc(c.sub || '')}</span></span>
      <span class="tcard-face back"><strong class="small">${name}</strong>
        ${hide ? '<span class="tiny">Sube el nivel de spoilers para verla.</span>' : `<span class="tiny">${esc(String(c.back || '').slice(0, 180))}</span>
        ${c.stats?.length ? `<span class="tcard-stats">${c.stats.map(([l, v]) => `<span><span class="tiny muted">${l}</span> <b>${esc(v)}</b></span>`).join('')}</span>` : ''}`}
        <span class="tiny muted">Conseguida el ${fmtDate(got)}</span><span class="tiny muted">Carta de fan · no oficial</span></span>
    </button>
    <button class="icon-btn tcard-fav" type="button" data-fav="${esc(c.id)}" aria-pressed="${!!d.cards.fav[c.id]}" aria-label="Favorita: ${name}">${d.cards.fav[c.id] ? '♥' : '♡'}</button></div>`;
}

const cardState = { set: 'all', rar: 'all', only: 'all', flipped: new Set() };
export function renderCards(view) {
  syncCards();
  const d = P();
  const st = cardState;
  const cards = allCards();
  const got = cards.filter(c => d.cards.unlocked[c.id]).length;
  const list = cards.filter(c => (st.set === 'all' || c.set === st.set) && (st.rar === 'all' || c.rarity === st.rar)
    && (st.only === 'all' || (st.only === 'got' ? d.cards.unlocked[c.id] : st.only === 'fav' ? d.cards.fav[c.id] : !d.cards.unlocked[c.id])))
    .sort((a, b) => Number(!!d.cards.unlocked[b.id]) - Number(!!d.cards.unlocked[a.id]) || RARITIES[b.rarity].order - RARITIES[a.rarity].order);
  view.innerHTML = `
  <div class="page-head"><div><div class="eyebrow">Colección de fan · no oficial</div><h1>Cartas de Leonida</h1>
  <p>Un álbum que se llena <strong>usando la web</strong>: registra vehículos y armas, visita lugares, abre fichas, descubre expedientes y juega a los minijuegos. No hay compras ni sobres de pago. Las rarezas son de esta web, no del juego.</p></div>
  <div class="stat"><span class="stat-value">${got} / ${cards.length}</span><span class="stat-label">cartas conseguidas</span></div></div>
  <div class="card stack">
    <div class="chips" id="cSet" role="group" aria-label="Colección">${[['all', 'Todas'], ...Object.entries(CARD_SETS)].map(([k, l]) => { const n = cards.filter(c => k === 'all' || c.set === k); return `<button class="chip" type="button" data-v="${k}" aria-pressed="${st.set === k}">${esc(l)} <span class="tiny muted">${n.filter(c => d.cards.unlocked[c.id]).length}/${n.length}</span></button>`; }).join('')}</div>
    <div class="row">
      <label class="field" for="cRar" style="min-width:180px">Rareza<select id="cRar"><option value="all">Todas</option>${Object.entries(RARITIES).map(([k, r]) => `<option value="${k}" ${st.rar === k ? 'selected' : ''}>${r.name}</option>`).join('')}</select></label>
      <label class="field" for="cOnly" style="min-width:180px">Mostrar<select id="cOnly">${[['all', 'Todas'], ['got', 'Conseguidas'], ['missing', 'Pendientes'], ['fav', 'Favoritas']].map(([k, l]) => `<option value="${k}" ${st.only === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    </div>
  </div>
  <div class="tcard-grid mt-2" role="list" id="cGrid" aria-label="Álbum de cartas">${list.map(c => cardHTML(c, d, st.flipped.has(c.id))).join('') || '<p class="muted">No hay cartas con estos filtros.</p>'}</div>`;
  const rerender = () => renderCards(view);
  view.querySelector('#cSet').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) { st.set = b.dataset.v; rerender(); } });
  view.querySelector('#cRar').addEventListener('change', e => { st.rar = e.target.value; rerender(); });
  view.querySelector('#cOnly').addEventListener('change', e => { st.only = e.target.value; rerender(); });
  view.querySelector('#cGrid').addEventListener('click', e => {
    const f = e.target.closest('[data-flip]');
    if (f) { const id = f.dataset.flip; st.flipped.has(id) ? st.flipped.delete(id) : st.flipped.add(id); const card = f.closest('.tcard'); card.classList.toggle('flipped'); f.setAttribute('aria-pressed', String(st.flipped.has(id))); return; }
    const v = e.target.closest('[data-fav]');
    if (v) { const id = v.dataset.fav; if (d.cards.fav[id]) delete d.cards.fav[id]; else d.cards.fav[id] = true; commit('cards'); v.setAttribute('aria-pressed', String(!!d.cards.fav[id])); v.textContent = d.cards.fav[id] ? '♥' : '♡'; }
  });
}

/** Resumen para el inicio. */
export function cardsWidgetHTML() {
  syncCards();
  const d = P(); const cards = allCards();
  const got = cards.filter(c => d.cards.unlocked[c.id]);
  const last = got.sort((a, b) => d.cards.unlocked[b.id].localeCompare(d.cards.unlocked[a.id])).slice(0, 3);
  return `<p class="small mb-1"><strong>${got.length}</strong> de ${cards.length} cartas</p>
    <ul class="mini-list">${last.map(c => `<li><span aria-hidden="true">🃏</span><span class="grow">${isHidden(c.spoiler) ? 'Carta con spoiler' : esc(c.name)}</span><span class="tiny muted">${RARITIES[c.rarity].name}</span></li>`).join('') || '<li class="muted small">Aún no tienes cartas: marca un vehículo o visita un lugar.</li>'}</ul>
    <a class="btn btn-sm mt-1" href="#/cartas">Abrir el álbum</a>`;
}
