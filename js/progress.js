/**
 * progress.js — Cálculo del progreso registrado, panel personal del jugador
 * y guía del 100 % con recomendaciones.
 * Todo el progreso lo introduce el jugador a mano: no hay conexión con Rockstar.
 */
import { DB, places } from './data.js';
import { P, commit, activeProfile, listProfiles, createProfile, switchProfile, renameProfile, deleteProfile, resetActiveProfile } from './storage.js';
import { esc, fmtMoney, fmtNum, pct, bar, ring, animateBars, animateCounts, makeChart, PALETTE, toast, confirmDialog, formDialog, tags, uid, spoiler, isHidden } from './ui.js';
import { levelInfo, activityText } from './achievements.js';

/* ====================== Cálculos ====================== */
const count = obj => Object.keys(obj || {}).length;

/** Suma de bloques con tope en su necesario (para que pasarse no cuente doble). */
function blocksProgress(blocks, values) {
  let have = 0, need = 0;
  for (const b of blocks) { need += b.need; have += Math.min(Number(values[b.id]) || 0, b.need); }
  return { have, need, pct: pct(have, need) };
}

/** Desglose del progreso registrado en la web. */
export function computeProgress() {
  const d = P();
  const comp = DB.completion;
  const coll = DB.collectibles;
  const collHave = coll.reduce((s, c) => s + Math.min(Number(d.collectibles[c.id]) || 0, c.total), 0);
  const collTotal = coll.reduce((s, c) => s + c.total, 0);
  const activities = comp.filter(b => b.group === 'Actividades');
  const cats = {
    missions: { label: 'Misiones principales', have: count(d.missions), total: DB.missions.length, href: '#/misiones' },
    trophies: { label: 'Trofeos', have: count(d.trophies), total: DB.trophies.length, href: '#/trofeos' },
    completion: { label: 'Checklist del 100 %', ...(() => { const r = blocksProgress(comp, d.completion); return { have: r.have, total: r.need, pctOverride: averageBlockPct(comp, d.completion) }; })(), href: '#/100' },
    collectibles: { label: 'Coleccionables', have: collHave, total: collTotal, href: '#/100' },
    activities: { label: 'Actividades', ...(() => { const r = blocksProgress(activities, d.completion); return { have: r.have, total: r.need, pctOverride: averageBlockPct(activities, d.completion) }; })(), href: '#/100' },
    vehicles: { label: 'Vehículos registrados', have: count(d.vehicles.owned), total: DB.vehicles.length, href: '#/vehiculos' },
    weapons: { label: 'Armas conseguidas', have: count(d.weapons.owned), total: DB.weapons.length, href: '#/armas' },
    secrets: { label: 'Secretos descubiertos', have: count(d.secrets), total: DB.secrets.length, href: '#/secretos' },
    places: { label: 'Lugares visitados', have: count(d.places.visited), total: places().length, href: '#/mapa' }
  };
  for (const c of Object.values(cats)) c.pct = c.pctOverride ?? pct(c.have, c.total);
  const main = ['missions', 'trophies', 'completion', 'collectibles', 'vehicles', 'weapons', 'secrets'];
  const overall = Math.round(main.reduce((s, k) => s + cats[k].pct, 0) / main.length * 10) / 10;
  return { cats, overall };
}
/** Media del porcentaje de cada bloque (cada bloque pesa lo mismo, como una checklist). */
function averageBlockPct(blocks, values) {
  if (!blocks.length) return 0;
  const s = blocks.reduce((acc, b) => acc + Math.min(1, (Number(values[b.id]) || 0) / b.need), 0);
  return Math.round(s / blocks.length * 1000) / 10;
}
export function totalHours() { return Math.round(P().hours.reduce((s, h) => s + (Number(h.hours) || 0), 0) * 10) / 10; }

