/**
 * updates.js — Centro de actualizaciones.
 * Separa las versiones de ESTA WEB (lista de abajo, mantenida a mano junto al
 * CHANGELOG.md) de las noticias del VIDEOJUEGO (data/news.json, tipos distintos de «web»).
 */
import { DB } from './data.js';
import { esc, fmtDate, tags, richText } from './ui.js';
import { saveSettings } from './storage.js';

export const WEB_VERSIONS = [
  { v: '12.0.4', name: 'December 27 Edition', date: '2026-12-17',
    added: ['Noticias: GTA VI en la preselección de los BAFTA Games Awards 2027 y el álbum «Vice City Dreamin\'» de marzo de 2027, cada una con su fuente', 'Biblioteca: la enciclopedia 12.0 recoge las mismas dos novedades'] },
  { v: '12.0.3', name: 'December 27 Edition', date: '2026-12-17',
    fixed: ['Seguridad: el mapa, los gráficos y la sincronización en la nube cargan sus bibliotecas externas (Leaflet, Chart.js y Supabase) con comprobación de integridad; si el archivo del CDN cambiara, el navegador no lo ejecutaría'] },
  { v: '12.0.2', name: 'December 27 Edition', date: '2026-12-17',
    fixed: ['Seguridad: al importar una copia de seguridad se validan los identificadores de las partidas; un archivo manipulado ya no puede insertar contenido en la página', 'Accesibilidad: con el contraste alto de Windows, los campos de formulario muestran el contorno de foco', 'Enciclopedia (PDF): la etiqueta «[DOCUMENTADO POR LA COMUNIDAD]» de la tabla del capítulo 17 ya no sale partida'] },
  { v: '12.0.1', name: 'December 27 Edition', date: '2026-12-16',
    fixed: ['Accesibilidad: en el móvil, los enlaces de la actividad reciente (Inicio y Perfil y logros) tienen un tamaño táctil de al menos 24 px'] },
  { v: '12.0.0', name: 'December 27 Edition', date: '2026-12-15',
    added: ['Biblioteca (PDF): descarga de GTA VI — The Living Encyclopedia 12.0, índice de sus 115 capítulos con buscador, cada capítulo abre su página del PDF y versión para leer en pantalla', 'Datos de vehículos, personajes y fuentes completados desde la enciclopedia (solo campos que estaban vacíos)'],
    fixed: ['Accesibilidad: contraste suficiente en etiquetas, botones activos, medallas, avisos de spoilers y números del mapa', 'Casillas y campos con un tamaño táctil de al menos 24 px', 'Ilustraciones de vehículos y armas sin identificadores repetidos', 'Dirección de la web actualizada (leonida-web-gta6.vercel.app) en todas las páginas, el sitemap y robots.txt', 'Misiones con los datos de la enciclopedia: «Don Gone» y «The End of the Road» ya tienen nombre, y «Sunset» y «Starting From Zero» son dos misiones, y «Twist Wrist, Smash, Grab» es una sola (94 en total). Tu progreso se conserva'] },
  { v: '4.0.0', name: 'Ultimate Experience', date: '2026-12-08',
    added: ['Intro de bienvenida opcional (solo la primera vez, se puede saltar y respeta «reducir movimiento»)', 'Menú reorganizado: Explorar, Enciclopedia, Historia, Progreso, Entretenimiento y Proyecto, con accesos favoritos', 'Atlas de fauna con diario de avistamientos', 'Visit Leonida: pasaporte de sellos e itinerarios', 'Radio Leonida: emisoras, favoritas y listas', 'Decisiones y finales: registro personal de factores', 'Snapmatic: galería con álbumes, etiquetas y postales', 'Centro de actualizaciones', 'Página sin conexión propia'],
    fixed: ['Las cartas de fauna ya no dependen solo del minijuego: también se consiguen al registrar un avistamiento'],
    visual: ['Temas renombrados según la nueva guía: Neon Night, Ocean Blue, Classic Vice City, Black Edition y Tropical Day'] },
  { v: '3.0.0', name: 'Next Generation', date: '2026-12-08',
    added: ['Temas y modo automático', 'Niveles 1–100, rangos y prestigio', 'Cartas, retos, comparador universal, tablero, Leonida Times, estadísticas, minijuegos, imprimibles y avisos', 'Cuenta opcional con Supabase (inactiva sin configurar)', '210 fichas estáticas para buscadores'],
    fixed: ['Recarga innecesaria del Service Worker', 'Salto de diseño (CLS) del pie', 'Accesibilidad: spoilers, barras y nombres accesibles'] },
  { v: '2.0.0', name: '', date: '2026-12-08', added: ['Mapa sobre imagen, museo, quiz ampliado, garaje, customs, teléfono, diario, planificador y editor de datos'] },
  { v: '1.0.0', name: '', date: '2026-12-08', added: ['Primera versión pública'] }
];
const EXPERIMENTAL = ['Cuentas y sincronización (requiere configurar Supabase)', 'Notificaciones del sistema (solo con la web abierta)', 'Modo compañero con pantalla siempre encendida (depende del navegador)'];
const NEXT = ['Reducir el tiempo de bloqueo en escritorio (TBT)', 'Búsqueda por identificador permanente y resultados con miniatura', 'Capas nuevas del mapa cuando haya datos fiables', 'Comunidad: solo si hay servidor, moderación y política de privacidad'];

