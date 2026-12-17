/**
 * app.js — Arranque de Leonida Hub.
 * 1. Carga los datos JSON (y las ediciones locales, si las hay).
 * 2. Construye el menú y registra las rutas (las secciones pesadas se cargan bajo demanda).
 * 3. Conecta las acciones globales (tema, spoilers, menú, buscador, teléfono, modo inmersivo).
 * 4. Registra el Service Worker para el modo sin conexión e instalación PWA.
 */
import { loadAll, DB } from './data.js';
import { settings, saveSettings, saveSettingsQuiet, on, activeProfile } from './storage.js';
import { route, setNotFound, start, render, parseHash } from './router.js';
import { closeModal, toast, fmtDate, esc, SPOILER_MODES, spoilerModeValue } from './ui.js';
import { initSearch, openSearch, buildIndex } from './search.js';
import { initAchievements, checkAchievements, levelInfo, renderAchievements, profileAvatar } from './achievements.js';
import { renderDashboard, renderCompletion } from './progress.js';
import { initNotify, checkReminders, updateBell } from './notify.js';
import { renderHome } from './home.js';
import { renderMap } from './map.js';
import { renderVehicles } from './vehicles.js';
import { renderWeapons } from './weapons.js';
import { renderMissions, renderTrophies } from './missions.js';
import { renderCharacters } from './characters.js';
import { renderEconomy } from './economy.js';
import { renderSecrets } from './secrets.js';
import { renderControls, renderNews, renderGuide, renderSources, renderPrivacy } from './info.js';
import { renderTools, renderSettings } from './tools.js';

/** Carga diferida: el código de la sección solo se descarga al abrirla. */
const lazy = (file, fn) => async (view, param) => {
  view.innerHTML = `<div class="view-loading" aria-busy="true" aria-label="Cargando"><div class="skeleton" style="height:42px;width:45%"></div><div class="skeleton" style="height:18px;width:70%"></div><div class="grid grid-3"><div class="skeleton" style="height:160px"></div><div class="skeleton" style="height:160px"></div><div class="skeleton" style="height:160px"></div></div></div>`;
  const m = await import(file);
  view.innerHTML = '';
  return m[fn](view, param);
};

/* ---------------- Menú y rutas ---------------- */
/* 4.0: grupos del encargo (Explorar, Enciclopedia, Historia, Progreso, Entretenimiento, Proyecto).
   Las rutas (#/id) no cambian: los enlaces y marcadores antiguos siguen funcionando. */
