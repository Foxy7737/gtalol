/**
 * missions.js — Guía de misiones por capítulos, línea temporal interactiva,
 * perdibles, golpes, desbloqueos y finales (con control de spoilers).
 * Solo se muestran datos de la guía base: objetivos, pasos y recompensas de
 * cada misión no se han publicado de forma fiable y aparecen como pendientes.
 */
import { DB, byId } from './data.js';
import { P, commit, settings } from './storage.js';
import { esc, fmtNum, fmtMoney, val, tags, richText, sourceLinks, spoiler, isHidden, bar, animateBars, openModal, toast, tabBar, wireTabs, pct } from './ui.js';
import { copyLink } from './vehicles.js';

export const FLAG_NAMES = { trofeo: 'Trofeo', pnr: 'Sin retorno', desbloqueo: 'Desbloquea', opcional: 'Opcional', perdible: 'Perdible', golpe: 'Golpe', oculto: 'Nombre oculto' };
const flagHTML = f => `<span class="flag flag-${f}">${esc(FLAG_NAMES[f] || f)}</span>`;

const chapterMissions = n => DB.missions.filter(m => m.chapter === n).sort((a, b) => a.order - b.order);
const chapterTitle = ch => isHidden(ch.spoiler, ch.n) ? `Capítulo ${ch.n}` : `Cap. ${ch.n} · ${ch.title}`;

/** Estado de una misión: completada, siguiente o pendiente (según el orden de la guía). */
function missionState(m) {
  const d = P();
  if (d.missions[m.id]) return 'done';
  const first = DB.missions.slice().sort((a, b) => a.chapter - b.chapter || a.order - b.order).find(x => !d.missions[x.id]);
  return first && first.id === m.id ? 'next' : 'pending';
}

export function toggleMission(id, force) {
  const d = P();
  const on = force ?? !d.missions[id];
  if (on) d.missions[id] = new Date().toISOString(); else delete d.missions[id];
  commit('mission');
  return on;
}

