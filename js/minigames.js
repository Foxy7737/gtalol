/**
 * minigames.js — Minijuegos de Leonida Hub.
 * Todos usan datos documentados de la base (precios publicados, años de la saga,
 * especies citadas, condados de cada lugar). Nada se inventa: si un dato falta,
 * ese elemento no entra en el juego. Cada minijuego da XP una vez al día.
 */
import { DB, places } from './data.js';
import { P, commit } from './storage.js';
import { esc, toast, fmtMoney, isHidden } from './ui.js';
import { grantXP } from './achievements.js';
import { animalSpecies, unlockCard } from './cards.js';

const GAMES = {
  memoria: { icon: '🧠', name: 'Memoria tropical', desc: 'Encuentra las 8 parejas con el menor número de movimientos.' },
  masomenos: { icon: '⚖', name: '¿Cuál cuesta más?', desc: 'Dos armas con precio publicado: elige la más cara. ¿Cuánto aguantas?' },
  timeline: { icon: '🕰', name: 'Línea temporal GTA', desc: 'Ordena cinco juegos de la saga por año de lanzamiento.' },
  fauna: { icon: '🐾', name: '¿Qué animal es?', desc: 'Clasifica especies citadas de Leonida. Cada acierto desbloquea su carta.' },
  region: { icon: '🗺', name: 'Adivina el condado', desc: '¿En qué condado de Leonida está cada lugar?' }
};
const today = () => new Date().toISOString().slice(0, 10);
const shuffle = a => { const r = [...a]; for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };
function finish(game, text) {
  const d = P(); d.stats.quizzes = (d.stats.quizzes || 0) + 1; commit('minigame');
  if (!grantXP(`mini:${game}:${today()}`, 10, `Minijuego del día: ${GAMES[game].name}`)) toast(text, { type: 'success' });
}

export function renderMinigames(view, param) {
  const g = GAMES[param] ? param : null;
  if (!g) {
    view.innerHTML = `<div class="page-head"><div><div class="eyebrow">Diversión</div><h1>Minijuegos</h1>
      <p>Juegos rápidos con datos reales de la base. Dan XP una vez al día cada uno y cuentan para las insignias de cuestionarios.</p></div><a class="btn" href="#/quiz">Ir al quiz</a></div>
      <div class="grid grid-auto">${Object.entries(GAMES).map(([k, x]) => { const done = P().xp?.[`mini:${k}:${today()}`] != null; return `<a class="card card-hover quick-link" href="#/minijuegos/${k}"><span class="q-ico" aria-hidden="true">${x.icon}</span><strong>${x.name}</strong><small>${x.desc}</small>${done ? '<span class="tiny" style="color:var(--green)">✓ XP de hoy conseguida</span>' : ''}</a>`; }).join('')}</div>`;
    return;
  }
  view.innerHTML = `<nav class="tiny muted" aria-label="Ruta"><a href="#/minijuegos">Minijuegos</a> › ${GAMES[g].name}</nav>
    <div class="page-head"><div><h1>${GAMES[g].icon} ${GAMES[g].name}</h1><p>${GAMES[g].desc}</p></div></div><div id="mg" class="card"></div>`;
  const root = view.querySelector('#mg');
  ({ memoria, masomenos, timeline, fauna, region })[g](root);
}

/* ---------- Memoria ---------- */
function memoria(root) {
  const icons = ['🦩', '🐊', '🌴', '🏎', '🛥', '🌅', '🎯', '💎'];
  const deck = shuffle([...icons, ...icons]).map((e, i) => ({ i, e, open: false, done: false }));
  let first = null, lock = false, moves = 0, pairs = 0;
  const draw = () => {
    root.innerHTML = `<p class="small" role="status">Movimientos: <strong>${moves}</strong> · Parejas: ${pairs}/8</p>
      <div class="mem-grid">${deck.map(c => `<button class="mem-card ${c.open || c.done ? 'open' : ''}" type="button" data-i="${c.i}" ${c.done ? 'disabled' : ''} aria-label="${c.open || c.done ? c.e : 'Carta tapada'}">${c.open || c.done ? c.e : '?'}</button>`).join('')}</div>
      <button class="btn mt-2" type="button" id="mgAgain">↺ Nueva partida</button>`;
    root.querySelector('#mgAgain').onclick = () => memoria(root);
  };
  draw();
  root.addEventListener('click', e => {
    const b = e.target.closest('[data-i]'); if (!b || lock) return;
    const c = deck[Number(b.dataset.i)]; if (c.open || c.done) return;
    c.open = true;
    if (!first) { first = c; draw(); return; }
    moves++;
    if (first.e === c.e) { first.done = c.done = true; pairs++; first = null; draw(); if (pairs === 8) finish('memoria', `¡Completado en ${moves} movimientos!`); return; }
    lock = true; draw(); const a = first; first = null;
    setTimeout(() => { a.open = c.open = false; lock = false; draw(); }, 800);
  });
}