const NAV = [
  ['Explorar', [['inicio', '⌂', 'Inicio', renderHome], ['mapa', '◎', 'Leonida Maps', renderMap], ['visita', '🏖', 'Visit Leonida', lazy('./visit.js', 'renderVisit')], ['fauna', '🐾', 'Atlas de fauna', lazy('./fauna.js', 'renderFauna')], ['companero', '📱', 'Modo compañero', lazy('./companion.js', 'renderCompanion')], ['asistente', '🤖', 'Leonida AI', lazy('./assistant.js', 'renderAssistant')]]],
  ['Enciclopedia', [['enciclopedia', '📖', 'Enciclopedia', lazy('./encyclopedia.js', 'renderEncyclopedia')], ['biblioteca', '📕', 'Biblioteca (PDF)', lazy('./library.js', 'renderLibrary')], ['personajes', '👤', 'Personajes', renderCharacters], ['vehiculos', '🚗', 'Vehículos', renderVehicles], ['armas', '🎯', 'Armas', renderWeapons], ['economia', '💰', 'Economía y propiedades', renderEconomy], ['radio', '📻', 'Radio Leonida', lazy('./radio.js', 'renderRadio')], ['comparar', '⚖', 'Comparador universal', lazy('./compare.js', 'renderCompare')]]],
  ['Historia', [['misiones', '✦', 'Misiones', renderMissions], ['decisiones', '🔀', 'Decisiones y finales', lazy('./decisions.js', 'renderDecisions')], ['secretos', '🗂', 'Leonida Files', renderSecrets], ['investigacion', '🧷', 'Tablero de investigación', lazy('./board.js', 'renderBoard')], ['guia', '📘', 'Guía general', renderGuide], ['controles', '🎮', 'Controles', renderControls]]],
  ['Progreso', [['panel', '▦', 'Mi partida', renderDashboard], ['partidas', '💾', 'Partidas', lazy('./games.js', 'renderGames')], ['trofeos', '🏆', 'Trofeos', renderTrophies], ['100', '✅', 'Guía del 100 %', renderCompletion], ['garaje', '🏁', 'Leonida Garage', lazy('./garage.js', 'renderGarage')], ['customs', '🎨', 'Leonida Customs', lazy('./customs.js', 'renderCustoms')], ['diario', '📔', 'Diario', lazy('./diary.js', 'renderDiary')], ['sesion', '⏳', 'Planificador', lazy('./planner.js', 'renderPlanner')], ['estadisticas', '📊', 'Estadísticas', lazy('./stats.js', 'renderStats')], ['logros', '🏅', 'Perfil y logros', renderAchievements]]],
  ['Entretenimiento', [['cartas', '🃏', 'Cartas de Leonida', lazy('./cards.js', 'renderCards')], ['quiz', '❓', 'Quiz', lazy('./quiz.js', 'renderQuiz')], ['minijuegos', '🕹', 'Minijuegos', lazy('./minigames.js', 'renderMinigames')], ['retos', '🎯', 'Centro de retos', lazy('./challenges.js', 'renderChallenges')], ['snapmatic', '📷', 'Snapmatic', lazy('./snapmatic.js', 'renderSnapmatic')], ['times', '🗞', 'Leonida Times', lazy('./times.js', 'renderTimes')]]],
  ['Proyecto', [['museo', '🏛', 'Museo GTA', lazy('./museum.js', 'renderMuseum')], ['actualizaciones', '🆕', 'Actualizaciones', lazy('./updates.js', 'renderUpdates')], ['noticias', '📰', 'Archivo de noticias', renderNews], ['avisos', '🔔', 'Notificaciones', lazy('./notify.js', 'renderNotifications')], ['imprimir', '🖨', 'Imprimibles y PDF', lazy('./print.js', 'renderPrint')], ['herramientas', '🧰', 'Herramientas', renderTools], ['fuentes', '📚', 'Fuentes', renderSources], ['ajustes', '⚙', 'Ajustes', renderSettings], ['cuenta', '☁', 'Cuenta y sincronización', lazy('./cloud.js', 'renderCloud')], ['privacidad', '🔒', 'Privacidad', renderPrivacy], ['admin', '🛠', 'Editor de datos', lazy('./admin.js', 'renderAdmin')]]]
];

/** Descripciones por sección para buscadores y vistas previas. */
const DESCRIPTIONS = {
  inicio: 'Enciclopedia interactiva no oficial de GTA VI en español: mapa, misiones, vehículos, trofeos y progreso.',
  mapa: 'Mapa esquemático de Leonida con categorías, marcadores personales, rutas y progreso por condados.',
  vehiculos: 'Catálogo de vehículos de GTA VI con precios documentados, comparador y garaje.',
  misiones: 'Las 94 misiones principales de GTA VI por capítulos, perdibles y puntos sin retorno.',
  trofeos: 'Los 55 trofeos de GTA VI con guías y ruta al platino.',
  museo: 'Historia de la saga Grand Theft Auto: cronología, protagonistas, ciudades y motores.',
  companero: 'Modo compañero para usar el móvil junto a la consola: botones grandes, controles y cronómetro.',
  comparar: 'Comparador de vehículos, armas, ediciones y plataformas de GTA VI con el origen de cada dato.',
  retos: 'Retos diarios, semanales y mensuales de Leonida Hub basados en tu progreso registrado.',
  cartas: 'Álbum de cartas coleccionables de fan de Leonida Hub: se consiguen usando la web.',
  estadisticas: 'Estadísticas personales de tu progreso en GTA VI registrado en Leonida Hub.',
  investigacion: 'Tablero de investigación para conectar expedientes, personajes y lugares de GTA VI.',
  times: 'Leonida Times: portada con las noticias de GTA VI y una sección de humor marcada como ficción.',
  minijuegos: 'Minijuegos de GTA VI con datos documentados: memoria, precios, cronología, fauna y condados.',
  imprimir: 'Checklists imprimibles e informe personal en PDF de tu progreso en GTA VI.',
  biblioteca: 'GTA VI — The Living Encyclopedia 12.0 en PDF: descarga, página de cada capítulo y lectura en la web.',
  fauna: 'Atlas de fauna de GTA VI: especies documentadas, registro del juego y diario personal de avistamientos.',
  visita: 'Visit Leonida: guía turística de fan con pasaporte de sellos e itinerarios por lugares documentados.',
  radio: 'Las emisoras de radio de GTA VI con favoritas, listas personales y enlaces legales de búsqueda.',
  decisiones: 'Factores que, según las guías, influyen en los finales de GTA VI, con advertencia de spoilers.',
  snapmatic: 'Galería personal de capturas de GTA VI con álbumes, etiquetas y postales, guardada en tu dispositivo.',
  actualizaciones: 'Historial de versiones de Leonida Hub, separado de las noticias y parches del juego.'
};

