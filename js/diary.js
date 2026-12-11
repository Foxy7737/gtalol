/**
 * diary.js — Diario personal de partida.
 * Entradas con fecha, notas, capturas propias, misiones, dinero, vehículos,
 * descubrimientos y objetivos futuros. Calendario de actividad, búsqueda,
 * edición, borrado y exportación (JSON o Markdown). Todo queda en este navegador.
 */
import { DB, byId } from './data.js';
import { P, commit, putPhoto, getPhoto, deletePhoto } from './storage.js';
import { esc, fmtDate, fmtMoney, toast, uid, openModal, closeModal, confirmDialog, downloadJSON, downloadText, pickImage, normalize, isHidden } from './ui.js';
import { grantXP, logActivity } from './achievements.js';

const urls = new Set();
const today = () => new Date().toISOString().slice(0, 10);

export function renderDiary(view) {
  const d = P();
  const st = { q: '', day: '', month: today().slice(0, 7) };
  view.innerHTML = `
  <div class="page-head"><div><div class="eyebrow">Tu partida</div><h1>Diario de partida</h1>
  <p>Escribe lo que pasa en tu partida: misiones, dinero, coches, descubrimientos y lo que quieres hacer después. Se guarda solo en este navegador.</p></div>
  <div class="row"><button class="btn btn-primary" id="dNew">＋ Nueva entrada</button><button class="btn" id="dJson">⬇ JSON</button><button class="btn" id="dMd">⬇ Markdown</button></div></div>
  <div class="grid" style="grid-template-columns:minmax(0,1fr) 320px" id="dLayout">
    <div><div class="toolbar"><label class="sr-only" for="dq">Buscar en el diario</label><input id="dq" type="search" placeholder="Buscar en tus entradas…"><span id="dFilter"></span></div><div id="entries" class="stack"></div></div>
    <aside class="card"><div class="row-between"><button class="btn btn-xs" data-mo="-1" aria-label="Mes anterior">‹</button><h2 class="mb-0" id="calTitle" style="font-size:1rem"></h2><button class="btn btn-xs" data-mo="1" aria-label="Mes siguiente">›</button></div>
      <div class="cal mt-1" id="cal"></div><p class="tiny muted mt-1 mb-0">Color = entradas del diario + actividad registrada ese día. Pulsa un día para filtrar.</p></aside>
  </div>`;
  const mq = matchMedia('(max-width: 1000px)');
  const fit = () => { view.querySelector('#dLayout').style.gridTemplateColumns = mq.matches ? '1fr' : 'minmax(0,1fr) 320px'; };
  fit(); mq.addEventListener('change', fit);

  function drawCal() {
    const [y, m] = st.month.split('-').map(Number);
    const first = new Date(y, m - 1, 1); const days = new Date(y, m, 0).getDate();
    const offset = (first.getDay() + 6) % 7;
    const counts = {};
    d.diary.forEach(e => { counts[e.date] = (counts[e.date] || 0) + 2; });
    d.activity.forEach(a => { const k = a.t.slice(0, 10); counts[k] = (counts[k] || 0) + 1; });
    view.querySelector('#calTitle').textContent = first.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
    view.querySelector('#cal').innerHTML = ['L', 'M', 'X', 'J', 'V', 'S', 'D'].map(x => `<span class="dow">${x}</span>`).join('') + '<span class="empty-day"></span>'.repeat(offset) +
      Array.from({ length: days }, (_, i) => { const k = `${st.month}-${String(i + 1).padStart(2, '0')}`; const c = counts[k] || 0; const lv = c === 0 ? 0 : c < 3 ? 1 : c < 6 ? 2 : 3;
        return `<button type="button" data-day="${k}" data-lv="${lv}" class="${k === today() ? 'today' : ''}" aria-pressed="${st.day === k}" aria-label="${i + 1}: ${c ? c + ' registros' : 'sin actividad'}">${i + 1}</button>`; }).join('');
  }
  async function drawEntries() {
    const q = normalize(st.q);
    const list = d.diary.filter(e => (!st.day || e.date === st.day) && (!q || normalize(`${e.title} ${e.text} ${e.discoveries} ${e.goals} ${e.missions}`).includes(q))).sort((a, b) => b.date.localeCompare(a.date) || b.created.localeCompare(a.created));
    view.querySelector('#dFilter').innerHTML = st.day ? `<button class="chip" type="button" data-clearday aria-pressed="true">📅 ${fmtDate(st.day)} ✕</button>` : '';
    const box = view.querySelector('#entries');
    box.innerHTML = list.length ? list.map(e => `<article class="card diary-entry">
      <div class="row-between"><div><div class="eyebrow">${fmtDate(e.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</div><h2 class="mb-0">${esc(e.title || 'Sin título')}</h2></div>
        <div class="row"><button class="btn btn-xs" data-edit="${e.id}">✎ Editar</button><button class="btn btn-xs btn-danger" data-del="${e.id}">Borrar</button></div></div>
      ${e.text ? `<p class="mt-1" style="white-space:pre-wrap">${esc(e.text)}</p>` : ''}
      <dl class="kv">${e.missions ? `<dt>Misiones</dt><dd>${esc(e.missions)}</dd>` : ''}${e.money != null ? `<dt>Dinero</dt><dd>${fmtMoney(e.money)}</dd>` : ''}
        ${e.vehicles?.length ? `<dt>Vehículos</dt><dd>${e.vehicles.map(id => esc(byId('vehicles', id)?.name || id)).join(', ')}</dd>` : ''}
        ${e.discoveries ? `<dt>Descubrimientos</dt><dd>${esc(e.discoveries)}</dd>` : ''}${e.goals ? `<dt>Objetivos</dt><dd>${esc(e.goals)}</dd>` : ''}</dl>
      ${e.photos?.length ? `<div class="photos">${e.photos.map(id => `<span data-ph="${id}"><span class="skeleton" style="display:block;width:86px;height:86px"></span></span>`).join('')}</div>` : ''}</article>`).join('')
      : `<div class="empty">${d.diary.length ? 'No hay entradas con este filtro.' : 'Tu diario está vacío. Escribe tu primera entrada.'}</div>`;
    for (const el of box.querySelectorAll('[data-ph]')) { const r = await getPhoto(el.dataset.ph); if (r && el.isConnected) { const u = URL.createObjectURL(r.blob); urls.add(u); el.innerHTML = `<img src="${u}" alt="Captura de la entrada" loading="lazy">`; } }
  }
  const drawAll = () => { drawCal(); drawEntries(); };
  drawAll();

  view.querySelector('#dq').addEventListener('input', e => { st.q = e.target.value; drawEntries(); });
  view.querySelector('#cal').addEventListener('click', e => { const b = e.target.closest('[data-day]'); if (!b) return; st.day = st.day === b.dataset.day ? '' : b.dataset.day; drawAll(); });
  view.querySelectorAll('[data-mo]').forEach(b => b.addEventListener('click', () => { const [y, m] = st.month.split('-').map(Number); const nd = new Date(y, m - 1 + Number(b.dataset.mo), 1); st.month = `${nd.getFullYear()}-${String(nd.getMonth() + 1).padStart(2, '0')}`; drawCal(); }));
  view.querySelector('#dFilter').addEventListener('click', e => { if (e.target.closest('[data-clearday]')) { st.day = ''; drawAll(); } });
  view.querySelector('#dNew').addEventListener('click', () => editEntry(null, drawAll));
  view.querySelector('#entries').addEventListener('click', async e => {
    const ed = e.target.closest('[data-edit]'); const del = e.target.closest('[data-del]');
    if (ed) editEntry(d.diary.find(x => x.id === ed.dataset.edit), drawAll);
    if (del) {
      const en = d.diary.find(x => x.id === del.dataset.del);
      if (await confirmDialog(`¿Borrar la entrada «${esc(en.title || 'Sin título')}» y sus capturas?`, { title: 'Borrar entrada', okText: 'Borrar', danger: true })) {
        for (const id of en.photos || []) await deletePhoto(id);
        d.diary.splice(d.diary.indexOf(en), 1); commit('diary'); drawAll();
      }
    }
  });
  view.querySelector('#dJson').addEventListener('click', () => downloadJSON({ app: 'leonida-hub', kind: 'diary', exported: new Date().toISOString(), entries: d.diary }, 'leonida-diario.json'));
  view.querySelector('#dMd').addEventListener('click', () => {
    const md = ['# Diario de partida · Leonida Hub', ''].concat(...[...d.diary].sort((a, b) => a.date.localeCompare(b.date)).map(e => [
      `## ${e.date} · ${e.title || 'Sin título'}`, '', e.text || '', '',
      e.missions ? `- **Misiones:** ${e.missions}` : '', e.money != null ? `- **Dinero:** ${e.money} $` : '',
      e.vehicles?.length ? `- **Vehículos:** ${e.vehicles.map(id => byId('vehicles', id)?.name || id).join(', ')}` : '',
      e.discoveries ? `- **Descubrimientos:** ${e.discoveries}` : '', e.goals ? `- **Objetivos:** ${e.goals}` : '', ''].filter((l, i, a) => l !== '' || a[i - 1] !== ''))).join('\n');
    downloadText(md, 'leonida-diario.md', 'text/markdown');
  });
  return () => { mq.removeEventListener('change', fit); urls.forEach(u => URL.revokeObjectURL(u)); urls.clear(); };
}