/** Recomendaciones sobre qué completar a continuación, basadas en el progreso real del perfil. */
export function recommendations(limit = 5) {
  const d = P();
  const out = [];
  const chapters = DB.guide.chapters;
  // 1) Primer capítulo con misiones pendientes: revisa sus perdibles antes del punto sin retorno
  for (const ch of chapters) {
    const ms = DB.missions.filter(m => m.chapter === ch.n);
    const done = ms.filter(m => d.missions[m.id]).length;
    if (done < ms.length) {
      const pending = ch.missables.filter((_, i) => !d.chapterChecks[`c${ch.n}-${i}`]);
      if (pending.length) out.push({ icon: '⚠', text: `Capítulo ${ch.n}: antes del punto sin retorno revisa «${pending[0]}»${pending.length > 1 ? ` y ${pending.length - 1} perdible(s) más` : ''}.`, href: '#/misiones', spoiler: ch.spoiler });
      const next = ms.find(m => !d.missions[m.id]);
      if (next) out.push({ icon: '✦', text: `Siguiente misión registrada como pendiente: capítulo ${ch.n}, nº ${next.order}${isHidden(next.spoiler, next.chapter) ? '' : ` («${next.name}»)`}.`, href: '#/misiones/' + next.id, spoiler: 0 });
      break;
    }
  }
  // 2) Bloques del 100 % que conviene hacer mientras viajas
  const travel = ['waink', 'animales', 'flamencos', 'modelos-vehiculos'];
  for (const id of travel) {
    const b = DB.completion.find(x => x.id === id);
    if (b && (Number(d.completion[id]) || 0) < b.need) { out.push({ icon: '🧭', text: `Mientras viajas: ${b.name} (${fmtNum(Number(d.completion[id]) || 0)} de ${fmtNum(b.need)} necesarios).`, href: '#/100', spoiler: 0 }); break; }
  }
  // 3) Trofeos de economía que se consiguen casi a la vez
  const eco = ['maximum-withdrawal', 'dime-on-the-dollar', 'little-boxes', 'treat-yo-self'].filter(id => !d.trophies[id]);
  if (eco.length && eco.length < 4) out.push({ icon: '💰', text: `Te faltan ${eco.length} trofeos de economía que se encadenan con las cámaras acorazadas.`, href: '#/trofeos', spoiler: 0 });
  // 4) Si la historia está terminada: lo más largo primero, lo más difícil al final
  if (count(d.missions) === DB.missions.length) {
    const hard = DB.completion.filter(b => ['acrobacias', 'desafios'].includes(b.id) && (Number(d.completion[b.id]) || 0) < b.need);
    if (hard.length) out.push({ icon: '🏁', text: `Historia terminada: ataca primero lo más largo (${hard.map(b => b.name).join(' y ')}).`, href: '#/100', spoiler: 0 });
    const last = DB.completion.filter(b => ['oros-tiro', 'dron'].includes(b.id) && (Number(d.completion[b.id]) || 0) < b.need);
    if (last.length) out.push({ icon: '🎯', text: 'Deja para el final los oros de tiro y las pruebas de dron: exigen práctica.', href: '#/100', spoiler: 0 });
  }
  // 5) Objetivos personales pendientes
  const goal = d.goals.find(g => !g.done);
  if (goal) out.push({ icon: '★', text: `Tu objetivo: ${goal.text}`, href: '#/herramientas', spoiler: 0 });
  // 6) Family Savings
  if (!d.money.family) out.push({ icon: '🏦', text: 'Registra tu saldo de Family Savings: es la única inversión confirmada y pesa en el mejor final.', href: '#/economia', spoiler: 0 });
  if (!out.length) out.push({ icon: '🌴', text: '¡Todo al día! Explora Leonida y busca secretos.', href: '#/secretos', spoiler: 0 });
  return out.slice(0, limit);
}

export function recommendationsHTML(limit) {
  return `<ul class="checklist">${recommendations(limit).map(r => `<li><span aria-hidden="true">${r.icon}</span><span class="cl-text">${spoiler(r.spoiler, `<a href="${r.href}">${esc(r.text)}</a>`)}</span></li>`).join('')}</ul>`;
}