export function renderMissions(view, param) {
  const d = P();
  const g = DB.guide;
  const total = DB.missions.length;
  const done = () => DB.missions.filter(m => d.missions[m.id]).length;
  let selected = 1;
  const firstPending = DB.missions.slice().sort((a, b) => a.chapter - b.chapter || a.order - b.order).find(m => !d.missions[m.id]);
  if (firstPending) selected = firstPending.chapter;

  view.innerHTML = `
  <div class="page-head"><div><div class="eyebrow">Guía</div><h1>Misiones</h1>
  <p>${total} misiones principales en 5 capítulos, según guías de comunidad ${tags(['COMUNIDAD'])}. El orden y los nombres coinciden en varias fuentes; objetivos, pasos y recompensas de cada misión aún no se han verificado.</p></div>
  <div style="min-width:240px"><div class="row-between"><strong>Tu progreso</strong><span id="mPct"></span></div><div id="mBar"></div></div></div>

  ${tabBar(['Historia', 'Golpes y robos', 'Desbloqueos', 'Finales'], 'Apartados de misiones')}

  <div data-panel="0">
    <div class="callout warn mb-2"><span class="callout-ico">⚠</span><p>Las misiones terminadas <strong>no se pueden repetir</strong> y no hay selección de capítulo. Guarda a mano en varias ranuras antes de las misiones marcadas como <span class="flag flag-pnr">Sin retorno</span> ${tags(['COMUNIDAD'])}.</p></div>
    <div class="timeline" id="timeline" role="group" aria-label="Capítulos"></div>
    <div id="chapter"></div>
  </div>

  <div data-panel="1" hidden>
    <h2>Los tres grandes golpes</h2>
    ${spoiler(1, `<div class="grid grid-3">${g.heists.map(h => `<div class="card"><h3>${esc(h.name)}</h3><p class="small muted">${esc(h.when)}</p><p>${esc(h.prep)}</p><p><strong>Botín:</strong> ${esc(h.reward)}</p></div>`).join('')}</div>`, 'Golpes de la historia')}
    <h2 class="mt-3">Robos sueltos</h2>
    <div class="table-wrap"><table><thead><tr><th>Tipo</th><th class="num">Cuántos</th><th>Desde</th><th>Botín</th><th>Necesitas</th></tr></thead><tbody>
    ${g.robberies.map(r => `<tr><td><strong>${esc(r.type)}</strong></td><td class="num">${esc(r.n)}</td><td>${esc(r.opens)}</td><td>${esc(r.loot)}</td><td>${esc(r.need)}</td></tr>`).join('')}</tbody></table></div>
    <p class="tiny muted mt-1">Cifras de guías de comunidad ${tags(['COMUNIDAD'])}.</p>
    <div class="grid grid-2 mt-2">
      <div class="card"><h3>Robo limpio</h3><ol>${g.cleanRobbery.map(t => `<li>${richText(t)}</li>`).join('')}</ol></div>
      <div class="card"><h3>Ruta de huida</h3><ol>${g.escapeRoute.map(t => `<li>${richText(t)}</li>`).join('')}</ol></div>
    </div>
  </div>

  <div data-panel="2" hidden>
    <h2>Qué desbloquea cada cosa</h2>
    ${spoiler(1, `<div class="table-wrap"><table><thead><tr><th>Al completar / conseguir</th><th>Se desbloquea</th></tr></thead><tbody>
    ${g.unlocks.map(u => `<tr><td>${esc(u.from)}</td><td><strong>${esc(u.to)}</strong></td></tr>`).join('')}</tbody></table></div>`, 'Desbloqueos de la historia')}
    <h3 class="mt-3">Misiones que desbloquean sistemas</h3>
    <div id="unlockMissions"></div>
  </div>

  <div data-panel="3" hidden>
    <h2>Finales</h2>
    ${spoiler(2, `<p>${richText(g.endings.intro)}</p>
      <div class="table-wrap"><table><thead><tr><th>Factor</th><th>Cómo influye</th><th>Qué hacer</th></tr></thead><tbody>
      ${g.endings.factors.map(f => `<tr><td><strong>${esc(f.f)}</strong></td><td>${richText(f.how)}</td><td>${richText(f.todo)}</td></tr>`).join('')}</tbody></table></div>
      <div class="callout info mt-2"><span class="callout-ico">★</span><p>${richText(g.endings.best)}</p></div>
      <h3 class="mt-2">Relación entre Jason y Lucia</h3><p>${richText(g.relationship.levels)}</p>
      <div class="grid grid-2"><div class="card card-tight"><h4>Sube</h4><ul>${g.relationship.up.map(t => `<li>${richText(t)}</li>`).join('')}</ul></div>
      <div class="card card-tight"><h4>Baja</h4><ul>${g.relationship.down.map(t => `<li>${richText(t)}</li>`).join('')}</ul></div></div>`, 'Finales y factores que los deciden')}
  </div>`;

  wireTabs(view);

  function header() {
    const n = done();
    view.querySelector('#mPct').textContent = `${n} / ${total} · ${pct(n, total)}%`;
    view.querySelector('#mBar').innerHTML = bar(pct(n, total));
    animateBars(view.querySelector('#mBar'));
  }

  function drawTimeline() {
    view.querySelector('#timeline').innerHTML = g.chapters.map(ch => {
      const ms = chapterMissions(ch.n); const k = ms.filter(m => d.missions[m.id]).length;
      return `<button class="tl-step ${k === ms.length ? 'complete' : ''}" type="button" data-ch="${ch.n}" aria-pressed="${ch.n === selected}">
        <span class="tl-dot">${ch.n}</span><strong class="small">${esc(isHidden(ch.spoiler, ch.n) ? 'Capítulo ' + ch.n : ch.title)}</strong><small>${k}/${ms.length} misiones</small></button>`;
    }).join('');
  }

  function missionRow(m) {
    const st = missionState(m);
    return `<div class="mission-row ${st === 'done' ? 'done' : ''}" id="row-${m.id}">
      <input type="checkbox" class="m-check" data-mid="${m.id}" id="mc-${m.id}" ${st === 'done' ? 'checked' : ''} aria-label="Marcar ${esc(m.name)} como completada" style="width:24px;height:24px;flex:0 0 24px;accent-color:var(--pink);margin-top:3px">
      <span class="m-num">${m.order}</span>
      <div class="m-main"><label for="mc-${m.id}" class="m-name"><strong>${esc(m.name)}</strong></label>${m.flags.map(flagHTML).join('')}
        ${st === 'next' ? '<span class="badge badge-pending" style="margin-left:6px">Siguiente</span>' : ''}
        ${m.note ? `<div class="small muted">${esc(m.note)}</div>` : ''}</div>
      <a class="btn btn-xs" href="#/misiones/${m.id}">Ficha</a></div>`;
  }

  function drawChapter() {
    const ch = g.chapters.find(c => c.n === selected);
    const ms = chapterMissions(ch.n);
    const k = ms.filter(m => d.missions[m.id]).length;
    const maxSp = Math.max(ch.spoiler, ...ms.map(m => m.spoiler));
    const pnr = ms.filter(m => m.flags.includes('pnr'));
    view.querySelector('#chapter').innerHTML = `
      <div class="card card-neon">
        <div class="row-between"><div><div class="eyebrow">Capítulo ${ch.n} · ${esc(ch.area)}</div>
          <h2 class="mb-0">${spoiler(ch.spoiler, esc(ch.title), 'Título del capítulo', ch.n)}</h2></div>
          <div style="min-width:200px"><div class="row-between small"><span>${k} de ${ms.length}</span><span>${pct(k, ms.length)}%</span></div>${bar(pct(k, ms.length), 'teal')}</div></div>
        <div class="row mt-1"><button class="btn btn-sm" data-chall="1">✓ Marcar capítulo completo</button><button class="btn btn-sm" data-chall="0">↺ Desmarcar capítulo</button></div>
      </div>
      <div class="grid grid-2 mt-2">
        <div class="card"><h3>Lo más importante</h3>${spoiler(ch.spoiler, `<ul>${ch.highlights.map(h => `<li>${richText(h)}</li>`).join('')}</ul>`, '', ch.n)}</div>
        <div class="card"><h3>Perdibles antes de avanzar</h3>
          ${ch.missables.length ? spoiler(ch.spoiler, `<ul class="checklist">${ch.missables.map((t, i) => { const key = `c${ch.n}-${i}`; return `<li class="${d.chapterChecks[key] ? 'done' : ''}"><input type="checkbox" id="mi-${key}" data-miss="${key}" ${d.chapterChecks[key] ? 'checked' : ''}><label class="cl-text" for="mi-${key}">${richText(t)}</label></li>`; }).join('')}</ul>`, '', ch.n) : '<p class="muted">La guía no recoge perdibles en este capítulo.</p>'}
          ${ch.pnr ? `<div class="callout danger mt-1"><span class="callout-ico">⛔</span><p>${spoiler(ch.spoiler, richText(ch.pnr), '', ch.n)}</p></div>` : ''}
          ${pnr.length ? `<p class="small mt-1"><strong>Puntos sin retorno:</strong> ${spoiler(maxSp, pnr.map(m => esc(m.name)).join(', '), '', ch.n)}</p>` : ''}</div>
      </div>
      <h3 class="mt-3">Misiones del capítulo</h3>
      ${spoiler(maxSp, `<div class="stack" id="mlist">${ms.map(missionRow).join('')}</div>`, `Nombres de las misiones del capítulo ${ch.n}`, ch.n)}
      <p class="mt-1">${sourceLinks(ms[0]?.sources)}</p>`;
    animateBars(view.querySelector('#chapter'));
  }

  function drawUnlockMissions() {
    const ms = DB.missions.filter(m => m.flags.includes('desbloqueo') || m.flags.includes('golpe') || m.flags.includes('trofeo'));
    view.querySelector('#unlockMissions').innerHTML = spoiler(1, `<div class="stack">${ms.map(m => `<div class="mission-row ${d.missions[m.id] ? 'done' : ''}"><span class="m-num">${m.chapter}</span><div class="m-main"><a class="m-name" href="#/misiones/${m.id}"><strong>${esc(m.name)}</strong></a>${m.flags.map(flagHTML).join('')}${m.note ? `<div class="small muted">${esc(m.note)}</div>` : ''}</div><span class="badge">${d.missions[m.id] ? '✓ Hecha' : 'Pendiente'}</span></div>`).join('')}</div>`, 'Misiones clave');
  }

  function drawAll() { header(); drawTimeline(); drawChapter(); drawUnlockMissions(); }
  drawAll();

  view.querySelector('#timeline').addEventListener('click', e => { const b = e.target.closest('[data-ch]'); if (!b) return; selected = Number(b.dataset.ch); drawTimeline(); drawChapter(); });
  view.querySelector('#chapter').addEventListener('change', e => {
    const c = e.target;
    if (c.dataset.mid) { const on = toggleMission(c.dataset.mid, c.checked); if (on) toast('Misión registrada como completada.', { type: 'success', duration: 1800 }); drawAll(); }
    if (c.dataset.miss) { if (c.checked) d.chapterChecks[c.dataset.miss] = 1; else delete d.chapterChecks[c.dataset.miss]; commit('chapter-check'); c.closest('li').classList.toggle('done', c.checked); }
  });
  view.querySelector('#chapter').addEventListener('click', e => {
    const b = e.target.closest('[data-chall]'); if (!b) return;
    const on = b.dataset.chall === '1';
    chapterMissions(selected).forEach(m => { if (on) d.missions[m.id] = d.missions[m.id] || new Date().toISOString(); else delete d.missions[m.id]; });
    commit('mission'); drawAll();
    toast(on ? `Capítulo ${selected} marcado como completo.` : `Capítulo ${selected} desmarcado.`, { type: 'success', duration: 2000 });
  });

  if (param) { const m = byId('missions', param); if (m) { selected = m.chapter; drawTimeline(); drawChapter(); openMission(m, drawAll); } else toast('No existe esa misión.', { type: 'error' }); }
  const refresh = () => drawAll();
  window.addEventListener('missions-refresh', refresh);
  return () => window.removeEventListener('missions-refresh', refresh);
}

