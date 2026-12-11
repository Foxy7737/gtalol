/**
 * tools.js — Herramientas personales y ajustes:
 * planificador de compras, generador de objetivos, bloc de notas, favoritos,
 * registro de horas, copia de seguridad (exportar/importar/restablecer)
 * y página de ajustes (tema, spoilers, movimiento, plataforma, instalación).
 */
import { DB, places, byId } from './data.js';
import { P, commit, settings, saveSettings, exportAll, importAll, resetActiveProfile, resetEverything, activeProfile, storageUsageKB } from './storage.js';
import { esc, fmtMoney, fmtNum, fmtDate, uid, toast, confirmDialog, formDialog, downloadJSON, pickJSONFile, makeChart, PALETTE, tabBar, wireTabs, bar, animateBars, pct, SPOILER_MODES, spoilerModeValue, currentChapter, isHidden } from './ui.js';
import { recommendations, totalHours } from './progress.js';

/** Temas visuales disponibles (theme = modo base claro/oscuro). */
/** Temas visuales (los ids antiguos se conservan para no perder la elección del usuario). */
export const PALETTES = [
  { id: 'sunset', theme: 'dark', name: 'Vice City Sunset', sw: 'linear-gradient(135deg,#0b0614 30%,#ff2e88 60%,#ff8a3d)' },
  { id: 'midnight', theme: 'dark', name: 'Vice City Midnight', sw: 'linear-gradient(135deg,#050914 30%,#5b6cff 65%,#4de1ff)' },
  { id: 'neon', theme: 'dark', name: 'Neon Night', sw: 'linear-gradient(135deg,#07000f 30%,#ff00aa 60%,#00fff0)' },
  { id: 'keys', theme: 'dark', name: 'Leonida Keys', sw: 'linear-gradient(135deg,#04161c 30%,#3ff2d6 60%,#ff7a6b)' },
  { id: 'grassrivers', theme: 'dark', name: 'Grassrivers', sw: 'linear-gradient(135deg,#0b130a 30%,#8bd17c 60%,#e8b04a)' },
  { id: 'gellhorn', theme: 'dark', name: 'Port Gellhorn', sw: 'linear-gradient(135deg,#121212 30%,#e8743b 60%,#7fb6d6)' },
  { id: 'kalaga', theme: 'dark', name: 'Monte Kalaga', sw: 'linear-gradient(135deg,#0c1411 30%,#7cc6a8 60%,#d9825b)' },
  { id: 'ocean', theme: 'dark', name: 'Ocean Blue', sw: 'linear-gradient(135deg,#071a26 30%,#ff8fc7 60%,#6ff0e0)' },
  { id: 'classic', theme: 'dark', name: 'Classic Vice City', sw: 'linear-gradient(135deg,#12051f 30%,#ff4fd8 60%,#3ff3ff)' },
  { id: 'gold', theme: 'dark', name: 'Gold Collector', sw: 'linear-gradient(135deg,#0a0805 35%,#b8892b 60%,#ffd76a)' },
  { id: 'amoled', theme: 'dark', name: 'Black Edition', sw: 'linear-gradient(135deg,#000 55%,#ff2e88)' },
  { id: 'light', theme: 'light', name: 'Tropical Day (claro)', sw: 'linear-gradient(135deg,#fff6fb 45%,#ff2e88 75%,#19e6d4)' },
  { id: 'custom', theme: 'dark', name: 'Personalizado', sw: 'conic-gradient(#ff2e88,#ffd23f,#19e6d4,#8b3dff,#ff2e88)' }
];
const CUSTOM_KEYS = [['a', 'Acento', '#ff2e88'], ['b', 'Secundario', '#19e6d4'], ['c', 'Terciario', '#ff8a3d'], ['gold', 'Dorado', '#ffcf5a'], ['bg', 'Fondo', '#0b0614'], ['surface', 'Tarjetas', '#1a1030'], ['text', 'Texto', '#f6f0ff']];
const isPal = p => p.id === 'light' ? settings.theme === 'light' : (settings.theme !== 'light' && (settings.palette || 'sunset') === p.id);

