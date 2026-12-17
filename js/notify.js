/**
 * notify.js — Centro de avisos de Leonida Hub.
 * Los avisos se guardan SOLO en este navegador (localStorage). Las notificaciones
 * del sistema operativo solo se usan si el usuario las activa expresamente y el
 * navegador concede el permiso. No hay servidor push: los recordatorios se
 * comprueban mientras la web está abierta (o al volver a abrirla).
 */
import { settings, saveSettings, P, commit } from './storage.js';
import { esc, toast, fmtDate, confirmDialog, formDialog, isHidden } from './ui.js';

const KEY = 'leonidaHub.notifications';
const MAX = 150;
export const NOTIFY_TYPES = {
  updates: ['🆕', 'Actualizaciones de la web'],
  goals: ['🎯', 'Objetivos y retos completados'],
  badges: ['🏅', 'Insignias desbloqueadas'],
  reminders: ['⏰', 'Recordatorios personales'],
  content: ['📰', 'Contenido nuevo en la base de datos'],
  fixes: ['🛠', 'Correcciones de datos']
};

function read() { try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } }
function write(list) { try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX))); } catch { /* almacenamiento lleno */ } updateBell(); }
export const notifications = () => read();
export const unreadCount = () => read().filter(n => !n.read).length;

/**
 * Añade un aviso. type ∈ NOTIFY_TYPES. spoiler (0–3) oculta el texto si supera
 * el nivel de spoilers elegido, también en la notificación del sistema.
 */
export function notify(type, title, text = '', href = '', { spoiler = 0, chapter = null, dedupe = null } = {}) {
  if (!NOTIFY_TYPES[type]) type = 'updates';
  const prefs = settings.notify || {};
  if (prefs[type] === false) return null;
  const list = read();
  if (dedupe && list.some(n => n.dedupe === dedupe)) return null;
  const n = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), type, title: String(title).slice(0, 120), text: String(text).slice(0, 300), href: String(href || '').startsWith('#/') ? href : '', at: new Date().toISOString(), read: false, spoiler: Number(spoiler) || 0, chapter, dedupe };
  list.unshift(n); write(list);
  if (prefs.browser && 'Notification' in window && Notification.permission === 'granted' && document.visibilityState !== 'visible') {
    const hidden = isHidden(n.spoiler, n.chapter);
    try { new Notification('Leonida Hub · ' + (hidden ? 'Aviso con spoiler' : n.title), { body: hidden ? 'Ábrelo en la web para verlo.' : n.text, icon: 'assets/icons/icon-192.png', tag: n.id }); } catch { /* algunos móviles exigen el service worker */ }
  }
  return n;
}

export function updateBell() {
  const c = unreadCount(); const el = document.getElementById('bellCount'); const btn = document.getElementById('bellBtn');
  if (el) { el.hidden = c === 0; el.textContent = c > 99 ? '99+' : String(c); }
  const sr = document.getElementById('bellSr'); if (sr) sr.textContent = c ? ' sin leer' : '';
}

/* ---------------- Recordatorios personales ---------------- */
/** Comprueba recordatorios vencidos del perfil activo y los convierte en avisos. */
export function checkReminders() {
  const d = P(); if (!Array.isArray(d.reminders)) return;
  const now = Date.now(); let changed = false;
  for (const r of d.reminders) {
    if (!r.fired && Date.parse(r.when) <= now) { r.fired = true; changed = true; notify('reminders', '⏰ ' + r.text, `Recordatorio del ${fmtDate(r.when, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`, '#/avisos'); }
  }
  if (changed) commit('reminders');
}
let timer = null;
export function initNotify() {
  updateBell();
  checkReminders();
  clearInterval(timer); timer = setInterval(checkReminders, 60000);
  window.addEventListener('storage', e => { if (e.key === KEY) updateBell(); });
  // Aviso único de la versión nueva (solo una vez por navegador)
  notify('updates', 'Leonida Hub 12.0', 'Biblioteca con The Living Encyclopedia 12.0 en PDF y en versión de lectura, datos completados desde la enciclopedia y mejoras de accesibilidad.', '#/actualizaciones', { dedupe: 'release-12.0.0' });
}

