/**
 * stats.js — Centro de estadísticas personales.
 * Todo se calcula con lo que has registrado en esta web (nada se inventa ni se
 * estima a partir de otros jugadores). El informe PDF se genera con la función
 * de imprimir del navegador («Guardar como PDF») desde Imprimibles.
 */
import { DB } from './data.js';
import { P, activeProfile } from './storage.js';
import { esc, fmtNum, fmtDate, makeChart, PALETTE, bar, animateBars } from './ui.js';
import { computeProgress, totalHours } from './progress.js';
import { levelInfo, ACHIEVEMENTS, ACH_CATS, stateXP, bonusXP } from './achievements.js';
import { allCards, RARITIES } from './cards.js';

const weekKey = t => { const d = new Date(t); const wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd); d.setHours(0, 0, 0, 0); return d; };

/** Datos agregados reutilizables (también los usa el informe imprimible). */
export function statsData() {
  const d = P(); const { cats, overall } = computeProgress(); const lvl = levelInfo(d);
  const weeks = [];
  const now = weekKey(Date.now());
  for (let i = 11; i >= 0; i--) { const w = new Date(now); w.setDate(w.getDate() - i * 7); weeks.push({ start: w, acts: 0, hours: 0 }); }
  const idx = t => { const k = weekKey(t).getTime(); return weeks.findIndex(w => w.start.getTime() === k); };
  for (const a of d.activity) { const i = idx(Date.parse(a.t)); if (i >= 0 && a.type !== 'xp') weeks[i].acts++; }
  for (const h of d.hours) { const i = idx(Date.parse(h.date + 'T12:00:00')); if (i >= 0) weeks[i].hours += Number(h.hours) || 0; }
  const byType = {}; for (const a of d.activity) byType[a.type] = (byType[a.type] || 0) + 1;
  const achXP = ACHIEVEMENTS.reduce((s, a) => s + (d.achievements[a.id] ? a.xp : 0), 0);
  const cards = allCards(); const rar = Object.keys(RARITIES).map(k => ({ k, name: RARITIES[k].name, got: cards.filter(c => c.rarity === k && d.cards?.unlocked?.[c.id]).length, total: cards.filter(c => c.rarity === k).length }));
  const badgeCats = Object.entries(ACH_CATS).map(([k, name]) => { const all = ACHIEVEMENTS.filter(a => a.cat === k); return { name, got: all.filter(a => d.achievements[a.id]).length, total: all.length }; });
  const chapters = [1, 2, 3, 4, 5].map(c => { const ms = DB.missions.filter(m => m.chapter === c); return { c, got: ms.filter(m => d.missions[m.id]).length, total: ms.length }; });
  return { d, cats, overall, lvl, weeks, byType, xp: { badges: achXP, state: stateXP(d), bonus: bonusXP(d) }, rar, badgeCats, chapters, hours: totalHours(), snapshots: d.snapshots || [] };
}

