/**
 * ui.js — Utilidades de interfaz compartidas: escape de HTML, etiquetas de
 * fiabilidad, spoilers, modales, avisos (toasts), formato y carga diferida de
 * bibliotecas externas (Chart.js y Leaflet).
 */
import { settings, P } from './storage.js';
import { DB } from './data.js';

/* ---------------- Texto y formato ---------------- */
export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
export const fmtNum = n => (n == null || isNaN(n)) ? '—' : Number(n).toLocaleString('es-ES');
export const fmtMoney = n => (n == null || isNaN(n)) ? '—' : Number(n).toLocaleString('es-ES') + ' $';
export const pct = (a, b) => b > 0 ? Math.min(100, Math.round((a / b) * 1000) / 10) : 0;
export function fmtDate(iso, opts = { day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!iso) return '—';
  const d = new Date(iso.length === 10 ? iso + 'T12:00:00' : iso);
  return isNaN(d) ? esc(iso) : d.toLocaleDateString('es-ES', opts);
}
export function normalize(s) {
  return String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ%$ ]+/g, ' ').trim();
}
export function slug(s) { return normalize(s).replace(/\s+/g, '-'); }
export const uid = (p = 'x') => p + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/** Valor que puede faltar: muestra «Pendiente de verificar» en lugar de inventarlo. */
export function val(v, fmt = x => esc(x)) {
  return (v === null || v === undefined || v === '') ? '<span class="pending">Pendiente de verificar</span>' : fmt(v);
}

/** Convierte las marcas [OFICIAL], [RESEÑAS]… dentro de un texto en etiquetas visuales. */
export function richText(text) {
  return esc(text).replace(/\[(OFICIAL|RESEÑAS|COMUNIDAD|PROBADO EN JUEGO|SIN CONFIRMAR|ESTIMACIÓN|TEORÍA)\]/g, (_, t) => tag(t));
}

/* ---------------- Etiquetas de fiabilidad ---------------- */
const TAG_CLASS = { 'OFICIAL': 'tag-oficial', 'RESEÑAS': 'tag-resenas', 'COMUNIDAD': 'tag-comunidad', 'PROBADO EN JUEGO': 'tag-probado', 'SIN CONFIRMAR': 'tag-sin-confirmar', 'ESTIMACIÓN': 'tag-estimacion', 'TEORÍA': 'tag-teoria' };
export const TAG_LIST = Object.keys(TAG_CLASS);
export const TAG_INFO = {
  'OFICIAL': 'Oficial: confirmado por Rockstar, Take-Two, PlayStation o Xbox.',
  'RESEÑAS': 'Verificado por prensa: contrastado por medios especializados que jugaron el juego.',
  'COMUNIDAD': 'Documentado por la comunidad: guías y foros de jugadores. Suele ser correcto, pero no se ha comprobado jugando.',
  'PROBADO EN JUEGO': 'Comprobado jugando. Ningún dato de esta edición lleva esta etiqueta.',
  'SIN CONFIRMAR': 'Rumores o datos en los que las fuentes no coinciden.',
  'ESTIMACIÓN': 'Cálculo propio de Leonida Hub a partir de datos citados (se explica cómo se obtiene).',
  'TEORÍA': 'Interpretación o teoría de la comunidad: no es un hecho.'
};
export function tag(t) { return `<span class="tag ${TAG_CLASS[t] || ''}" title="${esc(TAG_INFO[t] || '')}">${esc(t)}</span>`; }
export function tags(list = []) { return list && list.length ? `<span class="tags">${list.map(tag).join('')}</span>` : ''; }

/** Enlaces a las fuentes citadas (ids de data/sources.json). */
export function sourceLinks(ids = []) {
  if (!ids || !ids.length) return '<span class="muted tiny">Fuente: guía base (sin enlace directo)</span>';
  return '<span class="tiny muted">Fuentes: </span>' + ids.map(id => {
    const s = (DB.sources || []).find(x => x.id === id);
    if (!s) return '';
    return s.url ? `<a class="tiny" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.name)}</a>` : `<span class="tiny">${esc(s.name)}</span>`;
  }).filter(Boolean).join('<span class="tiny muted"> · </span>');
}