export function renderTools(view, param) {
  const d = P();
  const TABS = ['Compras', 'Objetivos', 'Notas', 'Favoritos', 'Horas', 'Comparadores', 'Copia de seguridad'];
  const start = Math.max(0, ['compras', 'objetivos', 'notas', 'favoritos', 'horas', 'comparadores', 'copia'].indexOf(param || ''));
  view.innerHTML = `
  <div class="page-head"><div><div class="eyebrow">Tu caja de herramientas</div><h1>Herramientas</h1>
  <p>Todo se guarda en este navegador, en el perfil «${esc(activeProfile().name)}». Exporta una copia de vez en cuando.</p></div></div>
  ${tabBar(TABS, 'Herramientas', start)}

  <div data-panel="0" ${start !== 0 ? 'hidden' : ''}>
    <div class="grid" style="grid-template-columns:minmax(0,1fr) 340px" data-split>
      <div class="card"><h2>Mi lista de compras</h2>
        <div class="row mb-2"><label class="field" for="budget" style="flex:1">Presupuesto disponible ($)<input id="budget" type="number" min="0" step="100" value="${d.shoppingBudget || ''}" placeholder="Tu dinero en el juego"></label></div>
        <div id="shopSummary"></div>
        <ul class="checklist mt-2" id="shopList"></ul>
        <form class="row mt-2" id="shopForm"><input id="shopName" type="text" maxlength="80" placeholder="Artículo propio" aria-label="Artículo" style="flex:2"><input id="shopPrice" type="number" min="0" step="1" placeholder="Precio" aria-label="Precio" style="flex:1"><button class="btn btn-sm" type="submit">Añadir</button></form>
        <p class="tiny muted mt-1">Los precios que añades tú son tuyos: la web no los verifica.</p></div>
      <div class="card"><h3>Añadir precios verificados</h3><p class="tiny muted">Solo artículos con precio documentado en la guía base.</p><input id="presetQ" type="search" placeholder="Filtrar…" aria-label="Filtrar artículos"><ul class="checklist mt-1" id="presets" style="max-height:420px;overflow:auto"></ul></div>
    </div>
  </div>

  <div data-panel="1" ${start !== 1 ? 'hidden' : ''}>
    <div class="grid grid-2">
      <div class="card"><h2>Mis objetivos</h2>
        <form class="row mb-2" id="goalForm"><input id="goalText" type="text" maxlength="160" placeholder="Nuevo objetivo…" aria-label="Nuevo objetivo" style="flex:1"><button class="btn btn-sm" type="submit">Añadir</button></form>
        <ul class="checklist" id="goalList"></ul></div>
      <div class="card"><h2>Generador de objetivos</h2><p class="small muted">Propuestas basadas en lo que aún no has registrado (misiones, perdibles, 100 %, trofeos…).</p>
        <ul class="checklist" id="goalIdeas"></ul><button class="btn btn-sm mt-1" id="regen">↻ Actualizar propuestas</button></div>
    </div>
  </div>

  <div data-panel="2" ${start !== 2 ? 'hidden' : ''}>
    <div class="card"><div class="row-between"><h2 class="mb-0">Bloc de notas</h2><span class="tiny muted" id="noteState">Guardado</span></div>
      <label class="sr-only" for="notes">Notas</label><textarea id="notes" class="note-area mt-1" maxlength="20000" placeholder="Apunta ubicaciones, combinaciones, recordatorios…">${esc(d.notes || '')}</textarea>
      <p class="tiny muted"><span id="noteCount">0</span> / 20.000 caracteres · se guarda automáticamente</p></div>
  </div>

  <div data-panel="3" ${start !== 3 ? 'hidden' : ''}><div class="grid grid-2" id="favs"></div></div>

  <div data-panel="4" ${start !== 4 ? 'hidden' : ''}>
    <div class="grid grid-2">
      <div class="card"><h2>Registro de horas</h2>
        <form class="form-grid" id="hourForm"><label class="field" for="hDate">Fecha<input id="hDate" type="date" required value="${new Date().toISOString().slice(0, 10)}"></label>
        <label class="field" for="hHours">Horas<input id="hHours" type="number" min="0.25" max="24" step="0.25" required placeholder="2"></label>
        <label class="field" for="hNote">Nota<input id="hNote" type="text" maxlength="80" placeholder="Capítulo 2, golpes…"></label><button class="btn btn-primary" type="submit">Registrar</button></form>
        <p class="mt-2"><strong id="hTotal"></strong></p><div class="table-wrap"><table><thead><tr><th>Fecha</th><th class="num">Horas</th><th>Nota</th><th></th></tr></thead><tbody id="hList"></tbody></table></div></div>
      <div class="card"><h2>Horas por día</h2><div class="chart-box"><canvas id="hChart" role="img" aria-label="Horas jugadas por día"></canvas></div></div>
    </div>
  </div>

  <div data-panel="5" ${start !== 5 ? 'hidden' : ''}>
    <div class="grid grid-2">
      <a class="card card-hover quick-link" href="#/vehiculos"><span class="q-ico">🚗</span><strong>Comparador de vehículos</strong><small>Elige hasta 4 vehículos con «⇄ Comparar» en el catálogo.</small></a>
      <a class="card card-hover quick-link" href="#/armas"><span class="q-ico">🎯</span><strong>Comparador de armas</strong><small>Elige hasta 4 armas con «⇄ Comparar» en el catálogo.</small></a>
      <a class="card card-hover quick-link" href="#/economia"><span class="q-ico">🏦</span><strong>Calculadora de ahorro</strong><small>Cuánto te falta y cuánto tardarás.</small></a>
      <a class="card card-hover quick-link" href="#/100"><span class="q-ico">✅</span><strong>Checklist del 100 %</strong><small>Incluye tu checklist personalizada.</small></a>
    </div>
  </div>

  <div data-panel="6" ${start !== 6 ? 'hidden' : ''}>
    <div class="grid grid-2">
      <div class="card"><h2>Exportar e importar</h2><p class="small">El archivo JSON incluye todos tus perfiles y ajustes. Guárdalo para pasar tu progreso a otro dispositivo.</p>
        <div class="row"><button class="btn btn-primary" id="exp">⬇ Exportar progreso</button><button class="btn" id="impR">⬆ Importar (sustituir)</button><button class="btn" id="impM">⬆ Importar (añadir perfiles)</button></div>
        <p class="tiny muted mt-1">Espacio usado: ${storageUsageKB()} KB en LocalStorage.</p></div>
      <div class="card"><h2>Restablecer</h2><p class="small">Estas acciones no se pueden deshacer. Exporta antes una copia.</p>
        <div class="row"><button class="btn btn-danger" id="rstP">Borrar el progreso del perfil activo</button><button class="btn btn-danger" id="rstA">Borrar TODO (perfiles, ajustes y ediciones)</button></div></div>
    </div>
  </div>`;
  wireTabs(view, i => { if (i === 4) drawHours(); });
  const mq = matchMedia('(max-width: 1000px)');
  const fit = () => view.querySelectorAll('[data-split]').forEach(el => { el.style.gridTemplateColumns = mq.matches ? '1fr' : 'minmax(0,1fr) 340px'; });
  fit(); mq.addEventListener('change', fit);

  /* ----- Compras ----- */
  const presets = [
    ...DB.guide.economy.fixedPrices.map(f => ({ key: 'fp-' + f.name, name: f.name, price: f.price })),
    ...places().filter(p => p.price).map(p => ({ key: 'pl-' + p.id, name: p.name, price: p.price })),
    ...DB.vehicles.filter(v => v.price).map(v => ({ key: 'v-' + v.id, name: `${v.name} (${(v.priceLabel || 'precio').toLowerCase()})`, price: v.price })),
    ...DB.weapons.filter(w => w.price).map(w => ({ key: 'w-' + w.id, name: `${w.name} (${w.category})`, price: w.price }))
  ];
  function drawShop() {
    const total = d.shopping.reduce((s, i) => s + (Number(i.price) || 0), 0);
    const pendingSum = d.shopping.filter(i => !i.bought).reduce((s, i) => s + (Number(i.price) || 0), 0);
    const budget = Number(d.shoppingBudget) || 0;
    view.querySelector('#shopSummary').innerHTML = `<div class="grid grid-3"><div class="stat"><span class="stat-value">${fmtMoney(total)}</span><span class="stat-label">total de la lista</span></div>
      <div class="stat"><span class="stat-value">${fmtMoney(pendingSum)}</span><span class="stat-label">por comprar</span></div>
      <div class="stat"><span class="stat-value" style="color:${budget - pendingSum < 0 ? 'var(--red)' : 'var(--green)'}">${budget ? fmtMoney(budget - pendingSum) : '—'}</span><span class="stat-label">${budget ? (budget - pendingSum < 0 ? 'te falta' : 'te sobra') : 'indica tu presupuesto'}</span></div></div>
      ${budget ? bar(pct(Math.min(budget, pendingSum), pendingSum || 1), 'teal') : ''}`;
    animateBars(view.querySelector('#shopSummary'));
    view.querySelector('#shopList').innerHTML = d.shopping.length ? d.shopping.map(i => `<li class="${i.bought ? 'done' : ''}"><input type="checkbox" data-buy="${i.id}" ${i.bought ? 'checked' : ''} aria-label="Comprado"><span class="cl-text" style="flex:1">${esc(i.name)}</span><strong>${i.price != null ? fmtMoney(i.price) : '—'}</strong><button class="btn btn-xs" data-del="${i.id}" aria-label="Quitar ${esc(i.name)}">✕</button></li>`).join('') : '<li class="muted small">Tu lista está vacía. Añade artículos verificados o propios.</li>';
  }
  function drawPresets() {
    const q = view.querySelector('#presetQ').value.toLowerCase();
    view.querySelector('#presets').innerHTML = presets.filter(p => !q || p.name.toLowerCase().includes(q)).map(p => `<li><span class="cl-text small" style="flex:1">${esc(p.name)}</span><span class="small">${fmtMoney(p.price)}</span><button class="btn btn-xs" data-add="${esc(p.key)}" aria-label="Añadir ${esc(p.name)}">＋</button></li>`).join('');
  }
  drawShop(); drawPresets();
  view.querySelector('#presetQ').addEventListener('input', drawPresets);
  view.querySelector('#presets').addEventListener('click', e => { const b = e.target.closest('[data-add]'); if (!b) return; const p = presets.find(x => x.key === b.dataset.add); d.shopping.push({ id: uid('s'), name: p.name, price: p.price, bought: false, verified: true }); commit('shopping'); drawShop(); toast(`«${p.name}» añadido.`, { duration: 1500 }); });
  view.querySelector('#shopList').addEventListener('change', e => { const id = e.target.dataset.buy; if (!id) return; const i = d.shopping.find(x => x.id === id); i.bought = e.target.checked; commit('shopping'); drawShop(); });
  view.querySelector('#shopList').addEventListener('click', e => { const b = e.target.closest('[data-del]'); if (!b) return; d.shopping = d.shopping.filter(x => x.id !== b.dataset.del); commit('shopping'); drawShop(); });
  view.querySelector('#budget').addEventListener('change', e => { d.shoppingBudget = Math.max(0, Number(e.target.value) || 0); commit('shopping'); drawShop(); });
  view.querySelector('#shopForm').addEventListener('submit', e => {
    e.preventDefault(); const n = view.querySelector('#shopName').value.trim(); const pr = view.querySelector('#shopPrice').value;
    if (!n) return toast('Escribe el nombre del artículo.', { type: 'error' });
    d.shopping.push({ id: uid('s'), name: n, price: pr === '' ? null : Math.max(0, Number(pr)), bought: false, verified: false }); commit('shopping'); e.target.reset(); drawShop();
  });

  /* ----- Objetivos ----- */
  function drawGoals() {
    view.querySelector('#goalList').innerHTML = d.goals.length ? d.goals.map(g => `<li class="${g.done ? 'done' : ''}"><input type="checkbox" data-g="${g.id}" ${g.done ? 'checked' : ''} aria-label="Hecho"><span class="cl-text" style="flex:1">${esc(g.text)}${g.source === 'generado' ? ' <span class="badge">sugerido</span>' : ''}</span><button class="btn btn-xs" data-gdel="${g.id}" aria-label="Borrar objetivo">✕</button></li>`).join('') : '<li class="muted small">Sin objetivos todavía.</li>';
  }
  function drawIdeas() {
    const have = new Set(d.goals.map(g => g.text));
    const ideas = recommendations(8).filter(r => !have.has(r.text) && !isHidden(r.spoiler));
    view.querySelector('#goalIdeas').innerHTML = ideas.length ? ideas.map((r, i) => `<li><span aria-hidden="true">${r.icon}</span><span class="cl-text small" style="flex:1">${esc(r.text)}</span><button class="btn btn-xs" data-idea="${i}">＋ Añadir</button></li>`).join('') : '<li class="muted small">No hay propuestas nuevas: ¡vas muy bien!</li>';
    view.querySelector('#goalIdeas').ideas = ideas;
  }
  drawGoals(); drawIdeas();
  view.querySelector('#goalForm').addEventListener('submit', e => { e.preventDefault(); const t = view.querySelector('#goalText').value.trim(); if (!t) return; d.goals.push({ id: uid('g'), text: t, done: false, created: new Date().toISOString(), source: 'manual' }); commit('goal'); e.target.reset(); drawGoals(); });
  view.querySelector('#goalList').addEventListener('change', e => { const g = d.goals.find(x => x.id === e.target.dataset.g); if (!g) return; g.done = e.target.checked; commit('goal'); drawGoals(); });
  view.querySelector('#goalList').addEventListener('click', e => { const b = e.target.closest('[data-gdel]'); if (!b) return; d.goals = d.goals.filter(x => x.id !== b.dataset.gdel); commit('goal'); drawGoals(); drawIdeas(); });
  view.querySelector('#goalIdeas').addEventListener('click', e => { const b = e.target.closest('[data-idea]'); if (!b) return; const r = e.currentTarget.ideas[Number(b.dataset.idea)]; d.goals.push({ id: uid('g'), text: r.text, done: false, created: new Date().toISOString(), source: 'generado' }); commit('goal'); drawGoals(); drawIdeas(); });
  view.querySelector('#regen').addEventListener('click', drawIdeas);

  /* ----- Notas ----- */
  const notes = view.querySelector('#notes'); const noteState = view.querySelector('#noteState'); const noteCount = view.querySelector('#noteCount');
  noteCount.textContent = fmtNum(notes.value.length);
  let nt = null;
  notes.addEventListener('input', () => { noteState.textContent = 'Guardando…'; noteCount.textContent = fmtNum(notes.value.length); clearTimeout(nt); nt = setTimeout(() => { d.notes = notes.value; commit('notes'); noteState.textContent = 'Guardado'; }, 500); });

  /* ----- Favoritos ----- */
  const favList = (ids, ds, route) => ids.length ? `<ul>${ids.map(id => { const x = byId(ds, id); return x ? `<li><a href="#/${route}/${x.id}">${esc(x.name)}</a> <span class="tiny muted">${esc(x.category || '')}</span></li>` : ''; }).join('')}</ul>` : '<p class="muted small">Ninguno todavía. Usa el botón ♡ en el catálogo.</p>';
  view.querySelector('#favs').innerHTML = `<div class="card"><h2>Vehículos favoritos</h2>${favList(Object.keys(d.vehicles.fav), 'vehicles', 'vehiculos')}</div><div class="card"><h2>Armas favoritas</h2>${favList(Object.keys(d.weapons.fav), 'weapons', 'armas')}</div>`;

  /* ----- Horas ----- */
  let hChart = null;
  async function drawHours() {
    const rows = [...d.hours].sort((a, b) => b.date.localeCompare(a.date));
    view.querySelector('#hTotal').textContent = `Total registrado: ${fmtNum(totalHours())} h`;
    view.querySelector('#hList').innerHTML = rows.length ? rows.map(h => `<tr><td>${fmtDate(h.date)}</td><td class="num">${fmtNum(h.hours)}</td><td>${esc(h.note || '')}</td><td><button class="btn btn-xs" data-hdel="${h.id}" aria-label="Borrar registro">✕</button></td></tr>`).join('') : '<tr><td colspan="4" class="muted">Sin registros.</td></tr>';
    const byDay = {}; d.hours.forEach(h => { byDay[h.date] = (byDay[h.date] || 0) + Number(h.hours); });
    const days = Object.keys(byDay).sort().slice(-30);
    if (hChart) { hChart.destroy(); hChart = null; }
    const canvas = view.querySelector('#hChart');
    if (canvas.offsetParent === null) return; // pestaña oculta: se dibuja al abrirla
    hChart = await makeChart(canvas, { type: 'bar', data: { labels: days.map(x => fmtDate(x, { day: 'numeric', month: 'short' })), datasets: [{ label: 'Horas', data: days.map(x => byDay[x]), backgroundColor: PALETTE[1], borderRadius: 6 }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } } });
  }
  drawHours();
  view.querySelector('#hourForm').addEventListener('submit', e => {
    e.preventDefault(); const h = Number(view.querySelector('#hHours').value); const date = view.querySelector('#hDate').value;
    if (!date || !(h > 0) || h > 24) return toast('Indica una fecha y entre 0,25 y 24 horas.', { type: 'error' });
    d.hours.push({ id: uid('h'), date, hours: h, note: view.querySelector('#hNote').value.trim() }); commit('hours');
    view.querySelector('#hHours').value = ''; view.querySelector('#hNote').value = ''; drawHours(); toast('Horas registradas.', { type: 'success', duration: 1500 });
  });
  view.querySelector('#hList').addEventListener('click', e => { const b = e.target.closest('[data-hdel]'); if (!b) return; d.hours = d.hours.filter(x => x.id !== b.dataset.hdel); commit('hours'); drawHours(); });

  /* ----- Copia de seguridad ----- */
  view.querySelector('#exp').addEventListener('click', () => {
    d.stats.exports = (d.stats.exports || 0) + 1; commit('export');
    setTimeout(() => { downloadJSON(exportAll(), `leonida-hub-progreso-${new Date().toISOString().slice(0, 10)}.json`); toast('Copia exportada.', { type: 'success' }); }, 300);
  });
  const doImport = async mode => {
    try {
      const obj = await pickJSONFile(); if (!obj) return;
      if (mode === 'replace' && !(await confirmDialog('Se sustituirán todos tus perfiles actuales por los del archivo. ¿Continuar?', { title: 'Importar y sustituir', okText: 'Sustituir', danger: true }))) return;
      const n = importAll(obj, mode); toast(`${n} perfil(es) importado(s).`, { type: 'success' });
    } catch (err) { toast(err.message, { type: 'error' }); }
  };
  view.querySelector('#impR').addEventListener('click', () => doImport('replace'));
  view.querySelector('#impM').addEventListener('click', () => doImport('merge'));
  view.querySelector('#rstP').addEventListener('click', async () => {
    if (await confirmDialog(`Se borrará todo el progreso del perfil «${esc(activeProfile().name)}». No se puede deshacer.`, { title: 'Borrar progreso del perfil', okText: 'Borrar', danger: true })) { resetActiveProfile(); toast('Perfil restablecido.'); }
  });
  view.querySelector('#rstA').addEventListener('click', async () => {
    if (await confirmDialog('Se borrarán TODOS los perfiles, ajustes y ediciones locales de este navegador. No se puede deshacer.', { title: 'Borrar todo', okText: 'Borrar todo', danger: true })) { await resetEverything(); location.reload(); }
  });

  return () => { mq.removeEventListener('change', fit); clearTimeout(nt); if (notes.value !== d.notes) { d.notes = notes.value; commit('notes'); } };
}

