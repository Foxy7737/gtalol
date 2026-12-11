/**
 * garage.js — Leonida Garage: tu concesionario personal.
 * Colección (los tengo), favoritos, lista de deseados, garajes personalizados,
 * precio pagado, valoración, notas y fotos propias (IndexedDB, solo en tu
 * navegador). El valor de la colección solo suma precios documentados.
 */
import { DB, byId } from './data.js';
import { P, commit, putPhoto, getPhoto, deletePhoto } from './storage.js';
import { esc, fmtMoney, fmtNum, val, tags, vehicleArt, spoiler, isHidden, toast, confirmDialog, formDialog, openModal, closeModal, pickImage, uid, tabBar, wireTabs, encodeState, decodeState, shareLink, normalize } from './ui.js';
import { openCompare } from './vehicles.js';

const urls = new Set();
const photoURL = async id => { const r = await getPhoto(id); if (!r || !r.blob) return null; const u = URL.createObjectURL(r.blob); urls.add(u); return u; };

export function renderGarage(view, param) {
  const d = P(); const G = d.garage;
  const st = { q: '', cat: '', maker: '', sort: 'name', show: 'all', variants: false };
  const cats = [...new Set(DB.vehicles.map(v => v.category).filter(Boolean))].sort();
  const makers = [...new Set(DB.vehicles.map(v => v.manufacturer).filter(Boolean))].sort();
  const hasVariant = v => /variante/i.test([v.location, v.notes, v.unlock].filter(Boolean).join(' '));
  view.innerHTML = `
  <div class="page-head"><div><div class="eyebrow">Tu colección</div><h1>Leonida Garage</h1>
  <p>Tu concesionario personal: colección, deseados, garajes propios, precios pagados y fotos tuyas. Las siluetas son ilustraciones genéricas, no los modelos del juego.</p>
  <p class="tiny muted">Visor 3D: no disponible. No existen modelos 3D con permiso de uso, así que no mostramos réplicas de los coches del juego.</p></div></div>
  <div id="valueBanner"></div>
  ${tabBar(['Exposición', 'Mis garajes', 'Deseados', 'Comparar'], 'Secciones del garaje')}
  <div data-panel="0">
    <div class="toolbar"><label class="sr-only" for="gq">Buscar</label><input id="gq" type="search" placeholder="Buscar vehículo…">
      <label class="sr-only" for="gcat">Categoría</label><select id="gcat"><option value="">Todas las categorías</option>${cats.map(c => `<option>${esc(c)}</option>`).join('')}</select>
      <label class="sr-only" for="gmaker">Fabricante</label><select id="gmaker"><option value="">Todos los fabricantes</option>${makers.map(m => `<option>${esc(m)}</option>`).join('')}<option value="__none">Fabricante sin confirmar</option></select>
      <label class="sr-only" for="gsort">Ordenar</label><select id="gsort"><option value="name">Nombre</option><option value="price">Precio ↓</option><option value="speed">Velocidad ↓</option><option value="handling">Manejo ↓</option><option value="cheap">Precio ↑</option><option value="rating">Mi valoración ↓</option><option value="paid">Lo que pagué ↓</option></select>
      <div class="chips" role="group" aria-label="Mostrar">${[['all', 'Todos'], ['own', '✓ Mi colección'], ['fav', '♥ Favoritos'], ['wish', '★ Deseados']].map(([k, l]) => `<button class="chip" data-show="${k}" aria-pressed="${k === 'all'}">${l}</button>`).join('')}</div>
      <label class="check small"><input type="checkbox" id="gvar"> Con variantes documentadas</label></div>
    <div class="showroom" id="showroom"></div>
  </div>
  <div data-panel="1" hidden><div class="row-between"><p class="muted small mb-0">Agrupa tus vehículos como quieras: «Clásicos», «Para golpes», «Garaje de Vice Beach»…</p><button class="btn btn-primary btn-sm" id="newList">＋ Nuevo garaje</button></div><div id="lists" class="stack mt-2"></div></div>
  <div data-panel="2" hidden><div id="wishlist"></div></div>
  <div data-panel="3" hidden><div class="card"><h2>Comparador Pro</h2><p class="small">Elige de 2 a 4 vehículos. Se comparan velocidad, aceleración, frenada, manejo, precio, capacidad, rareza, personalización, disponibilidad y categoría <strong>cuando existen datos fiables</strong>.</p>
    <div class="grid grid-auto" id="cmpPick"></div><button class="btn btn-primary mt-2" id="cmpGo">⇄ Comparar seleccionados</button></div></div>`;
  wireTabs(view);

  const flags = v => `${d.vehicles.owned[v.id] ? '<span class="flag own">✓ Mío</span>' : ''}${d.vehicles.fav[v.id] ? '<span class="flag fav">♥</span>' : ''}${G.wish[v.id] ? '<span class="flag wish">★ Deseado</span>' : ''}`;
  const tile = v => `<article class="car-tile card-hover">${spoiler(v.spoiler, `
      <div class="flags">${flags(v)}</div>
      <div class="stage" data-photo="${(G.photos[v.id] || [])[0] || ''}">${vehicleArt(v.category)}</div>
      <div class="body"><h3 class="mb-0">${esc(v.name)}</h3><p class="tiny muted mb-1">${esc(v.category || '')}${v.manufacturer ? ' · ' + esc(v.manufacturer) : ''}</p>
        ${hasVariant(v) ? '<span class="tiny est-badge">Variante documentada</span>' : ''}<p class="small mb-1">${v.price ? fmtMoney(v.price) : '<span class="pending">Precio pendiente</span>'}${G.paid[v.id] != null ? ` · pagaste ${fmtMoney(G.paid[v.id])}` : ''}</p>
        ${G.rating[v.id] ? `<p class="tiny mb-1" aria-label="Tu valoración ${G.rating[v.id]} de 5">${'★'.repeat(G.rating[v.id])}${'☆'.repeat(5 - G.rating[v.id])}</p>` : ''}
        <button class="btn btn-sm btn-block" data-open="${v.id}">Abrir ficha del garaje</button></div>`)}</article>`;

  function filtered() {
    const q = normalize(st.q); const n = x => x == null ? -Infinity : x;
    return DB.vehicles.filter(v => (!st.cat || v.category === st.cat) && (!st.maker || (st.maker === '__none' ? !v.manufacturer : v.manufacturer === st.maker)) && (!st.variants || hasVariant(v)) && (!q || normalize(`${v.name} ${v.category} ${v.manufacturer || ''}`).includes(q))
      && (st.show === 'all' || (st.show === 'own' && d.vehicles.owned[v.id]) || (st.show === 'fav' && d.vehicles.fav[v.id]) || (st.show === 'wish' && G.wish[v.id])))
      .sort({ name: (a, b) => a.name.localeCompare(b.name, 'es'), price: (a, b) => n(b.price) - n(a.price), speed: (a, b) => n(b.speed) - n(a.speed), handling: (a, b) => n(b.handling) - n(a.handling), cheap: (a, b) => (a.price ?? Infinity) - (b.price ?? Infinity), rating: (a, b) => n(G.rating[b.id]) - n(G.rating[a.id]), paid: (a, b) => n(G.paid[b.id]) - n(G.paid[a.id]) }[st.sort]);
  }
  async function hydratePhotos(root) {
    for (const el of root.querySelectorAll('[data-photo]')) {
      const id = el.dataset.photo; if (!id) continue;
      const u = await photoURL(id); if (u && el.isConnected) el.innerHTML = `<img src="${u}" alt="Foto tuya del vehículo" loading="lazy">`;
    }
  }
  function drawValue() {
    const owned = DB.vehicles.filter(v => d.vehicles.owned[v.id]);
    const priced = owned.filter(v => v.price);
    const total = priced.reduce((s, v) => s + v.price, 0);
    const paid = owned.reduce((s, v) => s + (Number(G.paid[v.id]) || 0), 0);
    view.querySelector('#valueBanner').innerHTML = `<div class="value-banner mb-2">
      <div class="kpi"><strong>${owned.length}</strong><span>vehículos en tu colección</span></div>
      <div class="kpi"><strong>${fmtMoney(total)}</strong><span>valor documentado (${priced.length} con precio citado)</span></div>
      <div class="kpi"><strong>${fmtMoney(paid)}</strong><span>lo que has registrado como pagado</span></div>
      <div class="kpi"><strong>${Object.keys(G.wish).length}</strong><span>deseados</span></div>
      ${owned.length - priced.length ? `<p class="tiny mb-0" style="flex-basis:100%;color:#e8dcff">${owned.length - priced.length} vehículo(s) sin precio documentado no suman al valor: no se estima.</p>` : ''}</div>`;
  }
  function drawShowroom() {
    const items = filtered(); const box = view.querySelector('#showroom');
    box.innerHTML = items.length ? items.map(tile).join('') : '<div class="empty">No hay vehículos con estos filtros.</div>';
    hydratePhotos(box);
  }
  function drawLists() {
    const box = view.querySelector('#lists');
    box.innerHTML = G.lists.length ? G.lists.map(l => {
      const vs = l.ids.map(id => byId('vehicles', id)).filter(Boolean);
      return `<section class="card"><div class="row-between"><h2 class="mb-0">🏁 ${esc(l.name)} <span class="badge">${vs.length}</span></h2>
        <div class="row"><button class="btn btn-xs" data-l="add" data-id="${l.id}">＋ Añadir</button><button class="btn btn-xs" data-l="ren" data-id="${l.id}">✎</button><button class="btn btn-xs" data-l="share" data-id="${l.id}">🔗 Compartir</button><button class="btn btn-xs btn-danger" data-l="del" data-id="${l.id}">Borrar</button></div></div>
        ${vs.length ? `<div class="showroom mt-1">${vs.map(v => tile(v).replace('</article>', `<button class="btn btn-xs" style="margin:0 16px 14px" data-l="rm" data-id="${l.id}" data-v="${v.id}">Quitar de este garaje</button></article>`)).join('')}</div>` : '<p class="muted small mt-1">Vacío. Pulsa «Añadir».</p>'}</section>`;
    }).join('') : '<div class="empty">Aún no tienes garajes personalizados.</div>';
    hydratePhotos(box);
  }
  function drawWish() {
    const vs = DB.vehicles.filter(v => G.wish[v.id]);
    const total = vs.reduce((s, v) => s + (v.price || 0), 0);
    view.querySelector('#wishlist').innerHTML = vs.length ? `<p class="small">Para conseguirlos todos necesitas al menos <strong>${fmtMoney(total)}</strong> (solo precios documentados${vs.some(v => !v.price) ? '; algunos no tienen precio publicado' : ''}).</p><div class="showroom">${vs.map(tile).join('')}</div>` : '<div class="empty">Marca vehículos como «Deseado» desde su ficha del garaje.</div>';
    hydratePhotos(view.querySelector('#wishlist'));
  }
  const pick = new Set();
  function drawPick() {
    view.querySelector('#cmpPick').innerHTML = DB.vehicles.filter(v => !isHidden(v.spoiler)).map(v => `<label class="check card card-tight"><input type="checkbox" data-pk="${v.id}" ${pick.has(v.id) ? 'checked' : ''}> ${esc(v.name)} <span class="tiny muted">${esc(v.category)}</span></label>`).join('');
  }
  const drawAll = () => { drawValue(); drawShowroom(); drawLists(); drawWish(); };
  drawAll(); drawPick();

  view.querySelector('#gq').addEventListener('input', e => { st.q = e.target.value; drawShowroom(); });
  view.querySelector('#gcat').addEventListener('change', e => { st.cat = e.target.value; drawShowroom(); });
  view.querySelector('#gsort').addEventListener('change', e => { st.sort = e.target.value; drawShowroom(); });
  view.querySelector('#gmaker').addEventListener('change', e => { st.maker = e.target.value; drawShowroom(); });
  view.querySelector('#gvar').addEventListener('change', e => { st.variants = e.target.checked; drawShowroom(); });
  view.querySelectorAll('[data-show]').forEach(b => b.addEventListener('click', () => { st.show = b.dataset.show; view.querySelectorAll('[data-show]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); drawShowroom(); }));
  view.querySelector('#cmpPick').addEventListener('change', e => {
    const id = e.target.dataset.pk; if (!id) return;
    if (e.target.checked) { if (pick.size >= 4) { e.target.checked = false; return toast('Máximo 4 vehículos.', { type: 'error' }); } pick.add(id); } else pick.delete(id);
  });
  view.querySelector('#cmpGo').addEventListener('click', () => openCompare([...pick]));

  const panels = [...view.querySelectorAll('[data-panel]')];
  panels.forEach(p => p.addEventListener('click', async e => {
    const o = e.target.closest('[data-open]'); if (o) return openGarageCard(byId('vehicles', o.dataset.open), drawAll);
    const b = e.target.closest('[data-l]'); if (!b) return;
    const l = G.lists.find(x => x.id === b.dataset.id);
    if (b.dataset.l === 'del' && await confirmDialog(`¿Borrar el garaje «${esc(l.name)}»? Los vehículos no se borran de tu colección.`, { title: 'Borrar garaje', okText: 'Borrar', danger: true })) { G.lists.splice(G.lists.indexOf(l), 1); commit('garage'); drawLists(); }
    if (b.dataset.l === 'ren') { const r = await formDialog('Renombrar garaje', [{ name: 'name', label: 'Nombre', required: true, value: l.name }]); if (r) { l.name = r.name.slice(0, 50); commit('garage'); drawLists(); } }
    if (b.dataset.l === 'rm') { l.ids = l.ids.filter(x => x !== b.dataset.v); commit('garage'); drawLists(); }
    if (b.dataset.l === 'share') shareLink(location.origin + location.pathname + '#/garaje/compartido/' + encodeState({ n: l.name, v: l.ids }), 'Mi garaje en Leonida Hub');
    if (b.dataset.l === 'add') {
      const opts = DB.vehicles.filter(v => !l.ids.includes(v.id) && !isHidden(v.spoiler));
      const body = openModal('Añadir a «' + esc(l.name) + '»', `<div class="stack" style="max-height:50vh;overflow:auto">${opts.map(v => `<label class="check"><input type="checkbox" value="${v.id}"> ${esc(v.name)} <span class="tiny muted">${esc(v.category)}</span></label>`).join('')}</div><div class="modal-actions"><button class="btn btn-primary" id="addOk">Añadir</button></div>`);
      body.querySelector('#addOk').addEventListener('click', () => { body.querySelectorAll('input:checked').forEach(i => l.ids.push(i.value)); commit('garage'); closeModal(); drawLists(); });
    }
  }));
  view.querySelector('#newList').addEventListener('click', async () => {
    const r = await formDialog('Nuevo garaje', [{ name: 'name', label: 'Nombre', required: true, placeholder: 'Ej.: Clásicos de Vice City' }]);
    if (r) { G.lists.push({ id: uid('gl'), name: r.name.slice(0, 50), ids: [] }); commit('garage'); drawLists(); }
  });

  // Garaje compartido por enlace: se muestra y se puede importar como garaje propio
  if (param && param.startsWith('compartido/')) {
    const s = decodeState(param.slice(11));
    const ids = s && Array.isArray(s.v) ? s.v.filter(id => byId('vehicles', id)).slice(0, 100) : [];
    if (!ids.length) toast('El enlace de garaje no es válido.', { type: 'error' });
    else {
      const name = String(s.n || 'Garaje compartido').slice(0, 50);
      const body = openModal('Garaje compartido: ' + esc(name), `<p class="small">Alguien ha compartido este garaje contigo. No contiene datos personales: solo nombres de vehículos.</p><ul>${ids.map(id => `<li>${esc(byId('vehicles', id).name)}</li>`).join('')}</ul><div class="modal-actions"><button class="btn btn-primary" id="impG">Guardar como garaje mío</button></div>`);
      body.querySelector('#impG').addEventListener('click', () => { G.lists.push({ id: uid('gl'), name, ids }); commit('garage'); closeModal(); drawLists(); toast('Garaje guardado.', { type: 'success' }); });
    }
  }
  return () => { urls.forEach(u => URL.revokeObjectURL(u)); urls.clear(); };
}

/** Ficha del garaje de un vehículo: estado, precio pagado, valoración, notas y fotos. */
async function openGarageCard(v, refresh) {
  const d = P(); const G = d.garage;
  const draw = async () => {
    const photos = G.photos[v.id] || [];
    const body = openModal(esc(isHidden(v.spoiler) ? 'Vehículo con spoiler' : v.name), spoiler(v.spoiler, `
      <div class="row mb-1">${tags(v.tags)}<span class="tiny muted">${esc(v.category || '')} · ${v.price ? fmtMoney(v.price) + ' (documentado)' : 'precio pendiente de verificar'}</span></div>
      <div class="row">
        <button class="btn btn-sm ${d.vehicles.owned[v.id] ? 'is-on' : ''}" data-t="own">${d.vehicles.owned[v.id] ? '✓ En mi colección' : '＋ Lo tengo'}</button>
        <button class="btn btn-sm ${d.vehicles.fav[v.id] ? 'is-on' : ''}" data-t="fav">${d.vehicles.fav[v.id] ? '♥ Favorito' : '♡ Favorito'}</button>
        <button class="btn btn-sm ${G.wish[v.id] ? 'is-on' : ''}" data-t="wish">${G.wish[v.id] ? '★ Deseado' : '☆ Deseado'}</button>
        <a class="btn btn-sm" href="#/vehiculos/${v.id}">Ficha técnica</a></div>
      <div class="grid grid-2 mt-2">
        <label class="field" for="gPaid">Precio que pagaste ($)<input id="gPaid" type="number" min="0" step="1" value="${G.paid[v.id] ?? ''}" placeholder="Opcional"></label>
        <label class="field" for="gRate">Tu valoración<select id="gRate"><option value="">Sin valorar</option>${[1, 2, 3, 4, 5].map(n => `<option value="${n}" ${G.rating[v.id] === n ? 'selected' : ''}>${'★'.repeat(n)}</option>`).join('')}</select></label></div>
      <label class="field" for="gNote">Notas<textarea id="gNote" maxlength="1000" placeholder="Modificaciones, dónde lo guardas…">${esc(G.notes[v.id] || '')}</textarea></label>
      <h3 class="mt-2">Tus fotos</h3><p class="tiny muted">Solo se guardan en este navegador. JPG, PNG, WebP o GIF; se reducen a 1280 px y se eliminan los metadatos.</p>
      <div class="gallery-grid" id="gPhotos">${photos.map(id => `<div style="position:relative" data-ph="${id}"><div class="skeleton" style="aspect-ratio:1"></div><button class="btn btn-xs btn-danger" style="position:absolute;top:4px;right:4px" data-del="${id}" aria-label="Borrar foto">✕</button></div>`).join('')}</div>
      <div class="modal-actions"><button class="btn" id="gAddPh">📷 Añadir foto</button><button class="btn btn-primary" id="gSave">Guardar</button></div>`), { onClose: refresh });
    for (const el of body.querySelectorAll('[data-ph]')) { const u = await photoURL(el.dataset.ph); if (u) el.querySelector('.skeleton').outerHTML = `<img src="${u}" alt="Tu foto de ${esc(v.name)}">`; }
    body.querySelectorAll('[data-t]').forEach(b => b.addEventListener('click', () => {
      const t = b.dataset.t; const now = new Date().toISOString();
      if (t === 'own') { if (d.vehicles.owned[v.id]) delete d.vehicles.owned[v.id]; else d.vehicles.owned[v.id] = now; }
      if (t === 'fav') { if (d.vehicles.fav[v.id]) delete d.vehicles.fav[v.id]; else d.vehicles.fav[v.id] = now; }
      if (t === 'wish') { if (G.wish[v.id]) delete G.wish[v.id]; else G.wish[v.id] = now; }
      commit('garage'); draw();
    }));
    body.querySelector('#gSave').addEventListener('click', () => {
      const p = body.querySelector('#gPaid').value; const r = body.querySelector('#gRate').value;
      if (p === '') delete G.paid[v.id]; else G.paid[v.id] = Math.max(0, Math.round(Number(p)) || 0);
      if (r) G.rating[v.id] = Number(r); else delete G.rating[v.id];
      const note = body.querySelector('#gNote').value.trim().slice(0, 1000); if (note) G.notes[v.id] = note; else delete G.notes[v.id];
      commit('garage'); toast('Guardado en tu garaje.', { type: 'success', duration: 1500 }); closeModal();
    });
    body.querySelector('#gAddPh').addEventListener('click', async () => {
      try {
        const img = await pickImage(); if (!img) return;
        const id = uid('ph'); await putPhoto({ id, blob: img.blob, w: img.width, h: img.height, owner: 'garage:' + v.id, created: new Date().toISOString() });
        (G.photos[v.id] ||= []).push(id); commit('garage'); draw();
      } catch (e) { toast(e.message, { type: 'error' }); }
    });
    body.querySelector('#gPhotos').addEventListener('click', async e => {
      const b = e.target.closest('[data-del]'); if (!b) return;
      G.photos[v.id] = (G.photos[v.id] || []).filter(x => x !== b.dataset.del); await deletePhoto(b.dataset.del); commit('garage'); draw();
    });
  };
  draw();
}