/* ---------------- Spoilers ---------------- */
export const SPOILER_NAMES = ['Sin spoilers', 'Spoilers leves', 'Mostrar todo'];
/** Los cuatro modos que ve el usuario: valor del selector -> ajustes. */
export const SPOILER_MODES = [
  { v: '0', name: 'Sin spoilers', help: 'Oculta nombres de misiones, capítulos, personajes con spoiler y finales.', set: { spoilerLevel: 0, spoilerChapter: false } },
  { v: '1', name: 'Spoilers leves', help: 'Muestra nombres de misiones y capítulos; oculta finales y giros.', set: { spoilerLevel: 1, spoilerChapter: false } },
  { v: 'c', name: 'Hasta mi capítulo', help: 'Muestra todo lo de los capítulos que ya has jugado (según tu partida) y spoilers leves del resto.', set: { spoilerLevel: 1, spoilerChapter: true } },
  { v: '2', name: 'Mostrar todo', help: 'Muestra todo, incluidos los finales.', set: { spoilerLevel: 2, spoilerChapter: false } }
];
export const spoilerModeValue = () => settings.spoilerChapter ? 'c' : String(Number(settings.spoilerLevel) || 0);

/** Capítulo actual de la partida activa: el que elige el jugador o el primero con misiones pendientes. */
export function currentChapter() {
  const d = P();
  if (d.game && Number(d.game.chapter)) return Number(d.game.chapter);
  if (!DB.missions) return 1;
  for (let c = 1; c <= 5; c++) if (DB.missions.some(m => m.chapter === c && !d.missions[m.id])) return c;
  return 5;
}

/** ¿Debe ocultarse algo con este nivel de spoiler (y, si se sabe, de este capítulo)? */
export function isHidden(level, chapter = null) {
  level = Number(level) || 0;
  if (!level) return false;
  if (settings.spoilerChapter) return chapter != null ? Number(chapter) > currentChapter() : level > 1;
  return level > Number(settings.spoilerLevel);
}

/** Envuelve contenido sensible en un bloque desenfocado con botón para revelarlo. */
export function spoiler(level, inner, label, chapter = null) {
  if (!isHidden(level, chapter)) return inner;
  const name = chapter != null && settings.spoilerChapter ? `Spoiler del capítulo ${chapter}` : level >= 2 ? 'Spoiler importante' : 'Spoiler leve';
  return `<div class="spoiler" data-spoiler="${level}">
    <div class="spoiler-cover"><div><div class="spoiler-label">⚠ ${esc(label || name)}</div>
    <button class="btn btn-sm" type="button" data-action="reveal-spoiler">Mostrar contenido</button></div></div>
    <div class="spoiler-content" aria-hidden="true" inert>${inner}</div></div>`;
}