/* ================= Ajustes ================= */
export function renderSettings(view) {
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  view.innerHTML = `
  <div class="page-head"><div><div class="eyebrow">Preferencias</div><h1>Ajustes</h1><p>Se guardan en este navegador.</p></div></div>
  <div class="card stack"><h2>Tema visual</h2>
    <div class="palette-grid" id="palettes">${PALETTES.map(p => `<button type="button" data-pal="${p.id}" data-th="${p.theme}" aria-pressed="${isPal(p)}"><div class="sw" style="background:${p.sw}"></div><span>${p.name}</span></button>`).join('')}</div>
    <div class="card card-tight" id="customBox" ${settings.palette === 'custom' ? '' : 'hidden'}>
      <h3 class="mb-1">Editor de tema personalizado</h3>
      <div class="row" style="flex-wrap:wrap">${CUSTOM_KEYS.map(([k, l, def]) => `<label class="field" for="cc-${k}">${l}<input type="color" id="cc-${k}" data-cc="${k}" value="${esc(settings.customColors?.[k] || def)}"></label>`).join('')}</div>
      <p class="tiny muted mb-1" id="ccContrast"></p>
      <div class="row"><button class="btn btn-sm" type="button" id="ccReset">Restablecer colores</button><button class="btn btn-sm" type="button" id="ccExport">Copiar código del tema</button><button class="btn btn-sm" type="button" id="ccImport">Pegar código</button></div>
    </div>
    <div class="card card-tight stack">
      <label class="check"><input type="checkbox" id="autoOn" ${settings.autoTheme?.on ? 'checked' : ''}> <span><strong>Modo automático según la hora local</strong><br><span class="tiny muted">Cambia solo entre un tema de día y uno de noche.</span></span></label>
      <div class="row" id="autoBox" style="flex-wrap:wrap" ${settings.autoTheme?.on ? '' : 'hidden'}>
        <label class="field" for="autoDay">Tema de día<select id="autoDay">${PALETTES.filter(p => p.id !== 'custom').map(p => `<option value="${p.id}">${p.name}</option>`).join('')}</select></label>
        <label class="field" for="autoNight">Tema de noche<select id="autoNight">${PALETTES.filter(p => p.id !== 'custom').map(p => `<option value="${p.id}">${p.name}</option>`).join('')}</select></label>
        <label class="field" for="autoFrom">Día desde<input id="autoFrom" type="number" min="0" max="23" value="${settings.autoTheme?.dayFrom ?? 8}" style="width:80px"></label>
        <label class="field" for="autoTo">Noche desde<input id="autoTo" type="number" min="0" max="23" value="${settings.autoTheme?.nightFrom ?? 20}" style="width:80px"></label>
      </div>
      <label class="check"><input type="checkbox" id="hcOn" ${settings.contrast === 'high' ? 'checked' : ''}> <span><strong>Alto contraste</strong><br><span class="tiny muted">Textos y bordes más marcados, sin brillos de fondo.</span></span></label>
    </div>
    <div class="grid grid-2">
      <div><span class="small">Tamaño del texto</span><div class="seg mt-1" data-seg="fontScale">${[[0.9, 'Pequeño'], [1, 'Normal'], [1.1, 'Grande'], [1.25, 'Muy grande']].map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${Number(settings.fontScale || 1) === v}">${l}</button>`).join('')}</div></div>
      <div><span class="small">Animaciones</span><div class="seg mt-1" data-seg="motion">${[['full', 'Completas'], ['soft', 'Suaves'], ['none', 'Ninguna']].map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${(settings.reduceMotion ? 'none' : settings.motion || 'full') === v}">${l}</button>`).join('')}</div></div>
      <div><span class="small">Fondo</span><div class="seg mt-1" data-seg="background">${[['scene', 'Cinematográfico'], ['gradient', 'Degradado'], ['plain', 'Liso']].map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${(settings.background || 'scene') === v}">${l}</button>`).join('')}</div></div>
      <div><span class="small">Densidad de tarjetas</span><div class="seg mt-1" data-seg="density">${[['comfortable', 'Cómoda'], ['compact', 'Compacta']].map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${(settings.density || 'comfortable') === v}">${l}</button>`).join('')}</div></div>
    </div>
    <p class="tiny muted mb-0">Todo se guarda automáticamente en este navegador.</p>
  </div>
  <div class="grid grid-2 mt-2">
    <div class="card stack"><h2>Plataforma</h2>
      <label class="field" for="sPlat">Plataforma principal<select id="sPlat"><option value="ps">PlayStation 5</option><option value="xbox">Xbox Series X|S</option></select><small>Ajusta controles y trofeos/logros.</small></label></div>
    <div class="card stack"><h2>Spoilers</h2>
      <p class="small">Se aplica a toda la web: buscador, avisos, recomendaciones, mapa, personajes, misiones, asistente, noticias y logros. Lo bloqueado aparece desenfocado con un botón para mostrarlo.</p>
      ${SPOILER_MODES.map(m => `<label class="check"><input type="radio" name="sp" value="${m.v}" ${spoilerModeValue() === m.v ? 'checked' : ''}> <span><strong>${m.name}</strong><br><span class="tiny muted">${m.help}</span></span></label>`).join('')}
      <p class="tiny muted mb-0">«Hasta mi capítulo» usa el capítulo de tu partida activa (${currentChapter()}). Puedes fijarlo en <a href="#/partidas">Partidas</a>.</p></div>
    <div class="card stack"><h2>Instalar la app</h2>
      ${standalone ? '<p class="small">✓ Ya estás usando Leonida Hub como app instalada.</p>' : `<p class="small">Instálala para abrirla como una app y usarla sin conexión.</p><button class="btn btn-primary" id="install" ${window.__deferredInstall ? '' : 'disabled'}>⬇ Instalar Leonida Hub</button>
      <p class="tiny muted" id="installHelp">${window.__deferredInstall ? '' : 'Si el botón está desactivado: en Chrome/Edge usa el icono de instalar de la barra de direcciones; en Android, «Añadir a pantalla de inicio».'}</p>`}
      ${ios ? '<div class="callout info"><span class="callout-ico"></span><p>En iPhone/iPad: abre la web en Safari, pulsa <strong>Compartir</strong> y elige <strong>Añadir a pantalla de inicio</strong>.</p></div>' : ''}</div>
    <div class="card stack"><h2>Sin conexión y actualizaciones</h2>
      <p class="small" id="swState">Comprobando el modo sin conexión…</p>
      <div class="row"><button class="btn" id="checkUpd">↻ Buscar actualizaciones</button><button class="btn" id="clearCache">Vaciar caché sin conexión</button></div>
      <p class="tiny muted">Versión de la web: ${esc(DB.meta.webVersion)} · datos hasta el ${fmtDate(DB.meta.dataCutoff)} · ${storageUsageKB()} KB de progreso guardado.</p></div>
    <div class="card stack"><h2>Almacenamiento del dispositivo</h2>
      <div id="stoInfo" class="small">Calculando…</div>
      <div class="row"><button class="btn btn-sm" type="button" id="stoPersist">Pedir almacenamiento persistente</button><button class="btn btn-sm" type="button" id="stoRefresh">↻ Recalcular</button></div>
      <p class="tiny muted mb-0">«Vaciar caché sin conexión» solo borra los archivos de la web guardados para usarla offline; tu progreso (LocalStorage) y tus fotos (IndexedDB) no se tocan.</p></div>
    <div class="card stack"><h2>Navegación en el móvil</h2>
      <div class="seg" role="group" aria-label="Botón Más de la barra inferior"><button type="button" data-nav="menu" aria-pressed="${settings.navMode !== 'phone'}">Menú clásico</button><button type="button" data-nav="phone" aria-pressed="${settings.navMode === 'phone'}">Teléfono de Leonida Hub</button></div>
      <p class="tiny muted mb-0">Elige qué abre el botón «Más» de la barra inferior en pantallas pequeñas.</p></div>
    <div class="card stack"><h2>Menú: favoritos e intro</h2>
      <p class="small mb-0">Las secciones marcadas aparecen arriba del menú lateral, en «★ Favoritos» (máximo 8).</p>
      <div id="navFavBox" class="chips" role="group" aria-label="Secciones favoritas del menú"><span class="tiny muted">Cargando…</span></div>
      <label class="check"><input type="checkbox" id="introOn" ${settings.introEnabled !== false ? 'checked' : ''}> Mostrar la intro de bienvenida la primera vez (se salta sola con «reducir movimiento»)</label></div>
  </div>`;
  const kb = n => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.round(n / 1024) + ' KB';
  const drawStorage = async () => {
    const box = view.querySelector('#stoInfo'); if (!box) return;
    const rows = [];
    try { if (navigator.storage?.estimate) { const e = await navigator.storage.estimate(); rows.push(`Uso total de esta web: <strong>${kb(e.usage || 0)}</strong>${e.quota ? ` de ${kb(e.quota)} disponibles` : ''}.`); } } catch { /* no disponible */ }
    try { if (navigator.storage?.persisted) rows.push(`Almacenamiento persistente: <strong>${await navigator.storage.persisted() ? 'sí (el navegador no lo borrará por falta de espacio)' : 'no'}</strong>.`); } catch { /* no disponible */ }
    rows.push(`Progreso y ajustes (LocalStorage): <strong>${storageUsageKB()} KB</strong>.`);
    try { if ('caches' in window) { const keys = await caches.keys(); let files = 0; for (const k of keys) files += (await (await caches.open(k)).keys()).length; rows.push(`Caché sin conexión: <strong>${files} archivos</strong> en ${keys.length} almacén(es)${keys.length ? ` (${keys.map(esc).join(', ')})` : ''}.`); } } catch { /* sin caché */ }
    try { const { allPhotos } = await import('./storage.js'); const ph = await allPhotos(); rows.push(`Fotos guardadas (IndexedDB): <strong>${ph.length}</strong>.`); } catch { /* sin IndexedDB */ }
    if (box.isConnected) box.innerHTML = rows.map(r => `<p class="mb-1">${r}</p>`).join('');
  };
  drawStorage();
  view.querySelector('#stoRefresh').addEventListener('click', drawStorage);
  view.querySelector('#stoPersist').addEventListener('click', async () => {
    if (!navigator.storage?.persist) { toast('Este navegador no permite pedirlo.', { type: 'warn' }); return; }
    const ok = await navigator.storage.persist(); toast(ok ? 'Almacenamiento persistente concedido.' : 'El navegador no lo ha concedido (suele hacerlo si instalas la app o la usas a menudo).', { type: ok ? 'success' : 'warn' }); drawStorage();
  });
  import('./app.js').then(({ navItems }) => {
    const box = view.querySelector('#navFavBox'); if (!box) return;
    const draw = () => { const f = settings.navFavs || []; box.innerHTML = navItems().map(([id, ic, name]) => `<button class="chip" type="button" data-navfav="${id}" aria-pressed="${f.includes(id)}">${ic} ${esc(name)}</button>`).join(''); };
    draw();
    box.addEventListener('click', e => { const b = e.target.closest('[data-navfav]'); if (!b) return; let f = [...(settings.navFavs || [])]; const id = b.dataset.navfav;
      if (f.includes(id)) f = f.filter(x => x !== id); else { if (f.length >= 8) { toast('Máximo 8 favoritos.', { type: 'warn' }); return; } f.push(id); }
      saveSettings({ navFavs: f }); draw(); box.querySelector(`[data-navfav="${id}"]`)?.focus(); });
  });
  view.querySelector('#introOn').addEventListener('change', e => saveSettings({ introEnabled: e.target.checked }));
  view.querySelectorAll('[data-nav]').forEach(b => b.addEventListener('click', () => { saveSettings({ navMode: b.dataset.nav }); view.querySelectorAll('[data-nav]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); }));
  view.querySelector('#sPlat').value = settings.platform || 'ps';
  view.querySelector('#palettes').addEventListener('click', e => {
    const b = e.target.closest('[data-pal]'); if (!b) return;
    // Elegir un tema a mano desactiva el modo automático
    saveSettings({ palette: b.dataset.pal, theme: b.dataset.th, autoTheme: { ...(settings.autoTheme || {}), on: false } });
    view.querySelector('#autoOn').checked = false; view.querySelector('#autoBox').hidden = true;
    view.querySelectorAll('[data-pal]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    view.querySelector('#customBox').hidden = b.dataset.pal !== 'custom';
  });
  // Editor de tema personalizado
  const lum = hex => { const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
  const checkContrast = () => {
    const cc = settings.customColors || {}; const r = ratio(cc.text || '#f6f0ff', cc.bg || '#0b0614'); const r2 = ratio(cc.text || '#f6f0ff', cc.surface || '#1a1030');
    view.querySelector('#ccContrast').textContent = `Contraste del texto: ${r.toFixed(1)}:1 sobre el fondo y ${r2.toFixed(1)}:1 sobre las tarjetas ${Math.min(r, r2) >= 4.5 ? '✓ cumple WCAG AA' : '⚠ por debajo de 4,5:1 (WCAG AA): elige colores más contrastados'}`;
  };
  view.querySelectorAll('[data-cc]').forEach(inp => inp.addEventListener('input', e => { saveSettings({ customColors: { ...(settings.customColors || {}), [e.target.dataset.cc]: e.target.value } }); checkContrast(); }));
  checkContrast();
  view.querySelector('#ccReset').addEventListener('click', () => { saveSettings({ customColors: {} }); CUSTOM_KEYS.forEach(([k, , def]) => { view.querySelector('#cc-' + k).value = def; }); checkContrast(); });
  view.querySelector('#ccExport').addEventListener('click', async () => { const code = 'LH-THEME:' + btoa(JSON.stringify(settings.customColors || {})); try { await navigator.clipboard.writeText(code); toast('Código del tema copiado.', { type: 'success' }); } catch { toast(code, { duration: 9000 }); } });
  view.querySelector('#ccImport').addEventListener('click', async () => {
    const r = await formDialog('Pegar código de tema', [{ name: 'code', label: 'Código (LH-THEME:…)', required: true }]); if (!r) return;
    try {
      const obj = JSON.parse(atob(r.code.trim().replace(/^LH-THEME:/, ''))); const clean = {};
      for (const [k] of CUSTOM_KEYS) if (/^#[0-9a-f]{6}$/i.test(obj[k] || '')) clean[k] = obj[k];
      saveSettings({ customColors: clean }); CUSTOM_KEYS.forEach(([k, , def]) => { view.querySelector('#cc-' + k).value = clean[k] || def; }); checkContrast(); toast('Tema aplicado.', { type: 'success' });
    } catch { toast('El código no es válido.', { type: 'error' }); }
  });
  // Modo automático y contraste
  const at = () => ({ on: false, day: 'light', night: 'midnight', dayFrom: 8, nightFrom: 20, ...(settings.autoTheme || {}) });
  view.querySelector('#autoDay').value = at().day; view.querySelector('#autoNight').value = at().night;
  view.querySelector('#autoOn').addEventListener('change', e => { saveSettings({ autoTheme: { ...at(), on: e.target.checked } }); view.querySelector('#autoBox').hidden = !e.target.checked; });
  for (const [id, k, num] of [['autoDay', 'day'], ['autoNight', 'night'], ['autoFrom', 'dayFrom', 1], ['autoTo', 'nightFrom', 1]]) view.querySelector('#' + id).addEventListener('change', e => { const v = num ? Math.max(0, Math.min(23, Math.round(Number(e.target.value) || 0))) : e.target.value; saveSettings({ autoTheme: { ...at(), [k]: v } }); });
  view.querySelector('#hcOn').addEventListener('change', e => saveSettings({ contrast: e.target.checked ? 'high' : 'normal' }));
  view.querySelectorAll('[data-seg]').forEach(seg => seg.addEventListener('click', e => {
    const b = e.target.closest('[data-v]'); if (!b) return;
    const k = seg.dataset.seg; const v = k === 'fontScale' ? Number(b.dataset.v) : b.dataset.v;
    saveSettings(k === 'motion' ? { motion: v, reduceMotion: v === 'none' } : { [k]: v });
    seg.querySelectorAll('[data-v]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  }));
  view.querySelector('#sPlat').addEventListener('change', e => { saveSettings({ platform: e.target.value }); toast('Plataforma guardada.', { duration: 1500 }); });
  view.querySelectorAll('[name="sp"]').forEach(r => r.addEventListener('change', () => { const m = SPOILER_MODES.find(x => x.v === r.value); saveSettings(m.set); toast(`Spoilers: ${m.name}.`, { duration: 1500 }); }));
  const inst = view.querySelector('#install');
  if (inst) inst.addEventListener('click', async () => {
    const ev = window.__deferredInstall; if (!ev) return;
    ev.prompt(); const r = await ev.userChoice; window.__deferredInstall = null; inst.disabled = true;
    toast(r.outcome === 'accepted' ? 'Instalando Leonida Hub…' : 'Instalación cancelada.');
  });
  const swState = view.querySelector('#swState');
  if (!('serviceWorker' in navigator)) swState.textContent = 'Este navegador no admite el modo sin conexión.';
  else navigator.serviceWorker.getRegistration().then(reg => { swState.textContent = reg && reg.active ? '✓ Modo sin conexión activo: las secciones que ya has abierto funcionan sin internet.' : 'El modo sin conexión se activará tras la primera visita (requiere HTTPS o localhost).'; });
  view.querySelector('#checkUpd').addEventListener('click', async () => {
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
    if (!reg) return toast('El modo sin conexión no está activo en esta visita.', { type: 'error' });
    await reg.update();
    toast(reg.installing || reg.waiting ? 'Hay una versión nueva: se aplicará en un momento.' : 'Ya tienes la última versión.', { type: 'success' });
  });
  view.querySelector('#clearCache').addEventListener('click', async () => {
    if (!('caches' in window)) return;
    if (!(await confirmDialog('Se borrará la copia sin conexión (no tu progreso). La web se volverá a descargar al recargar.', { title: 'Vaciar caché', okText: 'Vaciar' }))) return;
    const keys = await caches.keys(); await Promise.all(keys.filter(k => k.startsWith('leonida-hub')).map(k => caches.delete(k)));
    toast('Caché vaciada. Recarga para volver a descargarla.', { type: 'success', action: { label: 'Recargar', onClick: () => location.reload() } });
  });
}
