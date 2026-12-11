/**
 * decisions.js — Registro de decisiones y finales.
 * NO es un simulador que prediga el final: Rockstar no ha publicado cómo se decide
 * y las guías no coinciden. Muestra los factores que citan las fuentes (con su
 * etiqueta de fiabilidad) y deja al jugador anotar su situación para cada uno.
 * Todo el contenido es spoiler importante (nivel 2) y queda oculto según el ajuste.
 */
import { DB } from './data.js';
import { P, commit } from './storage.js';
import { esc, richText, spoiler, fmtMoney } from './ui.js';

const STATES = [['', 'Sin anotar'], ['ok', 'Lo cumplo'], ['no', 'No lo cumplo'], ['?', 'No lo sé']];

export function renderDecisions(view) {
  const g = DB.guide || {};
  const e = g.endings || {};
  const d = P(); if (!d.decisions) d.decisions = { checks: {}, relation: null, profile: null };
  const D = d.decisions;
  const family = Number(d.money?.family) || 0;
  const factors = e.factors || [];
  const tree = `
  <div class="callout warn mb-2"><span class="callout-ico">⚠</span><p><strong>Sin garantías.</strong> Las fuentes no coinciden (unas hablan de 6 desenlaces y otras de 14) y Rockstar no ha confirmado las condiciones. Esto es un registro personal: no predice qué final obtendrás.</p></div>
  <p>${richText(e.intro || '')}</p>
  <ol class="decision-tree" id="dTree">${factors.map((f, i) => {
    const k = 'f' + i; const v = D.checks[k] || '';
    return `<li class="card decision-node ${v === 'ok' ? 'ok' : v === 'no' ? 'bad' : ''}"><div class="row-between"><h3 class="mb-0">${esc(f.f)}</h3>
      <label class="sr-only" for="dc-${k}">Mi situación: ${esc(f.f)}</label><select id="dc-${k}" data-k="${k}" style="max-width:180px">${STATES.map(([sv, l]) => `<option value="${sv}" ${sv === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <p class="small mb-1"><strong>Qué dicen las fuentes:</strong> ${richText(f.how)}</p><p class="small mb-0"><strong>Qué hacer:</strong> ${richText(f.todo)}</p></li>`;
  }).join('')}</ol>
  <div class="grid grid-2 mt-2">
    <div class="card"><h3>Relación de pareja</h3><p class="small">${richText(g.relationship?.levels || '')}</p>
      <label class="field" for="dRel">Nivel que ves en tu partida<select id="dRel"><option value="">Sin anotar</option>${[1, 2, 3, 4].map(n => `<option value="${n}" ${Number(D.relation) === n ? 'selected' : ''}>Nivel ${n}</option>`).join('')}</select></label></div>
    <div class="card"><h3>Perfil criminal</h3>
      <label class="field" for="dProf">Tu perfil actual<select id="dProf"><option value="">Sin anotar</option>${(g.profiles || []).map(p => `<option value="${esc(p.lvl)}" ${D.profile === p.lvl ? 'selected' : ''}>${esc(p.lvl)} — ${esc(p.d)}</option>`).join('')}</select></label></div>
  </div>
  <div class="card mt-2"><h3>Family Savings</h3>
    <p class="small mb-1">Según tu registro en <a href="#/panel">Mi panel</a>: <strong>${fmtMoney(family)}</strong>. Una fuente cita 2.000.000 $ para el «final verdadero» y otra tabla de la misma fuente, 3 millones [SIN CONFIRMAR].</p>
    <p class="tiny muted mb-0">La cifra la escribes tú; la web no lee tu partida.</p></div>
  ${e.best ? `<div class="callout info mt-2"><span class="callout-ico">ℹ</span><p>${richText(e.best)}</p></div>` : ''}`;
  view.innerHTML = `<div class="page-head"><div><div class="eyebrow">Historia</div><h1>Decisiones y finales</h1>
    <p>Los factores que, según las guías, influyen en el desenlace, y tu situación en cada uno. Las decisiones concretas de cada misión no están documentadas de forma fiable y no se muestran.</p></div></div>
    ${spoiler(Math.max(2, Number(e.spoiler) || 0), tree, 'Spoilers del final')}`;

  const save = () => commit('decisions');
  view.querySelectorAll('[data-k]').forEach(s => s.addEventListener('change', () => { if (s.value) D.checks[s.dataset.k] = s.value; else delete D.checks[s.dataset.k]; save(); s.closest('.decision-node').className = 'card decision-node ' + (s.value === 'ok' ? 'ok' : s.value === 'no' ? 'bad' : ''); }));
  view.querySelector('#dRel')?.addEventListener('change', ev => { D.relation = ev.target.value ? Number(ev.target.value) : null; save(); });
  view.querySelector('#dProf')?.addEventListener('change', ev => { D.profile = ev.target.value || null; save(); });
}