/* ---------- ¿Cuál cuesta más? ---------- */
function masomenos(root) {
  const pool = DB.weapons.filter(w => typeof w.price === 'number' && w.price > 0);
  let streak = 0;
  const round = () => {
    let a, b; do { [a, b] = shuffle(pool); } while (a.price === b.price);
    root.innerHTML = `<p class="small" role="status">Racha: <strong>${streak}</strong></p><div class="grid grid-2">${[a, b].map(w => `<button class="card card-hover mg-choice" type="button" data-id="${w.id}"><strong>${esc(w.name)}</strong><span class="tiny muted">${esc(w.category || '')}</span></button>`).join('')}</div>
      <p class="tiny muted mt-1">Precios publicados en Ammu-Nation según las fuentes de la ficha de cada arma.</p>`;
    root.querySelectorAll('[data-id]').forEach(btn => btn.onclick = () => {
      const pick = btn.dataset.id === a.id ? a : b, other = pick === a ? b : a;
      const ok = pick.price > other.price;
      root.querySelectorAll('[data-id]').forEach(x => { x.disabled = true; const w = x.dataset.id === a.id ? a : b; x.insertAdjacentHTML('beforeend', `<span class="small">${fmtMoney(w.price)}</span>`); });
      if (ok) { streak++; setTimeout(round, 1100); }
      else { root.insertAdjacentHTML('beforeend', `<div class="callout warn mt-2"><span class="callout-ico">✕</span><p>Fallaste. Racha final: <strong>${streak}</strong>.</p></div><button class="btn btn-primary mt-1" type="button" id="mgAgain">Jugar otra vez</button>`); root.querySelector('#mgAgain').onclick = () => masomenos(root); if (streak >= 3) finish('masomenos', `Racha de ${streak}`); }
    });
  };
  if (pool.length < 2) { root.innerHTML = '<p class="muted">No hay suficientes precios publicados.</p>'; return; }
  round();
}

/* ---------- Línea temporal ---------- */
function timeline(root) {
  import('./museum.js').then(m => m.museumData()).then(data => {
    const all = (data?.games || []).filter(x => x.year);
    let order = shuffle(all).slice(0, 5);
    const draw = (checked = false) => {
      const sorted = [...order].sort((x, y) => x.year - y.year);
      root.innerHTML = `<p class="small">Ordena del más antiguo (arriba) al más reciente. Usa ↑ ↓.</p>
        <ol class="tl-list">${order.map((x, i) => `<li class="${checked ? (sorted[i].id === x.id ? 'ok' : 'bad') : ''}"><span class="grow"><strong>${esc(x.title)}</strong>${checked ? ` <span class="tiny">(${x.year})</span>` : ''}</span>
          <button class="btn btn-xs" type="button" data-mv="-1" data-i="${i}" ${i === 0 || checked ? 'disabled' : ''} aria-label="Subir ${esc(x.title)}">↑</button><button class="btn btn-xs" type="button" data-mv="1" data-i="${i}" ${i === order.length - 1 || checked ? 'disabled' : ''} aria-label="Bajar ${esc(x.title)}">↓</button></li>`).join('')}</ol>
        ${checked ? '<button class="btn btn-primary mt-1" type="button" id="mgAgain">Otra ronda</button>' : '<button class="btn btn-primary mt-1" type="button" id="mgCheck">Comprobar</button>'}`;
      root.querySelector('#mgCheck')?.addEventListener('click', () => { const ok = order.every((x, i) => x.year === sorted[i].year); draw(true); if (ok) finish('timeline', '¡Orden perfecto!'); else toast('Casi: revisa los marcados en rojo.', { type: 'warn' }); });
      root.querySelector('#mgAgain')?.addEventListener('click', () => timeline(root));
      root.querySelectorAll('[data-mv]').forEach(b => b.onclick = () => { const i = Number(b.dataset.i), j = i + Number(b.dataset.mv); [order[i], order[j]] = [order[j], order[i]]; draw(); root.querySelector(`[data-i="${j}"][data-mv="${b.dataset.mv}"]`)?.focus(); });
    };
    if (all.length < 5) { root.innerHTML = '<p class="muted">No hay suficientes juegos con año.</p>'; return; }
    draw();
  }).catch(() => { root.innerHTML = '<p class="muted">No se pudieron cargar los datos del museo.</p>'; });
}