export function openMission(m) {
  const ch = DB.guide.chapters.find(c => c.n === m.chapter);
  const prev = DB.missions.find(x => x.chapter === m.chapter && x.order === m.order - 1) || (m.order === 1 ? chapterMissions(m.chapter - 1).slice(-1)[0] : null);
  const done = !!P().missions[m.id];
  const rows = [['Capítulo', `${m.chapter} · ${esc(chapterTitle(ch))}`], ['Orden', `${m.order} de ${chapterMissions(m.chapter).length}`], ['Personaje', val(m.character)],
    ['Requisitos', prev ? `Completar «${esc(prev.name)}» (orden de la historia)` : 'Ninguno: es la primera misión'], ['Objetivos', val(m.objectives)], ['Ubicación', val(m.location)],
    ['Recompensas', val(m.rewards)], ['Desbloqueos', m.flags.includes('desbloqueo') && m.note ? esc(m.note) : val(null)], ['Perdibles', m.flags.includes('perdible') ? `Sí: ${esc(m.note || 'revisa los perdibles del capítulo')}` : 'No consta'],
    ['Punto sin retorno', m.flags.includes('pnr') ? '<strong style="color:var(--red)">Sí: guarda antes</strong>' : 'No consta']];
  const body = openModal(spoiler(m.spoiler, esc(m.name), 'Nombre de la misión', m.chapter), `
    ${spoiler(m.spoiler, `<p>${m.flags.map(flagHTML).join(' ')} ${tags(m.tags)}</p>
    ${m.note ? `<div class="callout info"><span class="callout-ico">ℹ</span><p>${esc(m.note)}</p></div>` : ''}
    <div class="table-wrap mt-2"><table><tbody>${rows.map(([k, x]) => `<tr><th scope="row">${k}</th><td>${x}</td></tr>`).join('')}</tbody></table></div>
    <h3 class="mt-2">Guía paso a paso</h3>
    ${m.steps && m.steps.length ? `<ol>${m.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>` : '<p class="pending">Pendiente de verificar: ninguna fuente fiable publica todavía el paso a paso de esta misión. Puedes añadirlo desde el editor local.</p>'}
    <p>${sourceLinks(m.sources)}</p>`, '', m.chapter)}
    <div class="modal-actions"><button class="btn" data-m="share">🔗 Copiar enlace</button>
    <button class="btn ${done ? 'is-on' : 'btn-primary'}" data-m="done">${done ? '✓ Completada (desmarcar)' : 'Marcar como completada'}</button></div>`,
  { onClose: () => { if (location.hash === '#/misiones/' + m.id) history.replaceState(null, '', '#/misiones'); } });
  body.querySelector('[data-m="share"]').addEventListener('click', () => copyLink('#/misiones/' + m.id));
  body.querySelector('[data-m="done"]').addEventListener('click', e => {
    const on = toggleMission(m.id);
    e.currentTarget.className = 'btn ' + (on ? 'is-on' : 'btn-primary');
    e.currentTarget.textContent = on ? '✓ Completada (desmarcar)' : 'Marcar como completada';
    window.dispatchEvent(new Event('missions-refresh'));
  });
}

