/**
 * router.js — Enrutador por hash (#/seccion/parametro).
 * Funciona en cualquier alojamiento estático (Vercel, GitHub Pages, Live Server)
 * y genera URLs fáciles de compartir, p. ej. #/vehiculos/thrax.
 */
import { destroyCharts, closeModal } from './ui.js';

const routes = new Map();
let current = { name: null, cleanup: null };
let renderSeq = 0; // cada render() tiene su número: si al terminar de cargar ya hay otro más reciente, el antiguo no sigue
let notFound = null;

/**
 * Registra una ruta.
 * @param {string} name   primer segmento del hash
 * @param {object} def    { title, render(view, param) -> cleanup? }
 */
export function route(name, def) { routes.set(name, def); }
export function setNotFound(def) { notFound = def; }
export function getRoutes() { return routes; }

export function parseHash() {
  const raw = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
  const [name = 'inicio', ...rest] = raw.split('/');
  return { name: name || 'inicio', param: rest.join('/') || null };
}

export function navigate(path) {
  const target = '#/' + path.replace(/^#?\/?/, '');
  if (location.hash === target) render(); else location.hash = target;
}

export async function render() {
  const { name, param } = parseHash();
  const seq = ++renderSeq;
  const def = routes.get(name) || notFound;
  const view = document.getElementById('main');

  // Limpieza de la página anterior (mapas, gráficos, temporizadores)
  if (typeof current.cleanup === 'function') { try { current.cleanup(); } catch (e) { console.warn(e); } }
  destroyCharts();
  if (!document.getElementById('modal').hidden || !document.getElementById('searchModal').hidden) closeModal();

  const samePage = current.name === name;
  current = { name, cleanup: null };
  document.body.dataset.route = name;
  document.title = (def.title ? def.title + ' · ' : '') + 'GTA VI — Leonida Hub';

  view.classList.remove('page-enter');
  view.innerHTML = '';
  try {
    const cleanup = await def.render(view, param);
    if (seq !== renderSeq) { if (typeof cleanup === 'function') { try { cleanup(); } catch (e) { console.warn(e); } } return; } // el usuario ya navegó a otra página
    current.cleanup = cleanup;
  } catch (e) {
    console.error(e);
    if (seq !== renderSeq) return;
    view.innerHTML = `<div class="empty"><h2>Algo ha fallado al cargar esta sección</h2><p>${String(e.message || e)}</p><a class="btn" href="#/inicio">Volver al inicio</a></div>`;
  }
  void view.offsetWidth; // reinicia la animación
  view.classList.add('page-enter');
  if (!samePage) { window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' }); view.focus({ preventScroll: true }); }

  // Marca el enlace activo en el menú y en la barra inferior
  document.querySelectorAll('a[data-route]').forEach(a => a.classList.toggle('active', a.dataset.route === name));
  document.querySelectorAll('#nav a').forEach(a => {
    const on = a.getAttribute('href') === '#/' + name;
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  document.body.classList.remove('sidebar-open');
  window.dispatchEvent(new CustomEvent('routechange', { detail: { name, param } }));
}

export function start() {
  window.addEventListener('hashchange', render);
  if (!location.hash) history.replaceState(null, '', '#/inicio');
  return render();
}