/* ---------- ¿Qué animal es? ---------- */
function fauna(root) {
  const sp = animalSpecies(); const groups = [...new Set(sp.map(s => s.group))];
  let n = 0, hits = 0; const qs = shuffle(sp).slice(0, 6);
  const ask = () => {
    if (n >= qs.length) { root.innerHTML = `<p class="h3">Resultado: ${hits}/${qs.length}</p><p class="small">Cada acierto desbloquea la carta de esa especie en tu álbum.</p><div class="row"><button class="btn btn-primary" type="button" id="mgAgain">Otra ronda</button><a class="btn" href="#/cartas">Ver álbum</a></div>`; root.querySelector('#mgAgain').onclick = () => fauna(root); if (hits >= 4) finish('fauna', `${hits} aciertos`); return; }
    const q = qs[n];
    root.innerHTML = `<p class="small">Pregunta ${n + 1} de ${qs.length}</p><h2 class="h3">¿En qué grupo clasifica la guía al <strong>${esc(q.name)}</strong>?</h2>
      <div class="grid grid-2">${groups.map(gr => `<button class="btn btn-lg" type="button" data-g="${esc(gr)}">${esc(gr)}</button>`).join('')}</div>`;
    root.querySelectorAll('[data-g]').forEach(b => b.onclick = () => {
      const ok = b.dataset.g === q.group; n++;
      if (ok) { hits++; if (unlockCard('animal:' + q.id)) toast(`Carta desbloqueada: ${q.name}`, { icon: '🃏', type: 'success', duration: 1800 }); }
      else toast(`Era «${q.group}»`, { type: 'warn', duration: 1800 });
      setTimeout(ask, 500);
    });
  };
  if (!sp.length) { root.innerHTML = '<p class="muted">No hay especies en la base.</p>'; return; }
  ask();
}

/* ---------- Adivina el condado ---------- */
function region(root) {
  const regions = DB.locations.filter(r => r.kind === 'region');
  const pool = places().filter(p => p.region && regions.some(r => r.id === p.region) && !isHidden(p.spoiler || 0));
  let n = 0, hits = 0; const qs = shuffle(pool).slice(0, 8);
  const ask = () => {
    if (n >= qs.length) { root.innerHTML = `<p class="h3">Resultado: ${hits}/${qs.length}</p><div class="row"><button class="btn btn-primary" type="button" id="mgAgain">Otra ronda</button><a class="btn" href="#/mapa">Abrir el mapa</a></div>`; root.querySelector('#mgAgain').onclick = () => region(root); if (hits >= 5) finish('region', `${hits} aciertos`); return; }
    const q = qs[n];
    root.innerHTML = `<p class="small">Lugar ${n + 1} de ${qs.length}</p><h2 class="h3">¿En qué condado está <strong>${esc(q.name)}</strong>?</h2>
      <div class="grid grid-3">${regions.map(r => `<button class="btn btn-lg" type="button" data-r="${r.id}">${esc(r.name)}</button>`).join('')}</div>
      <p class="tiny muted mt-1">Según la ficha del lugar en la base de datos (el mapa de condados es conceptual).</p>`;
    root.querySelectorAll('[data-r]').forEach(b => b.onclick = () => {
      const ok = b.dataset.r === q.region; n++; if (ok) hits++;
      else toast(`Está en ${regions.find(r => r.id === q.region)?.name}`, { type: 'warn', duration: 1800 });
      setTimeout(ask, ok ? 300 : 700);
    });
  };
  if (pool.length < 4) { root.innerHTML = '<p class="muted">No hay suficientes lugares.</p>'; return; }
  ask();
}
