/**
 * home.js — Página de inicio modular.
 * Cabecera cinematográfica con saludo, nivel y progreso; debajo, módulos que el
 * usuario puede ocultar y reordenar (se guarda en Ajustes → homeLayout).
 */
import { DB, places } from './data.js';
import { activeProfile, P, settings, saveSettings } from './storage.js';
import { esc, fmtDate, fmtNum, fmtMoney, ring, bar, animateBars, animateCounts, isHidden, spoiler, richText, vehicleArt, currentChapter, toast } from './ui.js';
import { computeProgress, recommendationsHTML, totalHours } from './progress.js';
import { levelInfo, activityText, profileAvatar } from './achievements.js';
import { newsItem } from './info.js';
import { openSearch } from './search.js';
import { challengesWidgetHTML, claimByKey } from './challenges.js';
import { cardsWidgetHTML } from './cards.js';

export const QUICK = [
  { href: '#/mapa', icon: '🗺', name: 'Leonida Maps', sub: 'Condados, rutas y marcadores' },
  { href: '#/asistente', icon: '🤖', name: 'Leonida AI', sub: 'Pregunta qué hacer' },
  { href: '#/misiones', icon: '🎬', name: 'Misiones', sub: '5 capítulos' },
  { href: '#/garaje', icon: '🏁', name: 'Garage', sub: 'Tu colección' },
  { href: '#/trofeos', icon: '🏆', name: 'Trofeos', sub: 'Ruta al platino' },
  { href: '#/100', icon: '✅', name: 'Guía del 100 %', sub: 'Checklist automática' },
  { href: '#/sesion', icon: '⏳', name: 'Planificador', sub: '¿Cuánto tiempo tienes?' },
  { href: '#/enciclopedia', icon: '📖', name: 'Enciclopedia', sub: 'Todas las fichas' },
  { href: '#/secretos', icon: '🗂', name: 'Leonida Files', sub: 'Misterios y teorías' },
  { href: '#/quiz', icon: '❓', name: 'Quiz', sub: 'Pon a prueba lo que sabes' },
  { href: '#/customs', icon: '🎨', name: 'Customs', sub: 'Configurador visual' },
  { href: '#/museo', icon: '🏛', name: 'Museo GTA', sub: 'Historia de la saga' },
  { href: '#/companero', icon: '🎮', name: 'Modo compañero', sub: 'Para jugar con el móvil al lado' },
  { href: '#/retos', icon: '🎯', name: 'Retos', sub: 'Diarios, semanales y mensuales' },
  { href: '#/cartas', icon: '🃏', name: 'Cartas', sub: 'Tu álbum de Leonida' },
  { href: '#/comparar', icon: '⚖', name: 'Comparador', sub: 'Vehículos, armas, ediciones…' }
];

/** Módulos disponibles: id, título, ancho (de 12 columnas) y función que pinta el contenido. */
const MODULES = [
  { id: 'progress', name: 'Tu progreso', w: 'w4', html: modProgress },
  { id: 'next', name: 'Objetivo recomendado', w: 'w4', html: () => recommendationsHTML(3) },
  { id: 'missions', name: 'Misiones pendientes', w: 'w4', html: modMissions },
  { id: 'quick', name: 'Accesos rápidos', w: 'w12', html: () => `<div class="quick-grid stagger">${QUICK.map(q => `<a class="card card-hover quick-link" href="${q.href}"><span class="q-ico" aria-hidden="true">${q.icon}</span><strong>${q.name}</strong><small>${q.sub}</small></a>`).join('')}</div>` },
  { id: 'news', name: 'Últimas novedades', w: 'w6', html: () => `<div class="stack">${[...DB.news].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3).map(newsItem).join('')}</div><a class="btn btn-sm mt-1" href="#/noticias">Ver todas</a>` },
  { id: 'curio', name: 'Curiosidad del día', w: 'w6', html: modCurio },
  { id: 'vehicles', name: 'Vehículos destacados', w: 'w6', html: modVehicles },
  { id: 'collectibles', name: 'Coleccionables pendientes', w: 'w6', html: modCollectibles },
  { id: 'activity', name: 'Actividad reciente', w: 'w6', html: modActivity },
  { id: 'bars', name: 'Tu avance', w: 'w6', html: modBars },
  { id: 'stats', name: 'Estadísticas de la enciclopedia', w: 'w12', html: modStats },
  { id: 'challenges', name: 'Retos de hoy', w: 'w4', html: challengesWidgetHTML },
  { id: 'cards', name: 'Álbum de cartas', w: 'w4', html: cardsWidgetHTML },
  { id: 'goals', name: 'Objetivos personales', w: 'w4', html: modGoals }
];