function editEntry(entry, done) {
  const d = P();
  const e = entry ? structuredClone(entry) : { id: uid('dy'), date: today(), title: '', text: '', missions: '', money: null, vehicles: [], discoveries: '', goals: '', photos: [], created: new Date().toISOString() };
  const vehicles = DB.vehicles.filter(v => !isHidden(v.spoiler));
  const body = openModal(entry ? 'Editar entrada' : 'Nueva entrada', `<form class="stack" id="dForm" novalidate>
    <div class="grid grid-2"><label class="field" for="fDate">Fecha<input id="fDate" type="date" required value="${esc(e.date)}"></label>
      <label class="field" for="fTitle">Título<input id="fTitle" maxlength="100" value="${esc(e.title)}" placeholder="Ej.: Primer golpe en Vice City" autofocus></label></div>
    <label class="field" for="fText">Notas<textarea id="fText" maxlength="5000" rows="5">${esc(e.text)}</textarea></label>
    <div class="grid grid-2"><label class="field" for="fMis">Misiones realizadas<input id="fMis" maxlength="300" value="${esc(e.missions)}"></label>
      <label class="field" for="fMoney">Dinero registrado ($)<input id="fMoney" type="number" min="0" step="1" value="${e.money ?? ''}"></label></div>
    <label class="field" for="fVeh">Vehículos conseguidos<select id="fVeh" multiple size="5">${vehicles.map(v => `<option value="${v.id}" ${e.vehicles.includes(v.id) ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select><small>Ctrl/Cmd + clic para elegir varios.</small></label>
    <label class="field" for="fDisc">Descubrimientos<input id="fDisc" maxlength="300" value="${esc(e.discoveries)}"></label>
    <label class="field" for="fGoals">Objetivos futuros<input id="fGoals" maxlength="300" value="${esc(e.goals)}"></label>
    <div><span class="small">Capturas (${e.photos.length})</span> <button class="btn btn-sm" type="button" id="fPh">📷 Añadir captura</button> <span class="tiny muted">Se guardan solo en este navegador.</span></div>
    <div class="modal-actions"><button class="btn" type="button" data-cancel>Cancelar</button><button class="btn btn-primary" type="submit">Guardar</button></div></form>`, { wide: true });
  const f = body.querySelector('#dForm');
  const added = [];
  f.querySelector('[data-cancel]').addEventListener('click', async () => { for (const id of added) await deletePhoto(id); closeModal(); });
  f.querySelector('#fPh').addEventListener('click', async ev => {
    try { const img = await pickImage(); if (!img) return; const id = uid('ph'); await putPhoto({ id, blob: img.blob, owner: 'diary', created: new Date().toISOString() }); e.photos.push(id); added.push(id); ev.target.previousElementSibling.textContent = `Capturas (${e.photos.length})`; toast('Captura añadida.', { type: 'success', duration: 1200 }); }
    catch (err) { toast(err.message, { type: 'error' }); }
  });
  f.addEventListener('submit', ev => {
    ev.preventDefault();
    const date = f.querySelector('#fDate').value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { toast('Elige una fecha válida.', { type: 'error' }); return; }
    const money = f.querySelector('#fMoney').value;
    Object.assign(e, { date, title: f.querySelector('#fTitle').value.trim().slice(0, 100), text: f.querySelector('#fText').value.slice(0, 5000), missions: f.querySelector('#fMis').value.trim().slice(0, 300),
      money: money === '' ? null : Math.max(0, Math.round(Number(money)) || 0), vehicles: [...f.querySelector('#fVeh').selectedOptions].map(o => o.value),
      discoveries: f.querySelector('#fDisc').value.trim().slice(0, 300), goals: f.querySelector('#fGoals').value.trim().slice(0, 300), updated: new Date().toISOString() });
    if (entry) Object.assign(entry, e); else { d.diary.push(e); logActivity('note', e.id, `Nueva entrada del diario: ${e.title || e.date}`); }
    commit('diary'); closeModal(); done();
    if (!entry) grantXP('diary:' + e.date, 20, 'Entrada del diario');
    toast('Entrada guardada.', { type: 'success', duration: 1500 });
  });
}
