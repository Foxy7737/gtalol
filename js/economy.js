/**
 * economy.js — Economía: métodos para ganar dinero, rentabilidad por etapa,
 * mejores compras, propiedades, garajes y calculadora de ahorro.
 * Solo se usan cifras de la guía base o las que introduce el propio usuario.
 */
import { DB, places } from './data.js';
import { P, commit } from './storage.js';
import { esc, fmtMoney, fmtNum, tags, richText, makeChart, PALETTE, toast, bar, animateBars, pct } from './ui.js';

export function renderEconomy(view) {
  const e = DB.guide.economy; const g = DB.guide; const d = P();
  if (!d.savingsCalc) d.savingsCalc = {};
  const garages = places().filter(p => p.category === 'garajes');
  const garagesPriced = garages.filter(p => p.price);
  const ranged = [...g.heists.map(h => ({ name: h.name, min: h.min, max: h.max })), ...g.robberies.filter(r => r.max).map(r => ({ name: r.type, min: r.min, max: r.max }))];

  view.innerHTML = `
  <div class="page-head"><div><div class="eyebrow">Guía</div><h1>Economía</h1>
  <p>Cómo ganar, guardar y gastar dinero en Leonida. Las cifras proceden de guías de comunidad ${tags(['COMUNIDAD'])}; donde no hay una cifra fiable, no la inventamos.</p></div></div>

  <section class="grid grid-2">
    <div class="card"><h2>Reglas de oro</h2><ul>${e.rules.map(r => `<li>${esc(r.t)} ${tags([r.tag])}</li>`).join('')}</ul></div>
    <div class="card"><h2>Calculadora de ahorro</h2>
      <p class="small muted">Introduce tus propias cifras. La web no conoce tu partida.</p>
      <form id="calc" class="form-grid">
        <label class="field" for="cNow">Dinero actual ($)<input id="cNow" type="number" min="0" step="100" value="${d.savingsCalc.current ?? ''}" placeholder="0"></label>
        <label class="field" for="cGoal">Objetivo ($)<input id="cGoal" type="number" min="0" step="100" value="${d.savingsCalc.goal ?? ''}" placeholder="Ej.: 2000000"></label>
        <label class="field" for="cGain">Ganancia estimada por sesión ($)<input id="cGain" type="number" min="0" step="100" value="${d.savingsCalc.perSession ?? ''}" placeholder="Tu media real"></label>
        <label class="field" for="cHours">Horas por sesión<input id="cHours" type="number" min="0.5" step="0.5" value="${d.savingsCalc.hours ?? ''}" placeholder="Ej.: 2"></label>
        <button class="btn btn-primary" type="submit">Calcular</button>
      </form>
      <div id="calcOut" class="mt-2"></div>
    </div>
  </section>

  <section class="section"><h2>Qué hacer en cada etapa</h2>
    <div class="grid grid-2">
      <div class="table-wrap"><table><thead><tr><th>Etapa</th><th>Métodos</th><th>Ganancia</th></tr></thead><tbody>
      ${e.stages.map(s => `<tr><td><strong>${esc(s.stage)}</strong></td><td>${esc(s.methods)}</td><td>${esc(s.gain)}</td></tr>`).join('')}</tbody></table></div>
      <div class="card card-tight"><h3>Mejores compras por capítulo</h3><ol>${e.bestBuys.map(b => `<li><strong>Cap. ${b.ch}:</strong> ${esc(b.buy)}</li>`).join('')}</ol>
      <h3>Prioridades de gasto</h3><ol>${g.priorities.map(p => `<li><strong>${esc(p.buy)}</strong> — <span class="muted">${esc(p.why)}</span></li>`).join('')}</ol></div>
    </div>
  </section>

  <section class="section"><h2>Comparativa de rentabilidad</h2>
    <div class="grid grid-2">
      <div class="table-wrap"><table><thead><tr><th>Método</th><th>Desde</th><th>Botín</th><th>Riesgo</th></tr></thead><tbody>
      ${e.profitability.map(p => `<tr><td><strong>${esc(p.method)}</strong></td><td>${esc(p.from)}</td><td>${esc(p.loot)}</td><td>${esc(p.risk)}</td></tr>`).join('')}</tbody></table>
      </div>
      <div class="card card-tight"><h3>Botín por golpe (rango documentado)</h3><div class="chart-box"><canvas id="ecoRange" role="img" aria-label="Rango de botín por tipo de golpe"></canvas></div></div>
    </div>
    <p class="tiny muted mt-1">${richText(e.riskNote)}</p>
  </section>

  <section class="section grid grid-2">
    <div class="card"><h2>Precios fijos conocidos</h2><div class="table-wrap"><table><tbody>${e.fixedPrices.map(f => `<tr><td>${esc(f.name)}</td><td class="num">${fmtMoney(f.price)}</td><td>${tags([f.tag])}</td></tr>`).join('')}</tbody></table></div></div>
    <div class="card"><h2>Garajes</h2><p class="small muted">${garages.length} garajes documentados · ${garagesPriced.length} con precio. Comprar todos los que tienen precio: <strong>${fmtMoney(garagesPriced.reduce((s, p) => s + p.price, 0))}</strong>.</p>
      <div class="table-wrap"><table><tbody>${garages.map(p => `<tr><td><a href="#/mapa/${p.id}">${esc(p.name)}</a><div class="tiny muted">${esc(p.description)}</div></td><td class="num">${p.price ? fmtMoney(p.price) : '<span class="pending">Pendiente</span>'}</td></tr>`).join('')}</tbody></table></div></div>
  </section>

  <section class="section grid grid-2">
    <div class="card"><h2>Propiedades y hogares</h2><ul>${g.properties.map(t => `<li>${richText(t)}</li>`).join('')}</ul></div>
    <div class="card"><h2>Apps del móvil útiles</h2><div class="table-wrap"><table><tbody>${g.phoneApps.map(a => `<tr><th scope="row">${esc(a.app)}</th><td>${esc(a.use)}</td></tr>`).join('')}</tbody></table></div></div>
  </section>`;

  makeChart(view.querySelector('#ecoRange'), {
    type: 'bar',
    data: { labels: ranged.map(r => r.name), datasets: [{ label: 'Mínimo', data: ranged.map(r => r.min ?? 0), backgroundColor: PALETTE[1], borderRadius: 6 }, { label: 'Máximo', data: ranged.map(r => r.max), backgroundColor: PALETTE[0], borderRadius: 6 }] },
    options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false, scales: { x: { type: 'logarithmic', title: { display: true, text: '$ (escala logarítmica)' } } }, plugins: { tooltip: { callbacks: { label: c => `${c.dataset.label}: ${fmtMoney(c.raw)}` } } } }
  });

  const out = view.querySelector('#calcOut');
  function calc(count) {
    const now = Number(view.querySelector('#cNow').value) || 0;
    const goal = Number(view.querySelector('#cGoal').value) || 0;
    const gain = Number(view.querySelector('#cGain').value) || 0;
    const hours = Number(view.querySelector('#cHours').value) || 0;
    d.savingsCalc = { current: now, goal, perSession: gain, hours };
    if (count) { d.stats.calcUses = (d.stats.calcUses || 0) + 1; }
    commit('calc');
    if (!goal) { out.innerHTML = '<p class="muted small">Introduce un objetivo para calcular.</p>'; return; }
    const left = Math.max(0, goal - now);
    const p = pct(Math.min(now, goal), goal);
    const sessions = gain > 0 ? Math.ceil(left / gain) : null;
    out.innerHTML = `<div class="row-between small"><span>${fmtMoney(now)} de ${fmtMoney(goal)}</span><strong>${p}%</strong></div>${bar(p, 'teal')}
      <p class="mt-1 mb-0">${left === 0 ? '🎉 ¡Objetivo alcanzado!' : `Te faltan <strong>${fmtMoney(left)}</strong>.`}
      ${left && sessions != null ? ` A tu ritmo, unas <strong>${fmtNum(sessions)} sesiones</strong>${hours ? ` (≈ ${fmtNum(Math.round(sessions * hours * 10) / 10)} h de juego)` : ''}.` : ''}
      ${left && sessions == null ? ' Añade tu ganancia media por sesión para estimar el tiempo.' : ''}</p>`;
    animateBars(out);
  }
  view.querySelector('#calc').addEventListener('submit', ev => { ev.preventDefault(); calc(true); toast('Cálculo guardado en tu perfil.', { type: 'success', duration: 1800 }); });
  if (d.savingsCalc.goal) calc(false);
}