/* ---------------- Página del centro de avisos ---------------- */
let notifFilter = 'all';
export function renderNotifications(view) {
  const prefs = { ...{ updates: true, goals: true, badges: true, reminders: true, content: true, fixes: true, browser: false }, ...(settings.notify || {}) };
  const list = read();
  const d = P(); const rem = (d.reminders || []).slice().sort((a, b) => a.when.localeCompare(b.when));
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';
  const filter = notifFilter;
  const shown = list.filter(n => filter === 'all' || (filter === 'unread' ? !n.read : n.type === filter));
  view.innerHTML = `
  <div class="page-head"><div><div class="eyebrow">Solo en este navegador</div><h1>Centro de avisos</h1>
  <p>Avisos de la web, insignias, retos y tus recordatorios. Se guardan en este dispositivo; no hay servidor que te envíe nada.</p></div>
  <div class="row"><button class="btn btn-ghost" type="button" id="nRead" ${list.some(n => !n.read) ? '' : 'disabled'}>Marcar todo como leído</button><button class="btn btn-ghost" type="button" id="nClear" ${list.length ? '' : 'disabled'}>Vaciar</button></div></div>
  <div class="grid grid-2-1">
    <div class="card">
      <div class="chips" id="nFilter" role="group" aria-label="Filtrar avisos">
        ${[['all', 'Todos'], ['unread', 'Sin leer'], ...Object.entries(NOTIFY_TYPES).map(([k, v]) => [k, v[1]])].map(([k, l]) => `<button class="chip" type="button" data-f="${k}" aria-pressed="${filter === k}">${esc(l)}</button>`).join('')}
      </div>
      <ul class="notif-list mt-2" id="nList">${shown.map(n => {
        const hidden = isHidden(n.spoiler, n.chapter);
        return `<li class="notif ${n.read ? '' : 'unread'}"><span class="notif-ic" aria-hidden="true">${NOTIFY_TYPES[n.type]?.[0] || '•'}</span>
          <div style="flex:1;min-width:0"><strong>${hidden ? 'Aviso con spoiler oculto' : esc(n.title)}</strong>${n.text && !hidden ? `<p class="small muted mb-0">${esc(n.text)}</p>` : ''}
          <time class="tiny muted">${fmtDate(n.at, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</time></div>
          <div class="row">${n.href ? `<a class="btn btn-sm" href="${esc(n.href)}" data-open="${n.id}">Abrir</a>` : ''}<button class="icon-btn" type="button" data-del="${n.id}" aria-label="Borrar aviso">✕</button></div></li>`;
      }).join('') || '<li class="muted small">No hay avisos aquí.</li>'}</ul>
    </div>
    <div class="stack">
      <div class="card stack"><h2>Qué quiero recibir</h2>
        ${Object.entries(NOTIFY_TYPES).map(([k, v]) => `<label class="check"><input type="checkbox" data-pref="${k}" ${prefs[k] ? 'checked' : ''}> ${v[0]} ${esc(v[1])}</label>`).join('')}
        <hr>
        <label class="check"><input type="checkbox" id="nBrowser" ${prefs.browser && perm === 'granted' ? 'checked' : ''} ${perm === 'unsupported' || perm === 'denied' ? 'disabled' : ''}> Mostrar también notificaciones del sistema</label>
        <p class="tiny muted mb-0">${perm === 'unsupported' ? 'Este navegador no admite notificaciones.' : perm === 'denied' ? 'Bloqueaste las notificaciones para esta web; puedes permitirlas desde los ajustes del sitio del navegador.' : 'El permiso solo se pide si marcas esta casilla. Solo funcionan con la web abierta (no hay servidor push).'}</p>
      </div>
      <div class="card stack"><div class="row-between"><h2 class="mb-0">Recordatorios</h2><button class="btn btn-sm" type="button" id="rAdd">+ Nuevo</button></div>
        <ul class="list-plain" id="rList">${rem.map(r => `<li class="row-between"><span class="${r.fired ? 'muted' : ''}">${r.fired ? '✓ ' : '⏰ '}${esc(r.text)} <span class="tiny muted">· ${fmtDate(r.when, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span></span><button class="icon-btn" type="button" data-rdel="${r.id}" aria-label="Borrar recordatorio ${esc(r.text)}">✕</button></li>`).join('') || '<li class="muted small">Sin recordatorios. Ej.: «Seguir con el capítulo 3 el sábado».</li>'}</ul>
        <p class="tiny muted mb-0">Los recordatorios pertenecen a la partida (perfil) activa.</p>
      </div>
    </div>
  </div>`;
  const rerender = () => renderNotifications(view);
  view.querySelector('#nFilter').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (b) { notifFilter = b.dataset.f; rerender(); } });
  view.querySelector('#nList').addEventListener('click', e => {
    const del = e.target.closest('[data-del]'); if (del) { write(read().filter(n => n.id !== del.dataset.del)); rerender(); return; }
    const op = e.target.closest('[data-open]'); if (op) write(read().map(n => n.id === op.dataset.open ? { ...n, read: true } : n));
  });
  view.querySelector('#nRead').addEventListener('click', () => { write(read().map(n => ({ ...n, read: true }))); rerender(); });
  view.querySelector('#nClear').addEventListener('click', async () => { if (await confirmDialog('Se borrarán todos los avisos de este navegador.', { title: 'Vaciar avisos', okText: 'Vaciar', danger: true })) { write([]); rerender(); } });
  view.querySelectorAll('[data-pref]').forEach(c => c.addEventListener('change', () => saveSettings({ notify: { ...prefs, ...(settings.notify || {}), [c.dataset.pref]: c.checked } })));
  view.querySelector('#nBrowser').addEventListener('change', async e => {
    if (e.target.checked) {
      let p = Notification.permission;
      if (p === 'default') p = await Notification.requestPermission();
      if (p !== 'granted') { e.target.checked = false; toast('El navegador no concedió el permiso.', { type: 'warn' }); }
      saveSettings({ notify: { ...prefs, ...(settings.notify || {}), browser: p === 'granted' } });
    } else saveSettings({ notify: { ...prefs, ...(settings.notify || {}), browser: false } });
    rerender();
  });
  view.querySelector('#rAdd').addEventListener('click', async () => {
    const def = new Date(Date.now() + 864e5); def.setMinutes(0, 0, 0);
    const local = new Date(def.getTime() - def.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
    const v = await formDialog('Nuevo recordatorio', [
      { name: 'text', label: 'Qué quieres recordar', required: true, maxlength: 100 },
      { name: 'when', label: 'Cuándo', type: 'datetime-local', value: local, required: true }
    ], { okText: 'Guardar' });
    if (!v || !v.text || !v.when || isNaN(Date.parse(v.when))) return;
    if (!Array.isArray(d.reminders)) d.reminders = [];
    d.reminders.push({ id: Date.now().toString(36), text: v.text.slice(0, 100), when: new Date(v.when).toISOString(), fired: false });
    if (d.reminders.length > 100) d.reminders.splice(0, d.reminders.length - 100);
    commit('reminders'); rerender();
  });
  view.querySelector('#rList').addEventListener('click', e => { const b = e.target.closest('[data-rdel]'); if (!b) return; d.reminders = d.reminders.filter(r => r.id !== b.dataset.rdel); commit('reminders'); rerender(); });
}