/** Pinta el menú. Los favoritos (Ajustes → Menú) aparecen arriba, sin quitarlos de su grupo. */
function drawNav() {
  const nav = document.getElementById('nav');
  const link = ([id, icon, name]) => `<a href="#/${id}" title="${esc(name)}"><span class="nav-ico" aria-hidden="true">${icon}</span><span class="nav-label">${esc(name)}</span></a>`;
  const all = NAV.flatMap(([, items]) => items);
  const favs = (settings.navFavs || []).map(id => all.find(i => i[0] === id)).filter(Boolean);
  nav.innerHTML = (favs.length ? `<div class="nav-group fav-group">★ Favoritos</div>${favs.map(link).join('')}` : '') +
    NAV.map(([group, items]) => `<div class="nav-group">${group}</div>` + items.map(link).join('')).join('');
  const cur = parseHash().name;
  nav.querySelectorAll('a').forEach(a => { if (a.getAttribute('href') === '#/' + cur) a.setAttribute('aria-current', 'page'); });
}
/** Lista para Ajustes: [id, icono, nombre, grupo]. */
export const navItems = () => NAV.flatMap(([g, items]) => items.map(([id, icon, name]) => [id, icon, name, g]));

function buildNav() {
  drawNav();
  // Teclado: flechas arriba/abajo, Inicio y Fin recorren el menú
  document.getElementById('nav').addEventListener('keydown', e => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    const links = [...e.currentTarget.querySelectorAll('a')]; const i = links.indexOf(document.activeElement); if (i < 0) return;
    e.preventDefault();
    const n = e.key === 'Home' ? 0 : e.key === 'End' ? links.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + links.length) % links.length;
    links[n].focus();
  });
  let favKey = JSON.stringify(settings.navFavs || []);
  on('settings', () => { const k = JSON.stringify(settings.navFavs || []); if (k !== favKey) { favKey = k; drawNav(); } });
  for (const [, items] of NAV) for (const [id, , name, fn] of items) route(id, { title: name, render: fn, description: DESCRIPTIONS[id] });
  route('ficha', { title: 'Ficha', render: lazy('./encyclopedia.js', 'renderEntry') });
  setNotFound({
    title: 'Página no encontrada',
    render: view => { view.innerHTML = `<div class="empty"><div style="font-size:3rem" aria-hidden="true">🌴</div><h1>Te has perdido por Leonida</h1><p>Esta página no existe. Puede que el enlace sea antiguo.</p><div class="row" style="justify-content:center"><a class="btn btn-primary" href="#/inicio">Volver al inicio</a><button class="btn" type="button" data-action="open-search">Buscar</button></div></div>`; }
  });
}