/* ================= Trofeos y logros ================= */
const TYPE_NAMES = { platino: 'Platino', oro: 'Oro', plata: 'Plata', bronce: 'Bronce' };
const CAT_NAMES = { historia: 'Historia', exploracion: 'Exploración', combate: 'Combate', actividades: 'Actividades', desconocidos: 'Desconocidos' };

export function renderTrophies(view) {
  const d = P(); const g = DB.guide; const list = DB.trophies;
  const state = { q: '', cat: '', type: '', status: '', platform: settings.platform === 'xbox' ? 'xbox' : 'ps' };
  const counts = Object.keys(TYPE_NAMES).map(t => [t, list.filter(x => x.type === t).length]);

  view.innerHTML = `
  <div class="page-head"><div><div class="eyebrow">Guía</div><h1>Trofeos y logros</h1>
  <p>${list.length} trofeos de PlayStation: ${counts.map(([t, n]) => `<span class="t-${t}">${n} ${TYPE_NAMES[t].toLowerCase()}</span>`).join(', ')}. En Xbox se espera la misma lista como logros, pero la puntuación (G) de cada uno no está confirmada ${tags(['SIN CONFIRMAR'])}.</p></div>
  <div style="min-width:240px"><div class="row-between"><strong>Obtenidos</strong><span id="tPct"></span></div><div id="tBar"></div></div></div>

  <div class="toolbar">
    <div class="chips" role="group" aria-label="Plataforma"><button class="chip" data-plat="ps" aria-pressed="${state.platform === 'ps'}">PlayStation</button><button class="chip" data-plat="xbox" aria-pressed="${state.platform === 'xbox'}">Xbox</button></div>
    <label class="sr-only" for="tq">Buscar</label><input id="tq" type="search" placeholder="Buscar trofeo…">
    <label class="sr-only" for="tcat">Categoría</label><select id="tcat"><option value="">Todas las categorías</option>${Object.entries(CAT_NAMES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
    <label class="sr-only" for="ttype">Tipo</label><select id="ttype"><option value="">Todos los tipos</option>${Object.entries(TYPE_NAMES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
    <label class="sr-only" for="tst">Estado</label><select id="tst"><option value="">Todos</option><option value="got">Obtenidos</option><option value="todo">Pendientes</option><option value="missable">Perdibles</option><option value="hidden">Ocultos</option></select>
  </div>
  <div class="grid" style="grid-template-columns:minmax(0,1fr) 320px" id="tLayout">
    <div><p class="tiny muted" id="tcount"></p><div class="stack" id="tlist"></div></div>
    <aside class="stack">
      <div class="card card-tight"><h3>Datos clave</h3><table><tbody>${g.trophyFacts.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${richText(v)}</td></tr>`).join('')}</tbody></table></div>
      <div class="card card-tight"><h3>Ruta al platino</h3><ol class="small">${g.platinumRoute.map(t => `<li>${richText(t)}</li>`).join('')}</ol></div>
      <div class="card card-tight"><h3>Rareza y dificultad</h3><p class="small muted">No mostramos porcentajes de rareza: dependen de estadísticas de jugadores que no son fiables tan cerca del lanzamiento. La dificultad aparece solo cuando la guía base la indica.</p></div>
    </aside>
  </div>`;

  const listEl = view.querySelector('#tlist');
  function header() {
    const n = list.filter(t => d.trophies[t.id]).length;
    view.querySelector('#tPct').textContent = `${n} / ${list.length} · ${pct(n, list.length)}%`;
    view.querySelector('#tBar').innerHTML = bar(pct(n, list.length), 'teal'); animateBars(view.querySelector('#tBar'));
  }
  function draw() {
    const q = state.q.toLowerCase();
    const items = list.filter(t => (!state.cat || t.category === state.cat) && (!state.type || t.type === state.type)
      && (!state.status || (state.status === 'got' ? d.trophies[t.id] : state.status === 'todo' ? !d.trophies[t.id] : state.status === 'missable' ? t.missable : t.hidden))
      && (!q || (`${t.name} ${t.description}`).toLowerCase().includes(q)));
    view.querySelector('#tcount').textContent = `${items.length} de ${list.length}`;
    const label = state.platform === 'xbox' ? 'Logro' : 'Trofeo';
    listEl.innerHTML = items.length ? items.map(t => {
      const got = !!d.trophies[t.id];
      const lvl = Math.max(t.spoiler, t.hidden ? 1 : 0);
      const inner = `<div class="row-between"><div><h3 class="mb-0">${esc(t.name)}</h3><p class="mb-0">${esc(t.description)}</p></div></div>
        <p class="tiny mb-0 mt-1"><span class="badge">${CAT_NAMES[t.category] || esc(t.category)}</span> ${t.hidden ? '<span class="badge">Oculto</span>' : ''} ${t.missable ? '<span class="flag flag-perdible">Perdible</span>' : ''} · Dificultad: ${val(t.difficulty)}</p>
        ${t.guide ? `<details class="acc"><summary>Guía</summary><div class="acc-body">${richText(t.guide)}</div></details>` : ''}`;
      return `<div class="card card-tight row" style="align-items:flex-start;gap:14px;${got ? 'border-color:var(--green)' : ''}">
        <div style="text-align:center;min-width:72px"><div class="t-${t.type}" style="font-size:1.9rem" aria-hidden="true">🏆</div><div class="tiny t-${t.type}"><strong>${state.platform === 'xbox' ? 'G pendiente' : TYPE_NAMES[t.type]}</strong></div></div>
        <div style="flex:1;min-width:0">${spoiler(lvl, inner, t.hidden ? `${label} oculto` : 'Spoiler')}</div>
        <label class="check"><input type="checkbox" data-tid="${t.id}" ${got ? 'checked' : ''}><span class="small">${got ? 'Obtenido' : 'Obtener'}</span></label></div>`;
    }).join('') : '<div class="empty">No hay trofeos con esos filtros.</div>';
  }
  header(); draw();

  view.querySelector('#tq').addEventListener('input', e => { state.q = e.target.value; draw(); });
  view.querySelector('#tcat').addEventListener('change', e => { state.cat = e.target.value; draw(); });
  view.querySelector('#ttype').addEventListener('change', e => { state.type = e.target.value; draw(); });
  view.querySelector('#tst').addEventListener('change', e => { state.status = e.target.value; draw(); });
  view.querySelectorAll('[data-plat]').forEach(b => b.addEventListener('click', () => {
    state.platform = b.dataset.plat; view.querySelectorAll('[data-plat]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); draw();
  }));
  listEl.addEventListener('change', e => {
    const c = e.target.closest('[data-tid]'); if (!c) return;
    if (c.checked) { d.trophies[c.dataset.tid] = new Date().toISOString(); toast(`${byId('trophies', c.dataset.tid).name}`, { type: 'success', title: 'Trofeo registrado', duration: 2000 }); }
    else delete d.trophies[c.dataset.tid];
    commit('trophy'); header(); draw();
  });
  const mq = matchMedia('(max-width: 1000px)');
  const fit = () => { view.querySelector('#tLayout').style.gridTemplateColumns = mq.matches ? '1fr' : 'minmax(0,1fr) 320px'; };
  fit(); mq.addEventListener('change', fit);
  return () => mq.removeEventListener('change', fit);
}
export { fmtNum, fmtMoney };