export function renderStats(view) {
  const s = statsData(); const prof = activeProfile();
  const first = s.d.activity.length ? s.d.activity[s.d.activity.length - 1].t : null;
  const quizBest = Object.values(s.d.quiz?.best || {}); const quizDays = Object.keys(s.d.quiz?.daily || {}).length;
  view.innerHTML = `
  <div class="page-head"><div><div class="eyebrow">Tus datos · solo en este navegador</div><h1>Centro de estadísticas</h1>
  <p>Gráficos de tu progreso registrado en Leonida Hub. No son estadísticas oficiales del juego ni se comparan con otros jugadores.</p></div>
  <div class="row"><a class="btn btn-primary" href="#/imprimir/informe">🖨 Informe en PDF</a><a class="btn" href="#/panel">Mi panel</a></div></div>

  <div class="grid grid-4">
    ${[['📊', s.overall + ' %', 'registrado'], ['⭐', 'Nivel ' + s.lvl.level, fmtNum(s.lvl.xp) + ' XP'], ['⏱', fmtNum(Math.round(s.hours * 10) / 10) + ' h', 'jugadas (registradas)'], ['🗓', first ? fmtDate(first) : '—', 'primer registro']].map(([i, v, l]) => `<div class="card card-tight stat-card"><span class="stat-ico" aria-hidden="true">${i}</span><div class="stat"><span class="stat-value">${esc(v)}</span><span class="stat-label">${esc(l)}</span></div></div>`).join('')}
  </div>

  <div class="grid grid-2 mt-3">
    <div class="card"><h2>Progreso por categoría</h2><div class="chart-box"><canvas id="stCats" aria-label="Gráfico de barras del progreso por categoría" role="img"></canvas></div>
      <details class="mt-1"><summary class="small">Ver como tabla</summary><table class="small"><tbody>${Object.values(s.cats).map(c => `<tr><td>${esc(c.label)}</td><td class="num">${c.have}/${c.total}</td><td class="num">${c.pct} %</td></tr>`).join('')}</tbody></table></details></div>
    <div class="card"><h2>Evolución del % registrado</h2>${s.snapshots.length > 1 ? `<div class="chart-box"><canvas id="stEvo" aria-label="Gráfico de línea de la evolución del porcentaje" role="img"></canvas></div>` : '<p class="muted small">Hace falta registrar progreso en al menos dos días distintos para dibujar la evolución.</p>'}</div>
    <div class="card"><h2>Actividad y horas (12 semanas)</h2><div class="chart-box"><canvas id="stWeeks" aria-label="Gráfico de actividad y horas por semana" role="img"></canvas></div>
      <p class="tiny muted mb-0">Actividad = misiones, trofeos, lugares, vehículos… registrados esa semana. Horas = las que anotas tú o el cronómetro del modo compañero.</p></div>
    <div class="card"><h2>De dónde sale tu XP</h2><div class="chart-box sm"><canvas id="stXP" aria-label="Gráfico circular del origen de la experiencia" role="img"></canvas></div>
      <table class="small mt-1"><tbody><tr><td>Insignias</td><td class="num">${fmtNum(s.xp.badges)} XP</td></tr><tr><td>Registro actual</td><td class="num">${fmtNum(s.xp.state)} XP</td></tr><tr><td>Acciones únicas</td><td class="num">${fmtNum(s.xp.bonus)} XP</td></tr></tbody></table></div>
  </div>

  <div class="grid grid-3 mt-3">
    <div class="card"><h2>Misiones por capítulo</h2>${s.chapters.map(c => `<div class="progress-row"><span class="small">Capítulo ${c.c}</span><span class="pct small">${c.got}/${c.total}</span>${bar(c.total ? Math.round(c.got / c.total * 100) : 0)}</div>`).join('')}</div>
    <div class="card"><h2>Insignias por categoría</h2>${s.badgeCats.map(c => `<div class="progress-row"><span class="small">${esc(c.name)}</span><span class="pct small">${c.got}/${c.total}</span>${bar(c.total ? Math.round(c.got / c.total * 100) : 0, 'teal')}</div>`).join('')}</div>
    <div class="card"><h2>Cartas por rareza</h2>${s.rar.map(r => `<div class="progress-row"><span class="small">${esc(r.name)}</span><span class="pct small">${r.got}/${r.total}</span>${bar(r.total ? Math.round(r.got / r.total * 100) : 0)}</div>`).join('')}</div>
  </div>

  <div class="card mt-3"><h2>Uso de la web</h2><div class="grid grid-4">${[
    ['Búsquedas', s.d.stats.searches], ['Comparaciones', s.d.stats.compares], ['Partidas de quiz', s.d.stats.quizzes], ['Días de quiz diario', quizDays],
    ['Mejor puntuación de quiz', quizBest.length ? Math.max(...quizBest) : 0], ['Preguntas a Leonida AI', s.d.stats.assistant], ['Entradas del diario', s.d.diary.length], ['Retos completados', Object.keys(s.d.challenges?.done || {}).length]
  ].map(([l, v]) => `<div class="stat"><span class="stat-value">${fmtNum(Number(v) || 0)}</span><span class="stat-label">${l}</span></div>`).join('')}</div>
  <p class="tiny muted mt-1 mb-0">Partida: ${esc(prof.name)}. Los datos son de la partida activa; cambia de partida en «Partidas».</p></div>`;
  animateBars(view);

  const css = getComputedStyle(document.documentElement);
  const pink = css.getPropertyValue('--pink').trim() || PALETTE[0], teal = css.getPropertyValue('--teal').trim() || PALETTE[1];
  const cats = Object.values(s.cats);
  makeChart(view.querySelector('#stCats'), { type: 'bar', data: { labels: cats.map(c => c.label), datasets: [{ label: '% registrado', data: cats.map(c => c.pct), backgroundColor: cats.map((_, i) => PALETTE[i % PALETTE.length]), borderRadius: 6 }] }, options: { indexAxis: 'y', maintainAspectRatio: false, scales: { x: { min: 0, max: 100 } }, plugins: { legend: { display: false } } } });
  if (s.snapshots.length > 1) makeChart(view.querySelector('#stEvo'), { type: 'line', data: { labels: s.snapshots.map(x => x.date), datasets: [{ label: '% registrado', data: s.snapshots.map(x => x.pct), borderColor: pink, backgroundColor: pink + '33', fill: true, tension: .3 }] }, options: { maintainAspectRatio: false, scales: { y: { min: 0, max: 100 } } } });
  makeChart(view.querySelector('#stWeeks'), { type: 'bar', data: { labels: s.weeks.map(w => fmtDate(w.start.toISOString(), { day: 'numeric', month: 'short' })), datasets: [{ label: 'Actividad', data: s.weeks.map(w => w.acts), backgroundColor: pink, borderRadius: 4, yAxisID: 'y' }, { label: 'Horas', type: 'line', data: s.weeks.map(w => Math.round(w.hours * 10) / 10), borderColor: teal, backgroundColor: teal, yAxisID: 'y1', tension: .3 }] }, options: { maintainAspectRatio: false, scales: { y: { beginAtZero: true, ticks: { precision: 0 } }, y1: { beginAtZero: true, position: 'right', grid: { drawOnChartArea: false } } } } });
  makeChart(view.querySelector('#stXP'), { type: 'doughnut', data: { labels: ['Insignias', 'Registro actual', 'Acciones únicas'], datasets: [{ data: [s.xp.badges, s.xp.state, s.xp.bonus], backgroundColor: [PALETTE[0], PALETTE[1], PALETTE[4]] }] }, options: { maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } } });
}