/* ---------------- Interfaz global ---------------- */
/** Tema y paleta efectivos (tiene en cuenta el modo automático según la hora local). */
export function resolveLook() {
  const a = settings.autoTheme;
  if (a && a.on) {
    const h = new Date().getHours(); const from = Number(a.dayFrom ?? 8), to = Number(a.nightFrom ?? 20);
    const day = from <= to ? (h >= from && h < to) : (h >= from || h < to);
    const id = day ? (a.day || 'light') : (a.night || 'midnight');
    return id === 'light' ? { theme: 'light', palette: settings.palette || 'sunset' } : { theme: 'dark', palette: id };
  }
  return { theme: settings.theme || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'), palette: settings.palette || 'sunset' };
}
setInterval(() => { if (settings.autoTheme?.on) applySettings(); }, 5 * 60 * 1000);

function applySettings() {
  const root = document.documentElement;
  const { theme, palette } = resolveLook();
  root.setAttribute('data-theme', theme);
  root.setAttribute('data-palette', palette);
  root.setAttribute('data-bg', settings.background || 'scene');
  root.setAttribute('data-density', settings.density || 'comfortable');
  root.classList.toggle('high-contrast', settings.contrast === 'high');
  root.style.setProperty('--fs', String(Number(settings.fontScale) || 1));
  // Tema personalizado: colores elegidos por el usuario (validados como #rrggbb)
  const okHex = v => /^#[0-9a-f]{6}$/i.test(v || '');
  const c = settings.customColors || {};
  for (const [k, v] of [['--pink', c.a], ['--teal', c.b], ['--orange', c.c], ['--gold', c.gold], ['--bg', c.bg], ['--bg-2', c.bg], ['--surface-solid', c.surface], ['--text', c.text]]) {
    if (palette === 'custom' && theme === 'dark' && okHex(v)) root.style.setProperty(k, v); else root.style.removeProperty(k);
  }
  const bgColor = getComputedStyle(root).getPropertyValue('--bg').trim();
  document.querySelector('meta[name="theme-color"]').setAttribute('content', theme === 'light' ? '#fff6fb' : (bgColor || '#0b0614'));
  const motion = settings.reduceMotion ? 'none' : (settings.motion || 'full');
  root.classList.toggle('reduce-motion', motion === 'none');
  root.classList.toggle('motion-soft', motion === 'soft');
  document.getElementById('spoilerQuick').value = spoilerModeValue();
}

function updateProfileChip() {
  const p = activeProfile(); const l = levelInfo();
  document.getElementById('profileName').textContent = p.name;
  document.getElementById('profileAvatar').outerHTML = profileAvatar(p.data).replace('class="p-avatar ', 'id="profileAvatar" class="p-avatar ');
  document.getElementById('profileLevel').textContent = `Nv. ${l.level} · ${l.rank.name}`;
}

function setMeta(name) {
  const def = DESCRIPTIONS[name] || DESCRIPTIONS.inicio;
  document.querySelector('meta[name="description"]').setAttribute('content', def);
  document.querySelector('meta[property="og:title"]').setAttribute('content', document.title);
  document.querySelector('meta[property="og:description"]').setAttribute('content', def);
}

function wireGlobalActions() {
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-action]'); if (!el) return;
    const a = el.dataset.action;
    if (a === 'toggle-sidebar') {
      if (matchMedia('(min-width: 1101px)').matches) { const c = document.body.classList.toggle('sidebar-collapsed'); localStorage.setItem('leonidaHub.sidebar', c ? 'collapsed' : ''); }
      else document.body.classList.toggle('sidebar-open');
    }
    if (a === 'close-sidebar') document.body.classList.remove('sidebar-open');
    if (a === 'toggle-theme') { const cur = document.documentElement.getAttribute('data-theme'); saveSettings({ theme: cur === 'dark' ? 'light' : 'dark', autoTheme: { ...(settings.autoTheme || {}), on: false } }); }
    if (a === 'open-search') openSearch();
    if (a === 'close-modal') closeModal();
    if (a === 'open-phone') import('./phone.js').then(m => m.openPhone());
    if (a === 'open-immersive') import('./immersive.js').then(m => m.openImmersive());
    if (a === 'reveal-spoiler') { const s = el.closest('.spoiler'); if (s) { s.classList.add('revealed'); const c = s.querySelector('.spoiler-content'); c?.removeAttribute('aria-hidden'); c?.removeAttribute('inert'); } }
    if (a === 'more-menu') { if (settings.navMode === 'phone') import('./phone.js').then(m => m.openPhone()); else document.body.classList.toggle('sidebar-open'); }
  });
  // Clic fuera de la tarjeta del modal = cerrar
  for (const id of ['modal', 'searchModal']) document.getElementById(id).addEventListener('mousedown', e => { if (e.target.id === id) closeModal(); });
  const sq = document.getElementById('spoilerQuick');
  sq.innerHTML = SPOILER_MODES.map(m => `<option value="${m.v}">${m.name}</option>`).join('');
  sq.addEventListener('change', e => { const m = SPOILER_MODES.find(x => x.v === e.target.value); if (m) saveSettings(m.set); });
  if (localStorage.getItem('leonidaHub.sidebar') === 'collapsed') document.body.classList.add('sidebar-collapsed');

  let lastSpoiler = spoilerModeValue();
  on('settings', () => {
    applySettings();
    const now = spoilerModeValue();
    if (now !== lastSpoiler) { lastSpoiler = now; if (parseHash().name !== 'ajustes') render(); }
  });
  on('profile', () => { updateProfileChip(); render(); toast(`Partida activa: ${activeProfile().name}`, { duration: 1800 }); });
  let t = null;
  on('progress', () => { clearTimeout(t); t = setTimeout(updateProfileChip, 300); });
  window.addEventListener('achievements', updateProfileChip);
  window.addEventListener('routechange', e => {
    setMeta(e.detail.name);
    // «Continuar donde lo dejé»: recuerda la última sección útil (no la portada ni páginas de sistema)
    if (!['inicio', 'companero', 'ajustes', 'privacidad', 'avisos', 'cuenta'].includes(e.detail.name)) saveSettingsQuiet({ lastRoute: { hash: location.hash, title: document.title.split(' · ')[0], at: new Date().toISOString() } });
    toTop.classList.remove('show');
  });
  // Botón «volver arriba»
  const toTop = document.createElement('button');
  toTop.className = 'to-top'; toTop.type = 'button'; toTop.setAttribute('aria-label', 'Volver arriba'); toTop.textContent = '↑';
  toTop.addEventListener('click', () => scrollTo({ top: 0, behavior: document.documentElement.classList.contains('reduce-motion') ? 'auto' : 'smooth' }));
  document.body.appendChild(toTop);
  addEventListener('scroll', () => toTop.classList.toggle('show', scrollY > 700), { passive: true });
  on('storage-error', () => toast('No se pudo guardar tu progreso: el almacenamiento del navegador está lleno o bloqueado.', { type: 'error', duration: 8000 }));
  matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => { if (!settings.theme) applySettings(); });
  const band = document.getElementById('offlineBand');
  const net = () => { band.hidden = navigator.onLine; };
  net();
  window.addEventListener('online', () => { net(); toast('Conexión recuperada.', { type: 'success', duration: 2000 }); });
  window.addEventListener('offline', () => { net(); toast('Sin conexión: sigues pudiendo usar lo que ya se ha descargado.', { duration: 5000 }); });
}