export function renderUpdates(view) {
  const game = (DB.news || []).filter(n => n.type !== 'web').slice(0, 12);
  const list = (title, arr) => arr && arr.length ? `<h4 class="mb-0 mt-1">${title}</h4><ul class="small">${arr.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
  view.innerHTML = `
  <div class="page-head"><div><div class="eyebrow">Proyecto</div><h1>Centro de actualizaciones</h1>
    <p>Versión actual de la web: <strong>${esc(DB.meta?.webVersion || WEB_VERSIONS[0].v)}</strong> · datos revisados hasta el ${fmtDate(DB.meta?.dataCutoff)}. Las versiones de la web no tienen relación con los parches del juego.</p></div>
    <button class="btn" type="button" id="uIntro">▶ Ver la intro otra vez</button></div>
  <div class="grid grid-2-1">
    <section class="stack" aria-labelledby="uWeb"><h2 id="uWeb">🌐 Versiones de Leonida Hub</h2>
      ${WEB_VERSIONS.map((r, i) => `<article class="card"><div class="row-between"><h3 class="mb-0">${esc(r.v)}${r.name ? ' · ' + esc(r.name) : ''}</h3>${i === 0 ? '<span class="official-badge">Actual</span>' : ''}</div>
        <time class="tiny muted">${fmtDate(r.date)}</time>${list('Nuevo', r.added)}${list('Corregido', r.fixed)}${list('Cambios visuales', r.visual)}</article>`).join('')}
    </section>
    <div class="stack">
      <section class="card" aria-labelledby="uGame"><h2 id="uGame">🎮 Noticias del juego</h2>
        <ul class="list-plain">${game.map(n => `<li><strong>${esc(n.title)}</strong> <time class="tiny muted">${fmtDate(n.date)}</time><p class="small mb-0">${richText(n.summary || '')}</p>${tags(n.tags)}</li>`).join('') || '<li class="small muted">No hay noticias del juego registradas.</li>'}</ul>
        <a class="btn btn-sm mt-1" href="#/noticias">Archivo completo</a></section>
      <section class="card"><h2>🧪 Funciones experimentales</h2><ul class="small">${EXPERIMENTAL.map(x => `<li>${esc(x)}</li>`).join('')}</ul></section>
      <section class="card"><h2>🗺 Próximas mejoras</h2><ul class="small">${NEXT.map(x => `<li>${esc(x)}</li>`).join('')}</ul><p class="tiny muted mb-0">Son intenciones, no fechas comprometidas.</p></section>
    </div>
  </div>`;
  view.querySelector('#uIntro').addEventListener('click', () => { saveSettings({ seenIntro: false }); import('./intro.js').then(m => m.playIntro(true)); });
}
