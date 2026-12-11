/**
 * planner.js — Planificador de sesiones: «tengo X minutos, ¿qué hago?».
 * Recomienda actividades pendientes según el tiempo, la región y el capítulo
 * actual. Las duraciones se explican siempre:
 *  - Misiones: horas aproximadas del capítulo (guías) ÷ nº de misiones del capítulo.
 *  - Resto: bloques de tiempo reservados por el planificador (no son duraciones
 *    documentadas) y se pueden editar.
 */
import { DB, places, regions, byId } from './data.js';
import { P, commit } from './storage.js';
import { esc, isHidden, toast, uid, fmtDate, currentChapter, confirmDialog, tag } from './ui.js';

const TIMES = [[15, '15 min'], [30, '30 min'], [60, '1 hora'], [120, '2 horas'], [240, '4 horas']];

function missionMinutes(ch) {
  const c = DB.guide.chapters.find(x => x.n === ch);
  const n = DB.missions.filter(m => m.chapter === ch).length;
  return c && c.approx && n ? Math.max(5, Math.round(c.approx * 60 / n)) : null;
}

/** Genera candidatos ordenados por prioridad. */
function candidates(region) {
  const d = P(); const ch = currentChapter(); const out = [];
  const chap = DB.guide.chapters.find(c => c.n === ch);
  chap.missables.forEach((t, i) => { if (!d.chapterChecks[`c${ch}-${i}`]) out.push({ kind: 'Perdible', min: 10, text: isHidden(chap.spoiler, ch) ? `Perdible pendiente del capítulo ${ch}` : t.replace(/\[[^\]]+\]/g, '').trim(), href: '#/misiones', why: 'Bloque reservado de 10 min · prioridad: se pierde al avanzar', est: false });
  });
  const mm = missionMinutes(ch);
  DB.missions.filter(m => m.chapter === ch && !d.missions[m.id]).sort((a, b) => a.order - b.order).slice(0, 6).forEach(m => out.push({
    kind: 'Misión', min: mm || 30, text: isHidden(m.spoiler, m.chapter) ? `Capítulo ${m.chapter} · misión ${m.order}` : m.name, href: '#/misiones/' + m.id,
    why: mm ? `≈ ${chap.approx} h del capítulo ÷ ${DB.missions.filter(x => x.chapter === ch).length} misiones` : 'Sin datos de duración: bloque de 30 min', est: !!mm
  }));
  places().filter(p => (!region || p.region === region) && !d.places.visited[p.id] && !isHidden(p.spoiler)).slice(0, 6).forEach(p => out.push({ kind: 'Explorar', min: 10, text: `Visitar ${p.name}${p.region ? ' (' + byId('locations', p.region).name + ')' : ''}`, href: '#/mapa/' + p.id, why: 'Bloque reservado de 10 min (el mapa no tiene escala documentada)', est: false }));
  DB.completion.filter(b => b.group === 'Exploración' && (Number(d.completion[b.id]) || 0) < b.need).slice(0, 4).forEach(b => out.push({ kind: 'Coleccionables', min: 15, text: `${b.name}: ${(Number(d.completion[b.id]) || 0)}/${b.need}`, href: '#/100', why: 'Bloque reservado de 15 min mientras viajas', est: false }));
  DB.trophies.filter(t => !d.trophies[t.id] && t.type !== 'platino' && !isHidden(Math.max(Number(t.spoiler) || 0, t.hidden ? 1 : 0))).sort((a, b) => Number(!!b.missable) - Number(!!a.missable)).slice(0, 4).forEach(t => out.push({ kind: 'Trofeo', min: 20, text: t.name + (t.missable ? ' (perdible)' : ''), href: '#/trofeos', why: 'Bloque reservado de 20 min: no hay duración publicada por trofeo', est: false }));
  (d.goals || []).filter(g => !g.done).slice(0, 3).forEach(g => out.push({ kind: 'Objetivo personal', min: 20, text: g.text, href: '#/panel', why: 'Tu objetivo: bloque de 20 min que puedes ajustar quitándolo o moviéndolo', est: false }));
  DB.completion.filter(b => b.group === 'Actividades' && (Number(d.completion[b.id]) || 0) < b.need).slice(0, 4).forEach(b => out.push({ kind: 'Actividad', min: 20, text: `${b.name}: ${(Number(d.completion[b.id]) || 0)}/${b.need}`, href: '#/100', why: 'Bloque reservado de 20 min', est: false }));
  return out;
}

