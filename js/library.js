/**
 * library.js — Biblioteca: la enciclopedia en PDF (P0-08, integración PDF ↔ web).
 * Generado por Leonida Studio (tools/export_library_web.ps1) a partir de
 * data/library.json, que sale del libro compilado: aquí no se crea información.
 *
 *  #/biblioteca            ficha de la edición, descarga e índice de capítulos
 *  #/biblioteca/CH-024     ruta de un capítulo: página en el PDF y lectura en la web
 *
 * Los capítulos con spoilers respetan el nivel elegido en Ajustes.
 */
import { esc, fmtDate, fmtNum, isHidden } from './ui.js';

const LEVEL = { sin: 0, leves: 1, importantes: 2 };
const LABEL = { sin: 'Sin spoilers', leves: 'Spoilers leves', importantes: 'Spoilers importantes' };
let cache = null;

async function load() {
  if (cache) return cache;
  const r = await fetch('data/library.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error(`No se pudo cargar data/library.json (${r.status})`);
  cache = await r.json();
  return cache;
}

const hidden = c => isHidden(LEVEL[c.spoilers] || 0);
const title = c => hidden(c) ? `Capítulo con ${LABEL[c.spoilers].toLowerCase()}` : c.title;
const pdfAt = (L, c) => `${L.pdf.url}#page=${c.page}`;
const readAt = (L, c) => `${L.html.url}#${encodeURIComponent(c.id)}`;
const mb = b => (b / 1048576).toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' MB';
const badge = c => c.spoilers === 'sin' ? '' : `<span class="tag tag-comunidad">${esc(LABEL[c.spoilers])}</span>`;

export async function renderLibrary(view, param) {
  view.innerHTML = '<p class="muted">Cargando la biblioteca…</p>';
  let L;
  try { L = await load(); } catch (e) {
    view.innerHTML = `<div class="callout danger"><span class="callout-ico">⚠</span><p>${esc(e.message)}. Si no tienes conexión, la biblioteca necesita haberse abierto antes al menos una vez.</p></div>`;
    return;
  }
  const ch = param ? L.chapters.find(c => c.id === param) : null;
  if (param && !ch) {
    view.innerHTML = `<div class="callout warn"><span class="callout-ico">⚠</span><p>No existe el capítulo «${esc(param)}» en la edición ${esc(L.edition)}.</p></div><p><a class="btn" href="#/biblioteca">‹ Biblioteca</a></p>`;
    return;
  }
  if (ch) return renderChapter(view, L, ch);

  const parts = [];
  for (const c of L.chapters) { let p = parts.find(x => x.name === c.part); if (!p) parts.push(p = { name: c.part, items: [] }); p.items.push(c); }
  view.innerHTML = `
  <div class="page-head"><div><div class="eyebrow">Biblioteca</div><h1>${esc(L.title)}</h1>
    <p>La enciclopedia completa en PDF: ${fmtNum(L.pdf.pages)} páginas, ${fmtNum(L.chapters.length)} capítulos con índices y marcadores. Edición ${esc(L.edition)}, compilada el ${fmtDate(L.built)}.</p></div></div>
  <div class="grid grid-2-1">
    <section class="card" aria-labelledby="lDl"><h2 id="lDl">⬇ Descargar</h2>
      <p class="small">PDF · ${mb(L.pdf.bytes)} · ${fmtNum(L.pdf.pages)} páginas.</p>
      <div class="row"><a class="btn btn-primary" href="${esc(L.pdf.url)}" download>⬇ Descargar el PDF</a><a class="btn" href="${esc(L.pdf.url)}" target="_blank" rel="noopener">Abrir en el navegador</a><a class="btn" href="${esc(L.html.url)}" target="_blank" rel="noopener">Leer la versión web</a></div>
      <p class="tiny muted mt-1 mb-0">SHA-256 del PDF: <code style="word-break:break-all">${esc(L.pdf.sha256)}</code></p></section>
    <section class="card"><h2>ℹ Sobre esta edición</h2>
      <p class="small">${esc(L.notice)}</p>
      <p class="small mb-0">El PDF incluye capítulos con spoilers. Aquí sus títulos siguen tu nivel de spoilers; dentro del PDF se avisa al principio de cada capítulo.</p></section>
  </div>
  <div class="toolbar mt-2"><label class="sr-only" for="lq">Buscar un capítulo</label><input id="lq" type="search" placeholder="Buscar un capítulo…" autocomplete="off"></div>
  <div id="ltoc">${parts.map(p => `<section class="mt-2"><h2 class="section-title">${esc(p.name)}</h2><ol class="mini-list">${p.items.map(c =>
    `<li data-q="${esc(hidden(c) ? '' : c.title.toLowerCase())}"><a class="grow" href="#/biblioteca/${encodeURIComponent(c.id)}">${esc(title(c))}</a>${badge(c)}<span class="tiny muted">pág. ${c.page}</span></li>`).join('')}</ol></section>`).join('')}</div>`;
  const q = view.querySelector('#lq');
  q.addEventListener('input', () => {
    const t = q.value.trim().toLowerCase();
    view.querySelectorAll('#ltoc li').forEach(li => { li.hidden = !!t && !li.dataset.q.includes(t); });
    view.querySelectorAll('#ltoc section').forEach(s => { s.hidden = ![...s.querySelectorAll('li')].some(li => !li.hidden); });
  });
}

function renderChapter(view, L, c) {
  const i = L.chapters.indexOf(c), prev = L.chapters[i - 1], next = L.chapters[i + 1];
  const nav = x => x ? `<a class="btn btn-sm" href="#/biblioteca/${encodeURIComponent(x.id)}">${esc(title(x))}</a>` : '';
  const end = next ? next.page - 1 : L.pdf.pages;
  view.innerHTML = `
  <div class="page-head"><div><div class="eyebrow">Biblioteca · ${esc(c.part)}</div><h1>${esc(title(c))}</h1>
    <p>${esc(L.title)} · págs. ${c.page}${end > c.page ? '–' + end : ''} del PDF ${badge(c)}</p></div></div>
  ${hidden(c) ? `<div class="callout warn"><span class="callout-ico">⚠</span><p>Este capítulo tiene ${esc(LABEL[c.spoilers].toLowerCase())}. Cambia el nivel en <a href="#/ajustes">Ajustes</a> para ver su título.</p></div>` : ''}
  <div class="row mt-2"><a class="btn btn-primary" href="${esc(pdfAt(L, c))}" target="_blank" rel="noopener">Abrir en el PDF (pág. ${c.page})</a><a class="btn" href="${esc(readAt(L, c))}" target="_blank" rel="noopener">Leer en la versión web</a><a class="btn" href="${esc(L.pdf.url)}" download>⬇ PDF completo</a></div>
  <p class="tiny muted mt-1">El salto a la página funciona en los visores de Chrome, Edge y Firefox; algunos móviles descargan el PDF y lo abren desde el principio.</p>
  <div class="row-between mt-3"><span>${prev ? '‹ ' + nav(prev) : ''}</span><a class="btn btn-sm" href="#/biblioteca">Índice</a><span>${next ? nav(next) + ' ›' : ''}</span></div>`;
}