/* ---------------- PWA: Service Worker e instalación ---------------- */
function registerSW() {
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault(); window.__deferredInstall = e;
    if (!sessionStorage.getItem('leonidaHub.installOffered')) {
      sessionStorage.setItem('leonidaHub.installOffered', '1');
      setTimeout(() => toast('Instala Leonida Hub para usarla como app y sin conexión.', { title: 'Instalar app', icon: '⬇', duration: 9000, action: { label: 'Instalar', onClick: async () => { const ev = window.__deferredInstall; if (!ev) return; ev.prompt(); await ev.userChoice; window.__deferredInstall = null; } } }), 4000);
    }
  });
  window.addEventListener('appinstalled', () => { window.__deferredInstall = null; toast('Leonida Hub instalada.', { type: 'success' }); });

  const okContext = location.protocol === 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  if (!('serviceWorker' in navigator) || !okContext) return;
  let reloading = false;
  // Solo recarga al ACTUALIZAR (ya había un service worker controlando la página).
  // En la primera visita no hace falta: evita una recarga completa innecesaria.
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (reloading || !hadController) return; reloading = true; location.reload(); });
  navigator.serviceWorker.register('sw.js').then(reg => {
    const offer = worker => toast('Hay una versión nueva de Leonida Hub.', { title: 'Actualización disponible', icon: '✨', duration: 0, action: { label: 'Actualizar ahora', onClick: () => worker.postMessage({ type: 'SKIP_WAITING' }) } });
    if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w && w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); });
    });
    // Busca actualizaciones cada hora y al volver a la pestaña: la app instalada no se queda en una versión antigua
    setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(err => console.warn('Service Worker no registrado:', err));
}

/* ---------------- Arranque ---------------- */
async function boot() {
  applySettings();
  buildNav();
  wireGlobalActions();
  registerSW();
  // 4.0: la pantalla de carga se quita en cuanto hay datos; la intro animada solo sale la primera vez.
  const splash = document.getElementById('splash');
  const hideSplash = () => { if (splash.isConnected) { splash.classList.add('gone'); splash.remove(); } };
  import('./intro.js').then(m => { if (m.shouldPlayIntro()) { hideSplash(); m.playIntro(); } }).catch(() => {});

  try {
    await loadAll();
  } catch (e) {
    console.error(e);
    const offline = !navigator.onLine;
    document.getElementById('main').innerHTML = `<div class="empty"><h1>No se pudieron cargar los datos</h1>
      <p>${offline ? 'Estás sin conexión y los datos aún no se han guardado para uso offline.' : esc(e.message)}</p>
      <p class="small">Si has abierto el archivo directamente (file://), arranca un servidor local: consulta el README.</p>
      <button class="btn btn-primary" type="button" id="retryBoot">Reintentar</button></div>`;
    document.getElementById('retryBoot').addEventListener('click', () => location.reload());
    hideSplash();
    return;
  }
  document.getElementById('footerDate').textContent = fmtDate(DB.meta.dataCutoff, { day: 'numeric', month: 'numeric', year: 'numeric' });
  buildIndex();
  initSearch();
  initAchievements();
  checkAchievements({ silent: false });
  initNotify();
  on('profile', () => { checkReminders(); updateBell(); });
  updateProfileChip();
  applySettings();
  await start();
  hideSplash();
}

boot();