function plan(minutes, region) {
  let left = minutes; const chosen = [];
  for (const c of candidates(region)) { if (c.min <= left) { chosen.push(c); left -= c.min; } if (left < 5) break; }
  return { chosen, left };
}

export function renderPlanner(view) {
  const d = P();
  let minutes = 60; let region = '';
  view.innerHTML = `
  <div class="page-head"><div><div class="eyebrow">Tu partida</div><h1>Planificador de sesiones</h1>
  <p>Dime cuánto tiempo tienes y te propongo tareas pendientes compatibles con tu <strong>capítulo actual (${currentChapter()})</strong> y la región que elijas. Cada duración explica de dónde sale: las de misiones son <strong>estimaciones</strong> a partir de las horas por capítulo de las guías y el resto son bloques orientativos. Puedes reordenar y quitar tareas.</p></div></div>
  <div class="card stack">
    <div><span class="small">Tiempo disponible</span><div class="time-opts mt-1" id="times">${TIMES.map(([m, l]) => `<button class="chip" type="button" data-m="${m}" aria-pressed="${m === minutes}">${l}</button>`).join('')}
      <label class="row small" style="gap:6px">Otro: <input id="customMin" type="number" min="5" max="600" step="5" placeholder="min" style="width:90px"></label></div></div>
    <label class="field" for="plRegion">Región<select id="plRegion"><option value="">Cualquiera</option>${regions().map(r => `<option value="${r.id}">${esc(r.name)}</option>`).join('')}</select></label>
  </div>
  <div class="card mt-2"><div class="row-between"><h2 class="mb-0">Tu sesión</h2><button class="btn btn-primary btn-sm" id="plSave">💾 Guardar como lista</button></div><div id="plan" class="mt-1"></div></div>
  <section class="section"><h2 class="section-title">Listas guardadas</h2><div id="saved" class="stack"></div></section>`;

  let current = null;
  const draw = () => {
    current = plan(minutes, region);
    const box = view.querySelector('#plan');
    box.innerHTML = current.chosen.length ? `<ul class="checklist">${current.chosen.map((c, i) => `<li class="plan-item"><span class="badge">${c.min} min</span><span><a href="${c.href}"><strong>${esc(c.kind)}:</strong> ${esc(c.text)}</a><br><span class="tiny muted">${esc(c.why)} ${c.est ? tag('ESTIMACIÓN') : ''}</span></span><span class="row" style="gap:4px"><button class="btn btn-xs" data-up="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Subir">↑</button><button class="btn btn-xs" data-dn="${i}" ${i === current.chosen.length - 1 ? 'disabled' : ''} aria-label="Bajar">↓</button><button class="btn btn-xs" data-rm="${i}" aria-label="Quitar">✕</button></span></li>`).join('')}</ul>
      <p class="tiny muted mt-1">Total: ${minutes - current.left} de ${minutes} min. Las estimaciones son orientativas.</p>` : '<p class="muted">No hay tareas pendientes que quepan en ese tiempo. Prueba con más tiempo u otra región.</p>';
  };
  const drawSaved = () => {
    view.querySelector('#saved').innerHTML = d.sessions.length ? d.sessions.map(s => `<article class="card"><div class="row-between"><h3 class="mb-0">${esc(s.name)}</h3><button class="btn btn-xs btn-danger" data-del="${s.id}">Borrar</button></div>
      <p class="tiny muted">${fmtDate(s.date)} · ${s.minutes} min${s.region ? ' · ' + esc(byId('locations', s.region)?.name || '') : ''}</p>
      <ul class="checklist">${s.items.map((it, i) => `<li class="${it.done ? 'done' : ''}"><input type="checkbox" id="s-${s.id}-${i}" data-s="${s.id}" data-i="${i}" ${it.done ? 'checked' : ''}><label class="cl-text" for="s-${s.id}-${i}">${esc(it.text)} <span class="tiny muted">(${it.min} min)</span></label></li>`).join('')}</ul></article>`).join('') : '<p class="muted small">Aún no has guardado listas.</p>';
  };
  draw(); drawSaved();

  view.querySelector('#times').addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (!b) return; minutes = Number(b.dataset.m); view.querySelectorAll('[data-m]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); view.querySelector('#customMin').value = ''; draw(); });
  view.querySelector('#customMin').addEventListener('change', e => { const v = Math.round(Number(e.target.value)); if (v >= 5 && v <= 600) { minutes = v; view.querySelectorAll('[data-m]').forEach(x => x.setAttribute('aria-pressed', 'false')); draw(); } else toast('Elige entre 5 y 600 minutos.', { type: 'error' }); });
  view.querySelector('#plRegion').addEventListener('change', e => { region = e.target.value; draw(); });
  view.querySelector('#plan').addEventListener('click', e => {
    const up = e.target.closest('[data-up]'), dn = e.target.closest('[data-dn]'), b = e.target.closest('[data-rm]');
    if (up || dn) { const i = Number((up || dn).dataset.up ?? (up || dn).dataset.dn); const j = up ? i - 1 : i + 1; if (j < 0 || j >= current.chosen.length) return; [current.chosen[i], current.chosen[j]] = [current.chosen[j], current.chosen[i]]; renderList(); view.querySelector(up ? `[data-up="${j}"]` : `[data-dn="${j}"]`)?.focus(); return; }
    if (!b) return; current.chosen.splice(Number(b.dataset.rm), 1); renderList();
  });
  function renderList() {
    const box = view.querySelector('#plan');
    box.innerHTML = current.chosen.length ? `<ul class="checklist">${current.chosen.map((c, i) => `<li class="plan-item"><span class="badge">${c.min} min</span><span><a href="${c.href}"><strong>${esc(c.kind)}:</strong> ${esc(c.text)}</a><br><span class="tiny muted">${esc(c.why)}</span></span><span class="row" style="gap:4px"><button class="btn btn-xs" data-up="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Subir">↑</button><button class="btn btn-xs" data-dn="${i}" ${i === current.chosen.length - 1 ? 'disabled' : ''} aria-label="Bajar">↓</button><button class="btn btn-xs" data-rm="${i}" aria-label="Quitar">✕</button></span></li>`).join('')}</ul>` : '<p class="muted">Lista vacía.</p>';
  }
  view.querySelector('#plSave').addEventListener('click', () => {
    if (!current || !current.chosen.length) return toast('No hay nada que guardar.', { type: 'error' });
    d.sessions.unshift({ id: uid('ss'), name: `Sesión de ${minutes} min`, date: new Date().toISOString(), minutes, region, items: current.chosen.map(c => ({ text: `${c.kind}: ${c.text}`, min: c.min, href: c.href, done: false })) });
    if (d.sessions.length > 30) d.sessions.length = 30;
    commit('session'); drawSaved(); toast('Lista guardada.', { type: 'success', duration: 1500 });
  });
  view.querySelector('#saved').addEventListener('change', e => { const s = d.sessions.find(x => x.id === e.target.dataset.s); if (!s) return; s.items[e.target.dataset.i].done = e.target.checked; commit('session'); e.target.closest('li').classList.toggle('done', e.target.checked); });
  view.querySelector('#saved').addEventListener('click', async e => { const b = e.target.closest('[data-del]'); if (!b) return; if (await confirmDialog('¿Borrar esta lista?', { title: 'Borrar lista', okText: 'Borrar', danger: true })) { d.sessions = d.sessions.filter(x => x.id !== b.dataset.del); commit('session'); drawSaved(); } });
}