/* ====================== Panel del jugador ====================== */
export function renderDashboard(view) {
  const prof = activeProfile();
  const d = prof.data;
  const { cats, overall } = computeProgress();
  const lvl = levelInfo();
  const pending = d.goals.filter(g => !g.done);
  const profiles = listProfiles();

  view.innerHTML = `
  <div class="page-head">
    <div><div class="eyebrow">Panel personal</div><h1>Hola, ${esc(prof.name)}</h1>
    <p>Tu progreso se guarda automáticamente en este navegador. Se registra <strong>a mano</strong>: Leonida Hub no se conecta a Rockstar Games ni a tu consola.</p></div>
    <div class="row">
      <label class="sr-only" for="profileSelect">Perfil activo</label>
      <select id="profileSelect">${profiles.map(p => `<option value="${esc(p.id)}" ${p.id === prof.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
      <button class="btn btn-sm" data-dash="new">＋ Nuevo perfil</button>
      <button class="btn btn-sm" data-dash="rename">✎ Renombrar</button>
      <button class="btn btn-sm btn-danger" data-dash="delete" ${profiles.length < 2 ? 'disabled title="Necesitas al menos un perfil"' : ''}>Eliminar</button>
    </div>
  </div>

  <div class="grid grid-3 stagger">
    <div class="card card-neon center">
      <div class="row" style="justify-content:center">${ring(overall, 'registrado en la web')}</div>
      <p class="tiny muted mt-2">Media de misiones, trofeos, checklist del 100 %, coleccionables, vehículos, armas y secretos. <strong>No es el porcentaje oficial del juego.</strong></p>
      <label class="field mt-1">% oficial que ves en el juego (opcional)
        <input type="number" min="0" max="100" step="0.1" id="officialPct" value="${d.officialPct ?? ''}" placeholder="Ej.: 42,5">
      </label>
    </div>
    <div class="card">
      <div class="row-between"><h3 class="mb-0">Nivel ${lvl.level} · ${esc(lvl.title)}</h3><a class="tiny" href="#/logros">Logros web</a></div>
      <p class="tiny muted">${fmtNum(lvl.xp)} XP · ${lvl.next ? `${fmtNum(lvl.next - lvl.xp)} XP para el nivel ${lvl.level + 1}` : 'Nivel máximo'}</p>
      ${bar(lvl.progress, 'teal')}
      <div class="grid grid-2 mt-2">
        <div class="stat"><span class="stat-value" data-count="${totalHours()}" data-dec="1">0</span><span class="stat-label">horas registradas</span></div>
        <div class="stat"><span class="stat-value" data-count="${count(d.achievements)}">0</span><span class="stat-label">logros web</span></div>
      </div>
      <form class="row mt-2" id="quickHours"><label class="sr-only" for="qh">Horas jugadas hoy</label>
        <input id="qh" type="number" min="0.1" step="0.1" placeholder="Horas de hoy" style="flex:1"><button class="btn btn-sm" type="submit">＋ Añadir horas</button></form>
    </div>
    <div class="card">
      <h3>Dinero registrado (manual)</h3>
      <div class="form-grid" style="grid-template-columns:1fr">
        <label class="field">Efectivo<input type="number" min="0" step="1" data-money="cash" value="${d.money.cash || ''}" placeholder="0"></label>
        <label class="field">Cuenta corriente (BuckMe)<input type="number" min="0" step="1" data-money="bank" value="${d.money.bank || ''}" placeholder="0"></label>
        <label class="field">Family Savings<input type="number" min="0" step="1" data-money="family" value="${d.money.family || ''}" placeholder="0"></label>
      </div>
      <p class="mt-1"><strong>Total: <span id="moneyTotal">${fmtMoney((d.money.cash || 0) + (d.money.bank || 0) + (d.money.family || 0))}</span></strong></p>
    </div>
  </div>

  <section class="section">
    <h2 class="section-title">Tu progreso por categorías</h2>
    <div class="grid grid-auto stagger">
      ${Object.entries(cats).map(([k, c], i) => `
      <a class="card card-hover stat-card" href="${c.href}" style="color:inherit;text-decoration:none">
        <span class="stat-ico ${i % 3 === 1 ? 'teal' : i % 3 === 2 ? 'sun' : ''}" aria-hidden="true">${['✦', '🏆', '✔', '◆', '⚑', '🚗', '🔫', '👁', '◎'][i]}</span>
        <div style="flex:1;min-width:0"><div class="stat-label">${esc(c.label)}</div>
        <div class="stat-value"><span data-count="${c.pct}" data-dec="1" data-suffix="%">0%</span></div>
        <div class="tiny muted">${fmtNum(c.have)} / ${fmtNum(c.total)}</div>${bar(c.pct)}</div>
      </a>`).join('')}
    </div>
  </section>

  <div class="grid grid-2">
    <section class="card"><h2>Gráfico de progreso</h2><div class="chart-box"><canvas id="dashRadar" aria-label="Gráfico radial del progreso por categorías" role="img"></canvas></div></section>
    <section class="card"><h2>Horas registradas</h2><div class="chart-box"><canvas id="dashHours" aria-label="Horas registradas por día" role="img"></canvas></div>
      ${d.hours.length ? '' : '<p class="muted small">Aún no has registrado horas. Usa «Añadir horas» o la herramienta «Registro de horas».</p>'}</section>
  </div>

  <div class="grid grid-2 mt-3">
    <section class="card"><div class="row-between"><h2 class="mb-0">Qué hacer a continuación</h2><a class="tiny" href="#/100">Guía del 100 %</a></div>${recommendationsHTML(6)}</section>
    <section class="card"><div class="row-between"><h2 class="mb-0">Objetivos pendientes</h2><a class="tiny" href="#/herramientas">Gestionar</a></div>
      ${pending.length ? `<ul class="checklist">${pending.slice(0, 8).map(g => `<li><input type="checkbox" data-goal="${g.id}" aria-label="Completar objetivo"><span class="cl-text">${esc(g.text)}</span></li>`).join('')}</ul>`
        : '<p class="muted">No tienes objetivos pendientes. Crea uno o usa el generador en Herramientas.</p>'}
      <form class="row mt-1" id="goalForm"><label class="sr-only" for="goalText">Nuevo objetivo</label><input id="goalText" type="text" maxlength="140" placeholder="Nuevo objetivo…" style="flex:1"><button class="btn btn-sm" type="submit">Añadir</button></form>
    </section>
  </div>

  <div class="row mt-3">
    <a class="btn" href="#/herramientas">⇩ Exportar / importar progreso</a>
    <button class="btn btn-danger" data-dash="reset">Restablecer este perfil</button>
  </div>`;

  animateBars(view); animateCounts(view);

  // Gráficos
  const labels = Object.values(cats).map(c => c.label);
  makeChart(view.querySelector('#dashRadar'), {
    type: 'radar',
    data: { labels, datasets: [{ label: '% registrado', data: Object.values(cats).map(c => c.pct), backgroundColor: 'rgba(255,46,136,.25)', borderColor: '#ff2e88', pointBackgroundColor: '#19e6d4' }] },
    options: { responsive: true, maintainAspectRatio: false, scales: { r: { min: 0, max: 100, ticks: { stepSize: 25, backdropColor: 'transparent' } } }, plugins: { legend: { display: false } } }
  });
  const byDay = {};
  for (const h of d.hours) byDay[h.date] = (byDay[h.date] || 0) + Number(h.hours || 0);
  const days = Object.keys(byDay).sort().slice(-14);
  makeChart(view.querySelector('#dashHours'), {
    type: 'bar',
    data: { labels: days.map(x => x.slice(5).split('-').reverse().join('/')), datasets: [{ label: 'Horas', data: days.map(x => byDay[x]), backgroundColor: PALETTE[1], borderRadius: 8 }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } }
  });

  // Eventos
  view.querySelector('#profileSelect').addEventListener('change', e => { switchProfile(e.target.value); renderDashboard(view); });
  view.querySelectorAll('[data-dash]').forEach(b => b.addEventListener('click', async () => {
    const a = b.dataset.dash;
    if (a === 'new') {
      const r = await formDialog('Nuevo perfil', [{ name: 'name', label: 'Nombre del perfil', required: true, placeholder: 'Ej.: Partida principal' }], { okText: 'Crear' });
      if (r) { createProfile(r.name); toast('Perfil creado y activado.', { type: 'success' }); renderDashboard(view); }
    } else if (a === 'rename') {
      const r = await formDialog('Renombrar perfil', [{ name: 'name', label: 'Nuevo nombre', value: prof.name, required: true }]);
      if (r) { renameProfile(prof.id, r.name); renderDashboard(view); }
    } else if (a === 'delete') {
      if (await confirmDialog(`Se eliminará el perfil «${esc(prof.name)}» y todo su progreso. Esta acción no se puede deshacer.`, { title: 'Eliminar perfil', okText: 'Eliminar', danger: true })) {
        if (deleteProfile(prof.id)) { toast('Perfil eliminado.'); renderDashboard(view); }
      }
    } else if (a === 'reset') {
      if (await confirmDialog(`Se borrará todo el progreso del perfil «${esc(prof.name)}» (misiones, trofeos, notas, horas…). Te recomendamos exportar una copia antes. No se puede deshacer.`, { title: 'Restablecer perfil', okText: 'Restablecer', danger: true })) {
        resetActiveProfile(); toast('Perfil restablecido.'); renderDashboard(view);
      }
    }
  }));
  view.querySelector('#officialPct').addEventListener('change', e => {
    const v = e.target.value === '' ? null : Math.max(0, Math.min(100, Number(e.target.value)));
    d.officialPct = v; commit('official'); toast('Porcentaje oficial guardado.', { type: 'success', duration: 2000 });
  });
  view.querySelectorAll('[data-money]').forEach(inp => inp.addEventListener('input', () => {
    d.money[inp.dataset.money] = Math.max(0, Number(inp.value) || 0); commit('money');
    view.querySelector('#moneyTotal').textContent = fmtMoney((d.money.cash || 0) + (d.money.bank || 0) + (d.money.family || 0));
  }));
  view.querySelector('#quickHours').addEventListener('submit', e => {
    e.preventDefault();
    const v = Number(view.querySelector('#qh').value);
    if (!(v > 0 && v <= 24)) return toast('Introduce entre 0,1 y 24 horas.', { type: 'error' });
    d.hours.push({ id: uid('h'), date: new Date().toISOString().slice(0, 10), hours: v, note: '' });
    commit('hours'); toast(`${v} h añadidas.`, { type: 'success' }); renderDashboard(view);
  });
  view.querySelector('#goalForm').addEventListener('submit', e => {
    e.preventDefault();
    const t = view.querySelector('#goalText').value.trim();
    if (!t) return;
    d.goals.push({ id: uid('g'), text: t, done: false, created: new Date().toISOString(), source: 'manual' });
    commit('goal'); renderDashboard(view);
  });
  view.querySelectorAll('[data-goal]').forEach(cb => cb.addEventListener('change', () => {
    const g = d.goals.find(x => x.id === cb.dataset.goal); if (g) { g.done = true; commit('goal'); toast('Objetivo completado.', { type: 'success' }); renderDashboard(view); }
  }));
}

/* ====================== Guía del 100 % ====================== */
/** Horas de historia pendientes: horas aproximadas de cada capítulo (guías) × fracción de misiones sin marcar. */
function remainingStoryHTML(d) {
  const rows = DB.guide.chapters.map(c => {
    const ms = DB.missions.filter(m => m.chapter === c.n); const left = ms.filter(m => !d.missions[m.id]).length;
    return { n: c.n, approx: c.approx, total: ms.length, left, h: c.approx && ms.length ? c.approx * left / ms.length : 0 };
  });
  const total = Math.round(rows.reduce((s, r) => s + r.h, 0));
  return `<p class="mb-1"><strong>≈ ${total} h</strong> de historia por delante según tus misiones sin marcar.</p>
    <table class="table small"><thead><tr><th scope="col">Capítulo</th><th scope="col">Pendientes</th><th scope="col">Horas aprox.</th></tr></thead><tbody>
    ${rows.map(r => `<tr><td>${r.n}</td><td>${r.left}/${r.total}</td><td>${r.approx ? Math.round(r.h * 10) / 10 + ' h' : '—'}</td></tr>`).join('')}</tbody></table>
    <p class="tiny muted mt-1">Cálculo: horas aproximadas de cada capítulo según las guías × misiones pendientes ÷ misiones del capítulo. No incluye secundarias ni coleccionables; tu ritmo real puede variar mucho.</p>`;
}
/** Historial de hitos (bloques del 100 %, misiones, trofeos, secretos…) del perfil activo. */
function historyHTML(d) {
  const keep = ['block', 'mission', 'trophy', 'secret', 'place', 'collectible'];
  const items = (d.activity || []).filter(a => keep.includes(a.type)).slice(0, 40);
  if (!items.length) return '<p class="muted small">Todavía no hay hitos. Cada bloque del 100 %, misión, trofeo, secreto o lugar que marques aparecerá aquí con su fecha.</p>';
  return `<ul class="checklist">${items.map(a => { const t = activityText(a, isHidden); return `<li><span aria-hidden="true">${t.icon}</span><span class="cl-text small"><a href="${t.href}">${esc(t.text)}</a> <span class="tiny muted">${new Date(a.t).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span></span></li>`; }).join('')}</ul>`;
}

export function renderCompletion(view) {
  const d = P();
  const g = DB.guide;
  const groups = [...new Set(DB.completion.map(b => b.group))];
  const strangers = DB.characters.filter(c => c.type === 'desconocido');
  const events = places().filter(p => p.category === 'eventos');

  const blockRow = b => {
    const v = Number(d.completion[b.id]) || 0;
    const p = pct(Math.min(v, b.need), b.need);
    return `<div class="progress-row" data-block="${b.id}">
      <div><strong>${esc(b.name)}</strong> <span class="tiny muted">· necesario ${b.money ? fmtMoney(b.need) : fmtNum(b.need)}${b.total ? ` de ${fmtNum(b.total)}` : ''}</span></div>
      <div class="row" style="gap:6px">
        <button class="btn btn-xs" type="button" data-step="-1" aria-label="Restar uno a ${esc(b.name)}">−</button>
        <label class="sr-only" for="blk-${b.id}">Cantidad de ${esc(b.name)}</label>
        <input id="blk-${b.id}" type="number" min="0" ${b.total ? `max="${b.total}"` : ''} step="${b.money ? 1000 : 1}" value="${v}" style="width:${b.money ? 130 : 90}px;min-height:32px;padding:4px 8px" data-input="${b.id}">
        <button class="btn btn-xs" type="button" data-step="1" aria-label="Sumar uno a ${esc(b.name)}">＋</button>
        <span class="pct" style="min-width:56px;text-align:right">${p}%</span>
      </div>${bar(p, p >= 100 ? 'teal' : '')}</div>`;
  };

  const { cats } = computeProgress();
  view.innerHTML = `
  <div class="page-head"><div><div class="eyebrow">Completarlo todo</div><h1>Guía del 100 %</h1>
  <p>Marca lo que vayas consiguiendo y la web calcula tu avance. La lista oficial del 100 % se desbloquea al terminar la historia, pero puedes avanzar en casi todo antes; según las guías, nada necesario se puede perder ${tags(['COMUNIDAD'])}.</p></div></div>

  <div class="grid grid-3">
    <div class="card card-neon center"><div class="row" style="justify-content:center">${ring(cats.completion.pct, 'checklist de la web')}</div>
      <p class="tiny muted mt-1">Media de los ${DB.completion.length} bloques de requisitos registrados aquí.</p></div>
    <div class="card"><h3>Web vs. juego</h3>
      <p class="small">El <strong>porcentaje de la web</strong> sale de lo que marcas aquí. El <strong>porcentaje oficial</strong> es el que muestra el juego en Panel táctil › Progreso y puede pesar cada bloque de otra forma.</p>
      <label class="field">% oficial del juego (lo introduces tú)<input type="number" id="offPct" min="0" max="100" step="0.1" value="${d.officialPct ?? ''}" placeholder="Sin registrar"></label>
      <p class="tiny muted mt-1" id="pctDiff">${d.officialPct != null ? `Diferencia: ${Math.round((cats.completion.pct - d.officialPct) * 10) / 10} puntos.` : ''}</p></div>
    <div class="card"><h3>Datos clave</h3>
      <dl class="kv"><dt>Bloques</dt><dd>${DB.completion.length} (la guía habla de 33) ${tags(['COMUNIDAD'])}</dd><dt>Historia</dt><dd>60–80 h</dd><dt>Hasta el platino</dt><dd>~200 h</dd><dt>Perdibles</dt><dd>0 según las guías</dd></dl>
      ${sourceLine()}</div>
  </div>

  <section class="section card"><h2>Qué completar a continuación</h2>${recommendationsHTML(6)}</section>

  <div class="tabs" role="tablist" aria-label="Apartados de la guía del 100 %">
    ${['Requisitos', 'Misiones y secundarias', 'Coleccionables', 'Eventos y secretos', 'Orden recomendado', 'Mi checklist', 'Evolución e historial'].map((t, i) => `<button class="tab" role="tab" aria-selected="${i === 0}" data-tab="${i}">${t}</button>`).join('')}
  </div>

  <div data-panel="0">
    ${groups.map(gr => {
      const blocks = DB.completion.filter(b => b.group === gr);
      const avg = Math.round(blocks.reduce((s, b) => s + Math.min(1, (Number(d.completion[b.id]) || 0) / b.need), 0) / blocks.length * 1000) / 10;
      return `<details class="acc" open><summary>${esc(gr)} <span class="badge">${avg}%</span></summary><div class="acc-body">${blocks.map(blockRow).join('')}</div></details>`;
    }).join('')}
    <div class="callout info mt-2"><span class="callout-ico">ℹ</span><div><strong>Lo que NO hace falta</strong><ul>${g.completionNotToDo.map(t => `<li>${esc(t)}</li>`).join('')}</ul></div></div>
  </div>

  <div data-panel="1" hidden>
    <div class="grid grid-2">
      <div class="card"><h3>Misiones principales</h3><p>${fmtNum(cats.missions.have)} de ${fmtNum(cats.missions.total)} registradas.</p>${bar(cats.missions.pct)}<a class="btn btn-sm mt-2" href="#/misiones">Ir a la guía de misiones</a></div>
      <div class="card"><h3>Trofeos</h3><p>${fmtNum(cats.trophies.have)} de ${fmtNum(cats.trophies.total)} registrados.</p>${bar(cats.trophies.pct)}<a class="btn btn-sm mt-2" href="#/trofeos">Ir a trofeos</a></div>
    </div>
    <h3 class="mt-3">Misiones secundarias y desconocidos</h3>
    <p class="muted small">Marca las cadenas que hayas terminado. ${esc(g.timedMissions.replace(' [COMUNIDAD]', ''))}</p>
    ${spoiler(1, `<ul class="checklist">${strangers.map(s => `<li class="${d.completion['side-' + s.id] ? 'done' : ''}"><input type="checkbox" data-side="${s.id}" ${d.completion['side-' + s.id] ? 'checked' : ''} id="sd-${s.id}"><label class="cl-text" for="sd-${s.id}"><strong>${esc(s.name)}</strong> · <span class="muted">${esc(s.role)}</span> — ${esc(s.bio)}</label></li>`).join('')}</ul>`, 'Nombres de personajes secundarios')}
  </div>

  <div data-panel="2" hidden>
    <div class="grid grid-auto">${DB.collectibles.map(c => {
      const v = Number(d.collectibles[c.id]) || 0;
      return `<div class="card card-tight"><div class="row-between"><h3 class="mb-0">${esc(c.name)}</h3>${tags(c.tags)}</div>
        <p class="tiny muted mb-1">${esc(c.detail)}</p><p class="small">${esc(c.reward)}</p>
        <div class="row"><button class="btn btn-xs" data-cstep="-1" data-coll="${c.id}" aria-label="Restar">−</button>
        <input type="number" min="0" max="${c.total}" value="${v}" data-collinput="${c.id}" aria-label="Cantidad de ${esc(c.name)}" style="width:90px;min-height:32px;padding:4px 8px">
        <button class="btn btn-xs" data-cstep="1" data-coll="${c.id}" aria-label="Sumar">＋</button><span class="tiny muted">de ${fmtNum(c.total)} ${esc(c.unit)}${c.need100 ? ` · ${c.need100} para el 100 %` : ''}</span></div>
        ${bar(pct(Math.min(v, c.total), c.total))}</div>`;
    }).join('')}</div>
    <p class="tiny muted mt-2">Las guías no numeran cada coleccionable con una ubicación contrastada, así que no los listamos uno a uno ${tags(['SIN CONFIRMAR'])}. Usa los marcadores del mapa del juego y estos contadores.</p>
  </div>

  <div data-panel="3" hidden>
    <h3>Eventos aleatorios documentados</h3>
    <p class="muted small">Rockstar no ha publicado una lista. No cuentan para el 100 % ni dan trofeos ${tags(['COMUNIDAD'])}.</p>
    ${spoiler(1, `<ul class="checklist">${events.map(e => `<li class="${d.places.visited[e.id] ? 'done' : ''}"><input type="checkbox" id="ev-${e.id}" data-event="${e.id}" ${d.places.visited[e.id] ? 'checked' : ''}><label class="cl-text" for="ev-${e.id}"><strong>${esc(e.name.replace('Evento: ', ''))}</strong> — ${esc(e.description)}</label></li>`).join('')}</ul>`, 'Eventos aleatorios')}
    <h3 class="mt-3">Secretos</h3>
    <p>${fmtNum(cats.secrets.have)} de ${fmtNum(cats.secrets.total)} descubiertos.</p>${bar(cats.secrets.pct)}
    <a class="btn btn-sm mt-2" href="#/secretos">Ir a secretos y misterios</a>
  </div>

  <div data-panel="4" hidden>
    <div class="grid grid-2">
      <div class="card"><h3>Orden recomendado para el 100 %</h3><ol>${g.completionOrder.map(t => `<li>${esc(t)}</li>`).join('')}</ol></div>
      <div class="card"><h3>Ruta al platino</h3><ol>${g.platinumRoute.map(t => `<li>${esc(t)}</li>`).join('')}</ol></div>
    </div>
  </div>

  <div data-panel="5" hidden>
    <div class="card"><h3>Mi checklist personalizada</h3>
      <form class="row mb-2" id="customForm"><label class="sr-only" for="customText">Nueva tarea</label><input id="customText" type="text" maxlength="160" placeholder="Añade una tarea propia…" style="flex:1"><button class="btn btn-sm" type="submit">Añadir</button></form>
      <ul class="checklist" id="customList"></ul>
    </div>
  </div>

  <div data-panel="6" hidden>
    <div class="grid grid-2">
      <div class="card"><h3>Evolución de tu % registrado</h3>
        ${d.snapshots && d.snapshots.length > 1 ? '<div style="height:240px"><canvas id="evoChart" aria-label="Gráfico de evolución del porcentaje registrado"></canvas></div>' : '<p class="muted small">La web guarda una foto de tu % cada día que registras algo. Vuelve otro día para ver la evolución.</p>'}
        <p class="tiny muted mt-1">${(d.snapshots || []).length} día(s) registrados. Es el % de esta web, no el oficial del juego.</p></div>
      <div class="card"><h3>Tiempo restante estimado de historia ${tags(['ESTIMACIÓN'])}</h3>${remainingStoryHTML(d)}</div>
    </div>
    <div class="card mt-2"><h3>Historial de logros del 100 %</h3>${historyHTML(d)}</div>
  </div>`;

  animateBars(view); animateCounts(view);

  // Pestañas
  view.querySelectorAll('[data-tab]').forEach(t => t.addEventListener('click', () => {
    view.querySelectorAll('[data-tab]').forEach(x => x.setAttribute('aria-selected', String(x === t)));
    view.querySelectorAll('[data-panel]').forEach(p => { p.hidden = p.dataset.panel !== t.dataset.tab; });
    animateBars(view);
    if (t.dataset.tab === '6') drawEvolution();
  }));
  let evoDrawn = false;
  function drawEvolution() {
    const cv = view.querySelector('#evoChart'); if (!cv || evoDrawn) return; evoDrawn = true;
    const s = d.snapshots.slice(-90);
    makeChart(cv, { type: 'line', data: { labels: s.map(x => new Date(x.date).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })), datasets: [{ label: '% registrado', data: s.map(x => x.pct), borderColor: PALETTE[0], backgroundColor: 'rgba(255,46,136,.15)', fill: true, tension: .3 }] },
      options: { maintainAspectRatio: false, scales: { y: { min: 0, max: 100 } }, plugins: { legend: { display: false } } } });
  }

  // Bloques del 100 %
  const setBlock = (id, value) => {
    const b = DB.completion.find(x => x.id === id);
    let v = Math.max(0, Math.round(Number(value) || 0));
    if (b.total) v = Math.min(v, b.total);
    d.completion[id] = v; commit('completion');
    const row = view.querySelector(`[data-block="${id}"]`);
    const p = pct(Math.min(v, b.need), b.need);
    row.querySelector('input').value = v;
    row.querySelector('.pct').textContent = p + '%';
    const span = row.querySelector('.progress > span'); span.style.width = p + '%';
    row.querySelector('.progress').classList.toggle('teal', p >= 100);
  };
  view.querySelectorAll('[data-input]').forEach(inp => inp.addEventListener('change', () => setBlock(inp.dataset.input, inp.value)));
  view.querySelectorAll('[data-step]').forEach(btn => btn.addEventListener('click', () => {
    const row = btn.closest('[data-block]'); const id = row.dataset.block;
    const b = DB.completion.find(x => x.id === id);
    setBlock(id, (Number(d.completion[id]) || 0) + Number(btn.dataset.step) * (b.money ? 1000 : 1));
  }));

  // Coleccionables
  const setColl = (id, value) => {
    const c = DB.collectibles.find(x => x.id === id);
    const v = Math.max(0, Math.min(c.total, Math.round(Number(value) || 0)));
    d.collectibles[id] = v; commit('collectible');
    const card = view.querySelector(`[data-collinput="${id}"]`).closest('.card');
    card.querySelector('input').value = v;
    card.querySelector('.progress > span').style.width = pct(v, c.total) + '%';
  };
  view.querySelectorAll('[data-collinput]').forEach(inp => inp.addEventListener('change', () => setColl(inp.dataset.collinput, inp.value)));
  view.querySelectorAll('[data-cstep]').forEach(b => b.addEventListener('click', () => setColl(b.dataset.coll, (Number(d.collectibles[b.dataset.coll]) || 0) + Number(b.dataset.cstep))));

  // Secundarias y eventos
  view.querySelectorAll('[data-side]').forEach(cb => cb.addEventListener('change', () => {
    if (cb.checked) d.completion['side-' + cb.dataset.side] = 1; else delete d.completion['side-' + cb.dataset.side];
    cb.closest('li').classList.toggle('done', cb.checked); commit('side');
  }));
  view.querySelectorAll('[data-event]').forEach(cb => cb.addEventListener('change', () => {
    if (cb.checked) d.places.visited[cb.dataset.event] = new Date().toISOString(); else delete d.places.visited[cb.dataset.event];
    cb.closest('li').classList.toggle('done', cb.checked); commit('event');
  }));

  // % oficial
  view.querySelector('#offPct').addEventListener('change', e => {
    d.officialPct = e.target.value === '' ? null : Math.max(0, Math.min(100, Number(e.target.value)));
    commit('official');
    view.querySelector('#pctDiff').textContent = d.officialPct != null ? `Diferencia: ${Math.round((computeProgress().cats.completion.pct - d.officialPct) * 10) / 10} puntos.` : '';
  });

  // Checklist personalizada
  const list = view.querySelector('#customList');
  const drawCustom = () => {
    list.innerHTML = d.customChecklist.length ? d.customChecklist.map(t => `<li class="${t.done ? 'done' : ''}"><input type="checkbox" id="cc-${t.id}" data-cc="${t.id}" ${t.done ? 'checked' : ''}><label class="cl-text" for="cc-${t.id}" style="flex:1">${esc(t.text)}</label><button class="btn btn-xs btn-danger" data-ccdel="${t.id}" aria-label="Eliminar tarea">✕</button></li>`).join('') : '<li class="muted">Sin tareas todavía.</li>';
    list.querySelectorAll('[data-cc]').forEach(cb => cb.addEventListener('change', () => { const t = d.customChecklist.find(x => x.id === cb.dataset.cc); t.done = cb.checked; commit('custom'); drawCustom(); }));
    list.querySelectorAll('[data-ccdel]').forEach(b => b.addEventListener('click', () => { d.customChecklist = d.customChecklist.filter(x => x.id !== b.dataset.ccdel); commit('custom'); drawCustom(); }));
  };
  drawCustom();
  view.querySelector('#customForm').addEventListener('submit', e => {
    e.preventDefault(); const inp = view.querySelector('#customText'); const t = inp.value.trim(); if (!t) return;
    d.customChecklist.push({ id: uid('c'), text: t, done: false }); inp.value = ''; commit('custom'); drawCustom();
  });
}

function sourceLine() {
  return '<p class="tiny muted mt-1">Requisitos según <a href="https://www.powerpyx.com/gta-6-100-completion-checklist-guide/" target="_blank" rel="noopener noreferrer">PowerPyx</a> y <a href="https://www.pushsquare.com/guides/gta-6-trophy-guide-and-roadmap" target="_blank" rel="noopener noreferrer">Push Square</a>.</p>';
}