/** Plantillas de inicio: orden y módulos visibles. */
export const PRESETS = {
  principiante: { name: 'Principiante', show: ['next', 'progress', 'quick', 'missions', 'curio', 'news'] },
  explorador: { name: 'Explorador', show: ['progress', 'quick', 'challenges', 'collectibles', 'cards', 'activity', 'curio'] },
  coleccionista: { name: 'Coleccionista', show: ['cards', 'collectibles', 'vehicles', 'bars', 'challenges', 'progress'] },
  completista: { name: 'Completista', show: ['bars', 'progress', 'collectibles', 'missions', 'goals', 'challenges', 'stats'] },
  minimalista: { name: 'Minimalista', show: ['progress', 'next'] },
  gamer: { name: 'Gamer', show: ['challenges', 'progress', 'missions', 'goals', 'cards', 'quick', 'activity'] }
};
const SIZES = ['w4', 'w6', 'w8', 'w12'];

function layout() {
  const saved = settings.homeLayout || {};
  const ids = MODULES.map(m => m.id);
  const order = (saved.order || []).filter(id => ids.includes(id));
  for (const id of ids) if (!order.includes(id)) order.push(id);
  return { order, hidden: { ...(saved.hidden || {}) }, size: { ...(saved.size || {}) } };
}

export function renderHome(view) {
  const prof = activeProfile();
  const { overall } = computeProgress();
  const lvl = levelInfo();
  const h = new Date().getHours();
  const hello = h < 6 ? 'Buenas noches' : h < 13 ? 'Buenos días' : h < 21 ? 'Buenas tardes' : 'Buenas noches';
  const started = Object.keys(P().missions).length > 0;
  let editing = false;
  const lr = settings.lastRoute;
  const resume = lr && typeof lr.hash === 'string' && /^#\/[\w\-/%.]*$/.test(lr.hash) ? lr : null;

  view.innerHTML = `
  <section class="home-hero">
    <img class="hero-art" src="assets/images/hero.svg" alt="" width="1600" height="700" decoding="async" fetchpriority="high">
    <div style="max-width:720px">
      <div class="greet row" style="gap:10px">${profileAvatar(P(), 'lg')}<span>${hello}, <strong>${esc(prof.name)}</strong></span></div>
      <h1>Leonida <span>Hub</span></h1>
      <p>Tu centro de mando <strong>no oficial</strong> para GTA VI: enciclopedia, mapa, asistente, garaje y todo tu progreso. Sin datos inventados.</p>
      <div class="hero-meta">
        <span class="pill">${lvl.rank.icon} Nivel ${lvl.level} · ${esc(lvl.title)}</span>
        <span class="pill">📊 ${overall}% registrado</span>
        <span class="pill">📕 Capítulo ${currentChapter()}</span>
        <span class="pill">⏱ ${fmtNum(totalHours())} h</span>
      </div>
      <div class="row">
        <button class="btn" type="button" id="heroSearch"><span aria-hidden="true">⌕</span> Buscar <kbd>Ctrl K</kbd></button>
        <a class="btn btn-primary" href="#/mapa">🌴 Explorar Leonida</a>
        <a class="btn btn-sunset" href="#/panel">${started ? '▶ Continuar mi partida' : '▶ Empezar mi progreso'}</a>
      </div>
      ${resume ? `<a class="resume-link mt-1" href="${esc(resume.hash)}">↩ Continuar donde lo dejé: <strong>${esc(resume.title || 'última página')}</strong> <span class="tiny muted">· ${fmtDate(resume.at, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span></a>` : ''}
    </div>
  </section>
  <div class="row-between mb-1"><h2 class="section-title mb-0">Tu inicio</h2>
    <div class="row"><label class="sr-only" for="homePreset">Plantilla de inicio</label><select id="homePreset" class="select-sm"><option value="">Plantilla…</option>${Object.entries(PRESETS).map(([k, p]) => `<option value="${k}">${esc(p.name)}</option>`).join('')}</select>
    <button class="btn btn-sm" id="editHome" aria-pressed="false">✎ Personalizar inicio</button><button class="btn btn-sm" id="resetHome" hidden>↺ Restablecer</button></div></div>
  <div class="home-modules" id="modules"></div>`;

  function draw() {
    const { order, hidden, size } = layout();
    const box = view.querySelector('#modules');
    box.innerHTML = order.map((id, i) => {
      const m = MODULES.find(x => x.id === id);
      if (hidden[id] && !editing) return '';
      let inner = '';
      try { inner = m.html(); } catch (e) { console.warn(e); inner = '<p class="muted small">No se pudo mostrar este módulo.</p>'; }
      const isCard = id !== 'quick' && id !== 'stats';
      const w = SIZES.includes(size[id]) ? size[id] : m.w;
      const sizeName = { w4: 'pequeño', w6: 'mediano', w8: 'grande', w12: 'ancho completo' }[w];
      return `<section class="hm ${w} ${isCard ? 'card' : ''} ${hidden[id] ? 'is-hidden' : ''}" data-mod="${id}" aria-label="${esc(m.name)}">
        ${editing ? `<div class="hm-edit"><button class="btn btn-xs" data-mv="-1" data-id="${id}" ${i === 0 ? 'disabled' : ''} aria-label="Subir ${esc(m.name)}">↑</button><button class="btn btn-xs" data-mv="1" data-id="${id}" ${i === order.length - 1 ? 'disabled' : ''} aria-label="Bajar ${esc(m.name)}">↓</button><button class="btn btn-xs" data-size="${id}" aria-label="Tamaño de ${esc(m.name)}: ${sizeName}. Pulsa para cambiarlo">⇔ ${sizeName}</button><button class="btn btn-xs" data-hide="${id}" aria-pressed="${!hidden[id]}">${hidden[id] ? 'Mostrar' : 'Ocultar'}</button></div>` : ''}
        <div class="hm-head"><h2>${esc(m.name)}</h2></div>${inner}</section>`;
    }).join('') || '<div class="empty hm w12">Has ocultado todos los módulos. Pulsa «Personalizar inicio» para mostrarlos.</div>';
    animateBars(box); animateCounts(box);
  }
  draw();

  const save = l => saveSettings({ homeLayout: l });
  view.querySelector('#modules').addEventListener('click', e => {
    const cl = e.target.closest('[data-claim]');
    if (cl) { if (claimByKey(cl.dataset.claim)) draw(); return; }
    const sz = e.target.closest('[data-size]');
    if (sz) {
      const l = layout(); const id = sz.dataset.size; const m = MODULES.find(x => x.id === id);
      const cur = SIZES.includes(l.size[id]) ? l.size[id] : m.w; l.size[id] = SIZES[(SIZES.indexOf(cur) + 1) % SIZES.length];
      save(l); draw(); view.querySelector(`[data-size="${id}"]`)?.focus(); return;
    }
    const mv = e.target.closest('[data-mv]'); const hd = e.target.closest('[data-hide]');
    if (!mv && !hd) return;
    const l = layout();
    if (mv) { const i = l.order.indexOf(mv.dataset.id); const j = i + Number(mv.dataset.mv); if (j < 0 || j >= l.order.length) return; [l.order[i], l.order[j]] = [l.order[j], l.order[i]]; }
    if (hd) { const id = hd.dataset.hide; if (l.hidden[id]) delete l.hidden[id]; else l.hidden[id] = true; }
    save(l); draw();
    const again = view.querySelector(mv ? `[data-mv="${mv.dataset.mv}"][data-id="${mv.dataset.id}"]` : `[data-hide="${hd.dataset.hide}"]`);
    if (again && !again.disabled) again.focus();
  });
  const editBtn = view.querySelector('#editHome'); const resetBtn = view.querySelector('#resetHome');
  editBtn.addEventListener('click', () => {
    editing = !editing; editBtn.setAttribute('aria-pressed', String(editing)); editBtn.textContent = editing ? '✓ Terminar' : '✎ Personalizar inicio'; resetBtn.hidden = !editing; draw();
  });
  resetBtn.addEventListener('click', () => { save(null); draw(); toast('Inicio restablecido.', { duration: 1500 }); });
  view.querySelector('#heroSearch').addEventListener('click', () => openSearch());
  view.querySelector('#homePreset').addEventListener('change', e => {
    const p = PRESETS[e.target.value]; if (!p) return;
    const ids = MODULES.map(m => m.id);
    const order = [...p.show, ...ids.filter(id => !p.show.includes(id))];
    save({ order, hidden: Object.fromEntries(ids.filter(id => !p.show.includes(id)).map(id => [id, true])), size: {} });
    draw(); toast(`Plantilla «${p.name}» aplicada. Puedes ajustarla con «Personalizar inicio».`, { duration: 2600 });
    e.target.value = '';
  });
}

/* ---------------- Módulos ---------------- */
function modProgress() {
  const { overall } = computeProgress(); const lvl = levelInfo();
  return `<a class="row" href="#/panel" style="gap:16px;color:inherit;text-decoration:none">${ring(overall)}
    <div><p class="small muted mb-1">Registrado en esta web. Es independiente del % oficial del juego.</p>
    <p class="small mb-1">${lvl.rank.icon} ${esc(lvl.rank.name)} · ${fmtNum(lvl.xp)} XP</p>${bar(lvl.progress, 'teal')}</div></a>`;
}
function modMissions() {
  const d = P(); const ch = currentChapter();
  const pending = DB.missions.filter(m => !d.missions[m.id]).sort((a, b) => a.chapter - b.chapter || a.order - b.order).slice(0, 5);
  if (!pending.length) return '<p class="small">🎉 Has registrado todas las misiones principales.</p>';
  return `<ul class="mini-list">${pending.map(m => `<li><span aria-hidden="true">✦</span><span class="grow"><a href="#/misiones/${m.id}">${isHidden(m.spoiler, m.chapter) ? `Capítulo ${m.chapter} · misión ${m.order}` : esc(m.name)}</a></span><span class="tiny muted">C${m.chapter}</span></li>`).join('')}</ul>
    <p class="tiny muted mt-1 mb-0">Capítulo actual: ${ch}. <a href="#/misiones">Ver todas</a></p>`;
}
function modVehicles() {
  const d = P();
  const list = [...DB.vehicles].filter(v => !isHidden(v.spoiler)).sort((a, b) => (Number(!!d.vehicles.owned[a.id]) - Number(!!d.vehicles.owned[b.id])) || ((b.speed || 0) - (a.speed || 0)) || ((b.price || 0) - (a.price || 0))).slice(0, 3);
  return `<div class="featured-cars">${list.map(v => `<a href="#/vehiculos/${v.id}" class="card-hover">${vehicleArt(v.category)}<strong class="small">${esc(v.name)}</strong><div class="tiny muted">${esc(v.category)} · ${v.price ? fmtMoney(v.price) : 'precio pendiente'}</div>${d.vehicles.owned[v.id] ? '<span class="tiny" style="color:var(--green)">✓ En tu garaje</span>' : ''}</a>`).join('')}</div>
    <a class="btn btn-sm mt-1" href="#/garaje">Abrir Leonida Garage</a>`;
}
function modCollectibles() {
  const d = P();
  const rows = DB.collectibles.map(c => ({ c, have: Math.min(Number(d.collectibles[c.id]) || 0, c.total) })).filter(x => x.have < x.c.total).slice(0, 5);
  if (!rows.length) return '<p class="small">🎉 Todos los coleccionables registrados.</p>';
  return `<ul class="mini-list">${rows.map(({ c, have }) => `<li><span aria-hidden="true">◆</span><span class="grow">${esc(c.name)}</span><span class="tiny muted">${fmtNum(c.total - have)} pendientes</span></li>`).join('')}</ul><a class="btn btn-sm mt-1" href="#/100">Guía del 100 %</a>`;
}
/** Curiosidad del día: rota cada día entre datos documentados (con su etiqueta). */
function modCurio() {
  const g = DB.guide;
  const pool = [
    ...g.world.map(t => ({ t, href: '#/guia' })),
    ...g.myths.map(m => ({ t: `Mito: ${m.m} → ${m.r} [${m.tag}]`, href: '#/guia' })),
    ...DB.secrets.filter(s => !s.spoiler).map(s => ({ t: `${s.name}: ${s.description} [${(s.tags || [])[0] || 'COMUNIDAD'}]`, href: '#/secretos/' + s.id })),
    ...DB.characters.filter(c => !c.spoiler).flatMap(c => (c.trivia || []).map(t => ({ t: `${c.name}: ${t}`, href: '#/personajes/' + c.id })))
  ];
  const day = Math.floor(Date.now() / 86400000);
  const pick = pool[day % pool.length];
  return pick ? `<div class="curio"><p class="mb-1">${richText(pick.t)}</p><a class="tiny" href="${pick.href}">Saber más →</a></div>` : '<p class="muted">Sin curiosidades.</p>';
}
function modActivity() {
  const d = P();
  const items = d.activity.slice(0, 6);
  if (!items.length) return '<p class="small muted">Aún no hay actividad. Marca una misión, un vehículo o un lugar y aparecerá aquí.</p>';
  return `<ul class="activity">${items.map(a => { const x = activityText(a, isHidden); return `<li><span aria-hidden="true">${x.icon}</span><a href="${x.href}">${esc(x.text)}</a><time class="tiny muted">${fmtDate(a.t, { day: 'numeric', month: 'short' })}</time></li>`; }).join('')}</ul>`;
}
function modBars() {
  const { cats } = computeProgress();
  return ['missions', 'trophies', 'completion', 'collectibles', 'secrets', 'places'].map(k => `<div class="progress-row"><span class="small">${cats[k].label}</span><span class="pct small">${cats[k].pct}%</span>${bar(cats[k].pct, k === 'trophies' ? 'teal' : '')}</div>`).join('');
}
function modGoals() {
  const goals = P().goals || [];
  const open = goals.filter(g => !g.done).slice(0, 5);
  return `<p class="small mb-1">${goals.filter(g => g.done).length} de ${goals.length} cumplidos</p>
    <ul class="mini-list">${open.map(g => `<li><span aria-hidden="true">○</span><span class="grow">${esc(g.text)}</span></li>`).join('') || '<li class="muted small">Sin objetivos pendientes.</li>'}</ul>
    <a class="btn btn-sm mt-1" href="#/panel">Gestionar objetivos</a>`;
}
function modStats() {
  const stats = [
    ['🚗', DB.vehicles.length, 'vehículos'], ['🎯', DB.weapons.length, 'armas'], ['🎬', DB.missions.length, 'misiones'], ['🏆', DB.trophies.length, 'trofeos'],
    ['👤', DB.characters.length, 'personajes y bandas'], ['📍', places().length, 'lugares'], ['🗂', DB.secrets.length, 'expedientes'], ['📚', DB.sources.length, 'fuentes citadas']
  ];
  return `<div class="grid grid-4">${stats.map(([i, n, l]) => `<div class="card card-tight stat-card"><span class="stat-ico ${n % 2 ? 'teal' : ''}" aria-hidden="true">${i}</span><div class="stat"><span class="stat-value" data-count="${n}">0</span><span class="stat-label">${l}</span></div></div>`).join('')}</div>
    <p class="tiny muted mt-2">Última actualización: <strong>${fmtDate(DB.meta.lastUpdate)}</strong> · versión ${esc(DB.meta.webVersion)} · <a href="#/fuentes">cómo verificamos</a></p>`;
}