/* ---------------- Barras de progreso ---------------- */
export function bar(p, cls = '', label = '') {
  return `<div class="progress ${cls}" role="progressbar" aria-label="${esc(label || 'Progreso')}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(p)}" aria-valuetext="${Math.round(p)} %"><span data-w="${p}"></span></div>`;
}
/** Anima las barras recién pintadas (de 0 al valor real). */
export function animateBars(root = document) {
  requestAnimationFrame(() => root.querySelectorAll('.progress > span[data-w]').forEach(s => { s.style.width = s.dataset.w + '%'; }));
}
/** Anima los números con data-count. */
export function animateCounts(root = document) {
  const reduce = document.documentElement.classList.contains('reduce-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;
  root.querySelectorAll('[data-count]').forEach(el => {
    const target = Number(el.dataset.count); const dec = Number(el.dataset.dec || 0); const suffix = el.dataset.suffix || '';
    if (reduce || !isFinite(target)) { el.textContent = target.toLocaleString('es-ES', { maximumFractionDigits: dec }) + suffix; return; }
    const t0 = performance.now(); const dur = 900;
    const step = now => {
      const k = Math.min(1, (now - t0) / dur); const e = 1 - Math.pow(1 - k, 3);
      el.textContent = (target * e).toLocaleString('es-ES', { maximumFractionDigits: dec, minimumFractionDigits: k === 1 ? 0 : 0 }) + suffix;
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}
export function ring(p, label = 'registrado') {
  return `<div class="ring" style="--p:${p}" role="img" aria-label="${p}% ${esc(label)}"><div><strong data-count="${p}" data-dec="1" data-suffix="%">0%</strong><span class="tiny muted">${esc(label)}</span></div></div>`;
}

/* ---------------- Modales ---------------- */
let lastFocus = null;
let modalCloseCb = null;
export function openModal(title, body, { onClose, wide } = {}) {
  const m = document.getElementById('modal');
  lastFocus = document.activeElement;
  m.querySelector('#modalTitle').innerHTML = title;
  m.querySelector('#modalBody').innerHTML = body;
  m.querySelector('.modal-card').style.width = wide ? 'min(1080px, 100%)' : '';
  m.hidden = false;
  document.body.style.overflow = 'hidden';
  modalCloseCb = onClose || null;
  animateBars(m); animateCounts(m);
  setTimeout(() => (m.querySelector('[autofocus]') || m.querySelector('.modal-head .icon-btn')).focus(), 30);
  return m.querySelector('#modalBody');
}
export function closeModal() {
  for (const id of ['modal', 'searchModal']) {
    const m = document.getElementById(id);
    if (!m.hidden) { m.hidden = true; }
  }
  document.body.style.overflow = '';
  if (modalCloseCb) { const cb = modalCloseCb; modalCloseCb = null; cb(); }
  if (lastFocus && lastFocus.focus) lastFocus.focus();
}

/** Diálogo de confirmación accesible. Devuelve una promesa booleana. */
export function confirmDialog(message, { title = '¿Seguro?', okText = 'Confirmar', danger = false } = {}) {
  return new Promise(resolve => {
    let decided = false;
    const body = openModal(esc(title), `<p>${message}</p><div class="modal-actions">
      <button class="btn" type="button" data-r="0">Cancelar</button>
      <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" type="button" data-r="1" autofocus>${esc(okText)}</button></div>`,
      { onClose: () => { if (!decided) resolve(false); } });
    body.querySelectorAll('[data-r]').forEach(b => b.addEventListener('click', () => { decided = true; resolve(b.dataset.r === '1'); closeModal(); }));
  });
}

/**
 * Formulario rápido en un modal. fields: [{name, label, type, value, options, required, placeholder}]
 * Devuelve un objeto con los valores o null si se cancela.
 */
export function formDialog(title, fields, { okText = 'Guardar', intro = '' } = {}) {
  return new Promise(resolve => {
    let decided = false;
    const inputs = fields.map((f, i) => {
      const id = 'fd-' + i;
      let control;
      if (f.type === 'select') control = `<select id="${id}" name="${f.name}">${f.options.map(o => `<option value="${esc(o.value)}" ${o.value === f.value ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`;
      else if (f.type === 'textarea') control = `<textarea id="${id}" name="${f.name}" placeholder="${esc(f.placeholder || '')}">${esc(f.value || '')}</textarea>`;
      else control = `<input id="${id}" name="${f.name}" type="${f.type || 'text'}" value="${esc(f.value ?? '')}" placeholder="${esc(f.placeholder || '')}" ${f.required ? 'required' : ''} ${f.min != null ? `min="${f.min}"` : ''} ${f.step ? `step="${f.step}"` : ''} ${i === 0 ? 'autofocus' : ''}>`;
      return `<label class="field" for="${id}">${esc(f.label)}${f.help ? `<small>${esc(f.help)}</small>` : ''}${control}</label>`;
    }).join('');
    const body = openModal(esc(title), `${intro ? `<p class="muted">${intro}</p>` : ''}<form class="stack" novalidate>${inputs}
      <div class="modal-actions"><button class="btn" type="button" data-cancel>Cancelar</button><button class="btn btn-primary" type="submit">${esc(okText)}</button></div></form>`,
      { onClose: () => { if (!decided) resolve(null); } });
    const form = body.querySelector('form');
    form.querySelector('[data-cancel]').addEventListener('click', () => closeModal());
    form.addEventListener('submit', e => {
      e.preventDefault();
      const out = {};
      for (const f of fields) {
        const el = form.elements[f.name];
        let v = el.value.trim();
        if (f.required && !v) { el.focus(); el.setAttribute('aria-invalid', 'true'); toast('Rellena el campo «' + f.label + '».', { type: 'error' }); return; }
        if (f.type === 'number') v = v === '' ? null : Number(v);
        out[f.name] = v;
      }
      decided = true; resolve(out); closeModal();
    });
  });
}

/* ---------------- Pestañas ---------------- */
/** Genera la barra de pestañas. panels: lista de títulos. */
export function tabBar(titles, label, active = 0) {
  return `<div class="tabs" role="tablist" aria-label="${esc(label)}">${titles.map((t, i) => `<button class="tab" type="button" role="tab" aria-selected="${i === active}" data-tab="${i}">${t}</button>`).join('')}</div>`;
}
/** Conecta las pestañas [data-tab] con los paneles [data-panel] de root. */
export function wireTabs(root, onChange) {
  const tabsEls = [...root.querySelectorAll('[data-tab]')];
  const show = t => {
    tabsEls.forEach(x => x.setAttribute('aria-selected', String(x === t)));
    root.querySelectorAll('[data-panel]').forEach(p => { p.hidden = p.dataset.panel !== t.dataset.tab; });
    animateBars(root);
    if (onChange) onChange(Number(t.dataset.tab));
  };
  tabsEls.forEach((t, i) => {
    t.addEventListener('click', () => show(t));
    t.addEventListener('keydown', e => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const n = tabsEls[(i + (e.key === 'ArrowRight' ? 1 : -1) + tabsEls.length) % tabsEls.length];
      n.focus(); show(n);
    });
  });
  return idx => tabsEls[idx] && show(tabsEls[idx]);
}

/* ---------------- Avisos ---------------- */
export function toast(message, { type = 'info', title = '', icon = '', action = null, duration = 4200 } = {}) {
  const wrap = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = 'toast ' + type;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  const ico = icon || { info: 'ℹ', success: '✓', error: '⚠', achievement: '🏆' }[type] || 'ℹ';
  el.innerHTML = `<span class="toast-ico" aria-hidden="true">${ico}</span><div>${title ? `<strong>${esc(title)}</strong>` : ''}<span>${esc(message)}</span>${action ? `<div><button class="btn btn-sm btn-primary" type="button">${esc(action.label)}</button></div>` : ''}</div>`;
  if (action) el.querySelector('button').addEventListener('click', () => { action.onClick(); remove(); });
  wrap.appendChild(el);
  const remove = () => { el.classList.add('out'); setTimeout(() => el.remove(), 300); };
  if (duration) setTimeout(remove, duration);
  return remove;
}

/* ---------------- Descargas / archivos ---------------- */
export function downloadJSON(obj, filename) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export function pickJSONFile() {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'application/json,.json';
    input.addEventListener('change', () => {
      const file = input.files[0];
      if (!file) return resolve(null);
      if (file.size > 5 * 1024 * 1024) return reject(new Error('El archivo supera los 5 MB.'));
      file.text().then(t => { try { resolve(JSON.parse(t)); } catch { reject(new Error('El archivo no es un JSON válido.')); } });
    });
    input.click();
  });
}

export function downloadText(text, filename, type = 'text/plain') {
  const blob = new Blob([text], { type: type + ';charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/**
 * Pide una imagen al usuario y la devuelve validada y reducida (WebP/JPEG, máx. 1280 px).
 * Solo se aceptan JPEG, PNG, WebP y GIF de hasta 10 MB; se vuelven a dibujar en un
 * canvas, así que nunca se guarda el archivo original (ni metadatos ni código incrustado).
 */
export function pickImage({ max = 1280 } = {}) {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/jpeg,image/png,image/webp,image/gif';
    input.addEventListener('change', async () => {
      const file = input.files[0];
      if (!file) return resolve(null);
      if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) return reject(new Error('Formato no admitido. Usa JPG, PNG, WebP o GIF.'));
      if (file.size > 10 * 1024 * 1024) return reject(new Error('La imagen supera los 10 MB.'));
      try {
        const bmp = await createImageBitmap(file);
        const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
        const c = document.createElement('canvas');
        c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
        c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
        const blob = await new Promise(r => c.toBlob(r, 'image/webp', 0.82)) || await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
        resolve({ blob, width: c.width, height: c.height, name: file.name.slice(0, 80) });
      } catch { reject(new Error('No se pudo leer la imagen.')); }
    });
    input.click();
  });
}

/** Comparte con el menú del sistema si existe; si no, copia el enlace. */
export async function shareLink(url, title = 'Leonida Hub') {
  try {
    if (navigator.share) { await navigator.share({ title, url }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(url); toast('Enlace copiado al portapapeles.', { type: 'success', duration: 2000 }); }
  catch { toast('Copia este enlace: ' + url, { duration: 8000 }); }
}

/** Codifica/decodifica objetos pequeños en la URL (base64url de JSON). */
export function encodeState(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let bin = ''; bytes.forEach(b => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function decodeState(s) {
  try {
    const bin = atob(String(s).replace(/-/g, '+').replace(/_/g, '/'));
    const obj = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0))));
    return obj && typeof obj === 'object' ? obj : null;
  } catch { return null; }
}

/* ---------------- Carga diferida de bibliotecas ---------------- */
const loaded = {};
/** Carga un script externo. `integrity` (SRI, sha384) hace que el navegador lo rechace si el archivo del CDN cambia (A5, 17/12). */
export function loadScript(src, integrity) {
  if (loaded[src]) return loaded[src];
  loaded[src] = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src; s.async = true; s.crossOrigin = 'anonymous';
    if (integrity) s.integrity = integrity;
    s.onload = resolve; s.onerror = () => { delete loaded[src]; reject(new Error('No se pudo cargar ' + src)); };
    document.head.appendChild(s);
  });
  return loaded[src];
}
export function loadCSS(href, integrity) {
  if (document.querySelector(`link[href="${href}"]`)) return;
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; l.crossOrigin = 'anonymous';
  if (integrity) l.integrity = integrity;
  document.head.appendChild(l);
}
// Archivos originales de cada paquete (no los que jsDelivr minifica al vuelo, que pueden cambiar) con su hash SRI.
const CHART_URL = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.js';
const CHART_SRI = 'sha384-dug+JxfBvklEQdJ4AYuBBAIScUz0bVN73xpy273gcAwHjb3qI0fXmuYNaNfdyYJG';
const LEAFLET_JS = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js';
const LEAFLET_CSS = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css';
const LEAFLET_JS_SRI = 'sha384-cxOPjt7s7Iz04uaHJceBmS+qpjv2JkIHNVcuOrM+YHwZOmJGBXI00mdUXEq65HTH';
const LEAFLET_CSS_SRI = 'sha384-sHL9NAb7lN7rfvG5lfHpm643Xkcjzp4jFvuavGOndn6pjVqS6ny56CAt3nsEVT4H';
export async function ensureChart() {
  await loadScript(CHART_URL, CHART_SRI);
  const css = getComputedStyle(document.documentElement);
  window.Chart.defaults.color = css.getPropertyValue('--muted').trim() || '#b9a9d4';
  window.Chart.defaults.borderColor = css.getPropertyValue('--border').trim() || 'rgba(255,255,255,.12)';
  window.Chart.defaults.font.family = css.getPropertyValue('--font').trim();
  if (document.documentElement.classList.contains('reduce-motion')) window.Chart.defaults.animation = false;
  return window.Chart;
}
export async function ensureLeaflet() { loadCSS(LEAFLET_CSS, LEAFLET_CSS_SRI); await loadScript(LEAFLET_JS, LEAFLET_JS_SRI); return window.L; }

/** Muestra un aviso dentro de un contenedor si una biblioteca externa no está disponible (sin conexión). */
export function libError(el, what) {
  if (el) el.innerHTML = `<div class="callout warn"><span class="callout-ico">⚠</span><p>No se pudo cargar ${esc(what)}. Comprueba la conexión: la primera vez hace falta internet; después funciona sin conexión.</p></div>`;
}

/** Gráfico Chart.js con limpieza automática al cambiar de página. */
const charts = new Set();
export async function makeChart(canvas, config) {
  if (!canvas) return null;
  try {
    const Chart = await ensureChart();
    if (!canvas.isConnected) return null;
    const c = new Chart(canvas, config);
    charts.add(c);
    return c;
  } catch (e) { libError(canvas.parentElement, 'la biblioteca de gráficos'); return null; }
}
export function destroyCharts() { charts.forEach(c => c.destroy()); charts.clear(); }
export const PALETTE = ['#ff2e88', '#19e6d4', '#ff8a3d', '#8b3dff', '#ffd23f', '#3ddc84', '#ff6b8a', '#6bb8ff'];

/* ---------------- Ilustraciones originales ---------------- */
let artSeq = 0;
/** Silueta esquemática de vehículo por tipo (ilustración genérica, no el modelo del juego). */
export function vehicleArt(category) {
  const c = (category || '').toLowerCase();
  const wheel = (x, r = 22) => `<circle cx="${x}" cy="150" r="${r}" fill="#0b0614" stroke="#19e6d4" stroke-width="5"/>`;
  let body;
  if (c.includes('moto')) body = `<path d="M70 140 L130 95 L190 100 L230 80 L255 85 L240 105 L300 140 Z" fill="url(#vg)"/>${wheel(90, 30)}${wheel(290, 30)}`;
  else if (c.includes('barco') || c.includes('kayak')) body = `<path d="M30 120 L350 120 L320 165 L70 165 Z" fill="url(#vg)"/><path d="M150 120 L190 70 L250 70 L260 120 Z" fill="#ffffff22"/><path d="M10 175 Q60 160 110 175 T210 175 T310 175 T390 175" stroke="#19e6d4" stroke-width="4" fill="none"/>`;
  else if (c.includes('militar')) body = `<rect x="60" y="105" width="270" height="45" rx="10" fill="url(#vg)"/><rect x="140" y="75" width="110" height="35" rx="8" fill="url(#vg)"/><rect x="240" y="85" width="120" height="10" fill="#ff8a3d"/>${wheel(100, 18)}${wheel(160, 18)}${wheel(220, 18)}${wheel(280, 18)}`;
  else if (c.includes('todoterreno') || c.includes('suv') || c.includes('pick')) body = `<path d="M40 140 L50 90 L110 85 L150 50 L270 50 L300 90 L350 98 L355 140 Z" fill="url(#vg)"/><path d="M160 60 L265 60 L285 88 L150 88 Z" fill="#ffffff33"/>${wheel(105, 28)}${wheel(290, 28)}`;
  else if (c.includes('buggy')) body = `<path d="M60 135 L110 80 L250 80 L320 135 Z" fill="none" stroke="url(#vg)" stroke-width="12"/><rect x="120" y="105" width="130" height="30" fill="url(#vg)"/>${wheel(95, 30)}${wheel(295, 30)}`;
  else body = `<path d="M30 140 L45 105 L120 92 L170 62 L250 62 L310 95 L365 108 L370 140 Z" fill="url(#vg)"/><path d="M178 70 L245 70 L290 96 L150 96 Z" fill="#ffffff33"/>${wheel(100)}${wheel(300)}`;
  const gid = "vg" + (++artSeq); // id único por ilustración (P0-09: ids duplicados)
  return `<svg viewBox="0 0 400 200" aria-hidden="true"><defs><linearGradient id="${gid}" x1="0" x2="1"><stop offset="0" stop-color="#ff2e88"/><stop offset="1" stop-color="#ff8a3d"/></linearGradient></defs>${body.replaceAll("url(#vg)", `url(#${gid})`)}<rect x="0" y="178" width="400" height="4" fill="#ffffff22"/></svg>`;
}
/** Silueta esquemática de arma por categoría. */
export function weaponArt(category) {
  const c = (category || '').toLowerCase();
  let d;
  if (c.includes('cuerpo')) d = `<path d="M90 110 L280 90 L300 100 L280 110 Z" fill="url(#wg)"/><rect x="60" y="100" width="40" height="22" rx="6" fill="#19e6d4"/>`;
  else if (c.includes('explosivo')) d = `<circle cx="200" cy="110" r="50" fill="url(#wg)"/><rect x="185" y="48" width="30" height="20" fill="#19e6d4"/>`;
  else if (c.includes('pistola') || c.includes('revólver')) d = `<path d="M110 80 L290 80 L290 108 L190 108 L175 160 L135 160 L150 108 L110 108 Z" fill="url(#wg)"/>`;
  else if (c.includes('lanzador') || c.includes('pesada')) d = `<rect x="40" y="80" width="320" height="40" rx="18" fill="url(#wg)"/><rect x="150" y="120" width="30" height="40" fill="#19e6d4"/>`;
  else d = `<path d="M30 95 L330 90 L360 98 L330 108 L200 112 L185 160 L155 160 L165 112 L90 115 L60 140 L30 140 Z" fill="url(#wg)"/>`;
  const gid = "wg" + (++artSeq);
  return `<svg viewBox="0 0 400 200" aria-hidden="true"><defs><linearGradient id="${gid}" x1="0" x2="1"><stop offset="0" stop-color="#8b3dff"/><stop offset="1" stop-color="#ff2e88"/></linearGradient></defs>${d.replaceAll("url(#wg)", `url(#${gid})`)}</svg>`;
}
/** Avatar con iniciales (no usamos imágenes oficiales de los personajes). */
export function avatar(name, i = 0) {
  const initials = String(name).split(/\s+/).filter(w => /[A-Za-zÁÉÍÓÚÑ]/.test(w[0])).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
  const g = [['#ff2e88', '#8b3dff'], ['#19e6d4', '#8b3dff'], ['#ff8a3d', '#ff2e88'], ['#ffd23f', '#ff8a3d'], ['#3ddc84', '#19e6d4']][i % 5];
  return `<span class="char-avatar" style="background:linear-gradient(135deg,${g[0]},${g[1]})" aria-hidden="true">${esc(initials)}</span>`;
}
