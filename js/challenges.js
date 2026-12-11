/**
 * challenges.js — Centro de retos de Leonida Hub.
 * Los retos diarios, semanales y mensuales se eligen de forma determinista según
 * la fecha (todos los usuarios ven los mismos ese día) y se comprueban SOLO con
 * lo que registras en esta web (historial de actividad, quiz diario, diario…).
 * Cada reto da XP una única vez por periodo. Los retos personalizados no dan XP
 * (así no se puede generar experiencia infinita) pero sí cuentan para tus metas.
 */
import { P, commit } from './storage.js';
import { esc, toast, fmtDate, formDialog, confirmDialog } from './ui.js';
import { grantXP } from './achievements.js';

const pad = n => String(n).padStart(2, '0');
const dayKey = (t = new Date()) => `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
function weekStart(t = new Date()) { const d = new Date(t.getFullYear(), t.getMonth(), t.getDate()); const wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd); return d; }
function monthStart(t = new Date()) { return new Date(t.getFullYear(), t.getMonth(), 1); }
function periodInfo(kind, t = new Date()) {
  if (kind === 'daily') { const s = new Date(t.getFullYear(), t.getMonth(), t.getDate()); const e = new Date(s); e.setDate(e.getDate() + 1); return { key: dayKey(s), start: s, end: e }; }
  if (kind === 'weekly') { const s = weekStart(t); const e = new Date(s); e.setDate(e.getDate() + 7); return { key: 'W' + dayKey(s), start: s, end: e }; }
  const s = monthStart(t); const e = new Date(s.getFullYear(), s.getMonth() + 1, 1); return { key: `M${s.getFullYear()}-${pad(s.getMonth() + 1)}`, start: s, end: e };
}
/** Cuenta entradas del historial de actividad de ciertos tipos dentro del periodo. */
const actCount = (d, types, from) => d.activity.filter(a => types.includes(a.type) && Date.parse(a.t) >= from).length;
const quizDays = (d, from) => Object.keys(d.quiz?.daily || {}).filter(k => Date.parse(k + 'T00:00:00') >= from).length;
const diaryDays = (d, from) => Object.keys(d.xp || {}).filter(k => k.startsWith('diary:') && Date.parse(k.slice(6) + 'T00:00:00') >= from).length;
const cardsSince = (d, from) => Object.values(d.cards?.unlocked || {}).filter(t => Date.parse(t) >= from).length;

/** Plantillas: [id, texto, objetivo, xp, función que mide el avance desde "from"]. */
const POOL = {
  daily: [
    ['quiz', 'Completa el quiz diario', 1, 20, (d, f) => quizDays(d, f)],
    ['place', 'Marca 1 lugar como visitado en el mapa', 1, 15, (d, f) => actCount(d, ['place'], f)],
    ['mission', 'Registra 1 misión completada', 1, 15, (d, f) => actCount(d, ['mission'], f)],
    ['diary', 'Escribe una entrada en el diario de partida', 1, 15, (d, f) => diaryDays(d, f)],
    ['collect', 'Registra 2 vehículos o armas', 2, 15, (d, f) => actCount(d, ['vehicle', 'weapon'], f)],
    ['secret', 'Descubre 1 secreto o misterio', 1, 15, (d, f) => actCount(d, ['secret'], f)],
    ['card', 'Consigue 1 carta nueva para el álbum', 1, 15, (d, f) => cardsSince(d, f)],
    ['trophy', 'Registra 1 trofeo conseguido', 1, 15, (d, f) => actCount(d, ['trophy'], f)]
  ],
  weekly: [
    ['places', 'Visita 5 lugares del mapa', 5, 50, (d, f) => actCount(d, ['place'], f)],
    ['missions', 'Registra 3 misiones', 3, 50, (d, f) => actCount(d, ['mission'], f)],
    ['quiz3', 'Completa el quiz diario 3 días', 3, 60, (d, f) => quizDays(d, f)],
    ['collect5', 'Registra 5 vehículos o armas', 5, 50, (d, f) => actCount(d, ['vehicle', 'weapon'], f)],
    ['diary2', 'Escribe en el diario 2 días distintos', 2, 40, (d, f) => diaryDays(d, f)],
    ['trophies3', 'Registra 3 trofeos', 3, 50, (d, f) => actCount(d, ['trophy'], f)],
    ['cards5', 'Consigue 5 cartas nuevas', 5, 50, (d, f) => cardsSince(d, f)]
  ],
  monthly: [
    ['places15', 'Visita 15 lugares del mapa', 15, 120, (d, f) => actCount(d, ['place'], f)],
    ['missions10', 'Registra 10 misiones', 10, 120, (d, f) => actCount(d, ['mission'], f)],
    ['trophies10', 'Registra 10 trofeos', 10, 150, (d, f) => actCount(d, ['trophy'], f)],
    ['quiz10', 'Completa el quiz diario 10 días', 10, 150, (d, f) => quizDays(d, f)],
    ['block', 'Completa al 100 % un bloque de la checklist', 1, 120, (d, f) => actCount(d, ['block'], f)],
    ['secrets5', 'Descubre 5 secretos', 5, 120, (d, f) => actCount(d, ['secret'], f)]
  ]
};
const KIND = { daily: ['Hoy', 'diarios', 3], weekly: ['Esta semana', 'semanales', 3], monthly: ['Este mes', 'mensuales', 2] };

function seeded(str) { let h = 2166136261; for (const ch of str) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 10000) / 10000; }; }
/** Retos activos de un tipo (mismos para todos en el mismo periodo). */
export function activeChallenges(kind, d = P()) {
  const per = periodInfo(kind);
  const rnd = seeded(kind + per.key);
  const pool = [...POOL[kind]].sort(() => rnd() - 0.5).slice(0, KIND[kind][2]);
  return pool.map(([id, text, goal, xp, fn]) => {
    const key = `ch:${per.key}:${id}`;
    let cur = 0; try { cur = fn(d, per.start.getTime()); } catch { cur = 0; }
    return { id, key, text, goal, xp, cur: Math.min(cur, goal), ready: cur >= goal, claimed: !!d.challenges?.done?.[key], ends: per.end };
  });
}
function claim(ch) {
  const d = P(); if (!d.challenges) d.challenges = { done: {}, custom: [] };
  if (!ch.ready || d.challenges.done[ch.key]) return false;
  d.challenges.done[ch.key] = new Date().toISOString();
  grantXP(ch.key, ch.xp, `Reto completado: ${ch.text}`);
  import('./notify.js').then(m => m.notify('goals', '🎯 Reto completado', `${ch.text} (+${ch.xp} XP)`, '#/retos')).catch(() => {});
  return true;
}
const left = end => { const ms = end - Date.now(); const h = Math.floor(ms / 36e5); return h >= 48 ? `${Math.ceil(h / 24)} días` : h >= 1 ? `${h} h` : `${Math.max(1, Math.round(ms / 6e4))} min`; };
function chRow(c) {
  return `<li class="ch-row ${c.claimed ? 'done' : ''}"><div style="flex:1;min-width:0"><strong class="small">${esc(c.text)}</strong>
    <div class="ch-bar" role="progressbar" aria-label="${esc(c.text)}" aria-valuemin="0" aria-valuemax="${c.goal}" aria-valuenow="${c.cur}"><span style="width:${Math.round(c.cur / c.goal * 100)}%"></span></div>
    <span class="tiny muted">${c.cur}/${c.goal} · +${c.xp} XP</span></div>
    ${c.claimed ? '<span class="tiny" style="color:var(--green)">✓ Hecho</span>' : `<button class="btn btn-sm ${c.ready ? 'btn-primary' : ''}" type="button" data-claim="${esc(c.key)}" ${c.ready ? '' : 'disabled'}>${c.ready ? 'Reclamar' : 'En curso'}</button>`}</li>`;
}

export function renderChallenges(view) {
  const d = P(); if (!d.challenges) d.challenges = { done: {}, custom: [] };
  const sets = Object.fromEntries(Object.keys(KIND).map(k => [k, activeChallenges(k, d)]));
  const doneTotal = Object.keys(d.challenges.done).length;
  const custom = d.challenges.custom || [];
  view.innerHTML = `
  <div class="page-head"><div><div class="eyebrow">Solo de esta web</div><h1>Centro de retos</h1>
  <p>Retos diarios, semanales y mensuales que se comprueban con lo que registras en Leonida Hub. Son iguales para todos en cada periodo y dan XP una sola vez. No se comprueba tu partida real: tú decides qué marcas.</p></div>
  <div class="stat"><span class="stat-value">${doneTotal}</span><span class="stat-label">retos completados</span></div></div>
  <div class="grid grid-3">${Object.entries(KIND).map(([k, [title, , ]]) => `<div class="card"><div class="row-between"><h2 class="mb-0">${title}</h2><span class="tiny muted">Termina en ${left(sets[k][0]?.ends || Date.now())}</span></div><ul class="ch-list mt-1">${sets[k].map(chRow).join('')}</ul></div>`).join('')}</div>
  <div class="card mt-3"><div class="row-between"><h2 class="mb-0">Retos personalizados</h2><button class="btn btn-sm" type="button" id="cAdd">+ Crear reto</button></div>
    <p class="tiny muted">Ponte tus propios desafíos (p. ej. «Terminar el capítulo 2 sin morir»). Los marcas tú; no dan XP para que nadie pueda inflar su nivel.</p>
    <ul class="ch-list" id="cList">${custom.map(c => `<li class="ch-row ${c.done ? 'done' : ''}"><label class="check" style="flex:1"><input type="checkbox" data-cdone="${esc(c.id)}" ${c.done ? 'checked' : ''}> <span>${esc(c.text)}${c.due ? ` <span class="tiny muted">· antes del ${fmtDate(c.due)}</span>` : ''}</span></label><button class="icon-btn" type="button" data-cdel="${esc(c.id)}" aria-label="Borrar reto ${esc(c.text)}">✕</button></li>`).join('') || '<li class="muted small">Aún no has creado retos.</li>'}</ul></div>`;
  const rerender = () => renderChallenges(view);
  view.querySelectorAll('.ch-list').forEach(ul => ul.addEventListener('click', async e => {
    const b = e.target.closest('[data-claim]');
    if (b) { const all = Object.values(sets).flat(); const ch = all.find(c => c.key === b.dataset.claim); if (ch && claim(ch)) rerender(); return; }
    const del = e.target.closest('[data-cdel]');
    if (del && await confirmDialog('¿Borrar este reto personalizado?', { okText: 'Borrar', danger: true })) { d.challenges.custom = custom.filter(c => c.id !== del.dataset.cdel); commit('challenges'); rerender(); }
  }));
  view.querySelector('#cList').addEventListener('change', e => {
    const c = custom.find(x => x.id === e.target.dataset.cdone); if (!c) return;
    c.done = e.target.checked ? new Date().toISOString() : null; commit('challenges');
    if (c.done) toast('¡Reto personal cumplido!', { type: 'success', icon: '🎯' });
    rerender();
  });
  view.querySelector('#cAdd').addEventListener('click', async () => {
    const v = await formDialog('Nuevo reto personalizado', [
      { name: 'text', label: 'Reto', required: true, placeholder: 'Ej.: Visitar todos los lugares de Grassrivers' },
      { name: 'due', label: 'Fecha límite (opcional)', type: 'date' }
    ], { okText: 'Crear' });
    if (!v || !v.text) return;
    d.challenges.custom = [...custom, { id: Date.now().toString(36), text: v.text.slice(0, 120), due: v.due || null, done: null, created: new Date().toISOString() }].slice(-50);
    commit('challenges'); rerender();
  });
}

/** Resumen para el inicio: retos de hoy. */
export function challengesWidgetHTML() {
  const list = activeChallenges('daily');
  return `<ul class="ch-list">${list.map(chRow).join('')}</ul><a class="btn btn-sm mt-1" href="#/retos">Centro de retos</a>`;
}
/** Permite reclamar desde el inicio. */
export function claimByKey(key) { const ch = Object.keys(KIND).flatMap(k => activeChallenges(k)).find(c => c.key === key); return ch ? claim(ch) : false; }
