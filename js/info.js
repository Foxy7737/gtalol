/**
 * info.js — Secciones informativas: controles, noticias, guía general y
 * fuentes/metodología. Todo procede de data/guide.json, data/news.json y
 * data/sources.json, con sus etiquetas de fiabilidad.
 */
import { DB } from './data.js';
import { settings } from './storage.js';
import { esc, fmtDate, tags, tag, richText, sourceLinks, TAG_INFO, tabBar, wireTabs, spoiler } from './ui.js';

/* ================= Controles ================= */
/** Mando genérico original con 6 zonas numeradas (no reproduce ningún mando oficial). */
function padSVG() {
  const zones = [[150, 205, 1], [335, 250, 2], [120, 70, 3], [380, 70, 4], [165, 270, 5], [380, 170, 6]];
  return `<svg class="pad-svg" viewBox="0 0 500 360" role="img" aria-label="Esquema de mando genérico con seis zonas numeradas">
    <defs><linearGradient id="padg" x1="0" x2="1"><stop offset="0" stop-color="#8b3dff"/><stop offset="1" stop-color="#ff2e88"/></linearGradient></defs>
    <rect x="95" y="52" width="90" height="26" rx="12" fill="#2a1a45" stroke="#ffffff33"/><rect x="315" y="52" width="90" height="26" rx="12" fill="#2a1a45" stroke="#ffffff33"/>
    <path d="M110 90 Q250 60 390 90 Q470 110 480 230 Q488 320 420 330 Q370 335 340 280 L160 280 Q130 335 80 330 Q12 320 20 230 Q30 110 110 90 Z" fill="url(#padg)" opacity=".9" stroke="#ffffff55" stroke-width="2"/>
    <circle cx="150" cy="170" r="30" fill="#140b26" stroke="#19e6d4" stroke-width="3"/><circle cx="335" cy="230" r="30" fill="#140b26" stroke="#19e6d4" stroke-width="3"/>
    <g fill="#140b26" stroke="#ffffff55"><rect x="155" y="215" width="22" height="64" rx="4" transform="translate(-10 -10)"/><rect x="134" y="236" width="64" height="22" rx="4" transform="translate(-10 -10)"/></g>
    <g fill="#140b26" stroke="#ffd23f" stroke-width="2"><circle cx="380" cy="130" r="14"/><circle cx="410" cy="160" r="14"/><circle cx="350" cy="160" r="14"/><circle cx="380" cy="190" r="14"/></g>
    ${zones.map(([x, y, n]) => `<g class="pad-zone" data-zone="${n}" tabindex="0" role="button" aria-label="Zona ${n}"><circle class="zone-badge" cx="${x}" cy="${y}" r="15" fill="#0b0614" stroke="#fff" stroke-width="2"/><text x="${x}" y="${y + 5}" text-anchor="middle" fill="#fff" font-weight="800" font-size="14">${n}</text></g>`).join('')}
  </svg>`;
}

export function renderControls(view) {
  const c = DB.guide.controls; const g = DB.guide;
  let plat = settings.platform === 'xbox' ? 2 : 1;
  view.innerHTML = `
  <div class="page-head"><div><div class="eyebrow">Ayuda</div><h1>Controles y ajustes</h1>
  <p>${richText(c.note)}</p></div>
  <div class="chips" role="group" aria-label="Plataforma"><button class="chip" data-pl="1" aria-pressed="${plat === 1}">PlayStation</button><button class="chip" data-pl="2" aria-pressed="${plat === 2}">Xbox</button></div></div>
  ${tabBar(['Mando', 'Accesibilidad', 'Rendimiento', 'Problemas conocidos'], 'Apartados de controles')}
  <div data-panel="0">
    <div class="grid grid-2">
      <div class="card">${padSVG()}<p class="tiny muted mt-1">Ilustración genérica original. Pulsa un número.</p><div id="zoneInfo" class="callout info mt-1"><span class="callout-ico">🎮</span><p>Selecciona una zona del mando.</p></div></div>
      <div class="card"><h2>Zonas</h2><ol>${c.zones.map(z => `<li><strong>${esc(z.zone)}:</strong> ${esc(z.fn)}</li>`).join('')}</ol>
        <div class="callout warn mt-2"><span class="callout-ico">⚠</span><p>${richText(c.unconfirmed)}</p></div></div>
    </div>
    ${tabBar(c.groups.map(gr => esc(gr.name)), 'Grupos de controles').replace(/data-tab=/g, 'data-gtab=')}
    <div id="ctable"></div>
  </div>
  <div data-panel="1" hidden><div class="card"><h2>Accesibilidad</h2><ul>${g.accessibility.map(t => `<li>${richText(t)}</li>`).join('')}</ul></div></div>
  <div data-panel="2" hidden><div class="card"><h2>Rendimiento por consola</h2><div class="table-wrap"><table><thead><tr><th>Consola</th><th>Resolución</th><th>Notas</th></tr></thead><tbody>
    ${g.performance.map(p => `<tr><td><strong>${esc(p.console)}</strong></td><td>${esc(p.res)}</td><td>${richText(p.notes)}</td></tr>`).join('')}</tbody></table></div>
    <p class="tiny muted mt-1">Datos de análisis técnicos ${tags(['RESEÑAS'])}. No hay versión de PC.</p></div></div>
  <div data-panel="3" hidden><div class="card"><h2>Errores conocidos y soluciones</h2><div class="table-wrap"><table><thead><tr><th>Problema</th><th>Solución</th><th>Estado</th></tr></thead><tbody>
    ${g.troubleshooting.map(t => `<tr><td><strong>${esc(t.problem)}</strong></td><td>${esc(t.fix)}</td><td>${esc(t.status || '')} ${t.tag ? tag(t.tag) : ''}</td></tr>`).join('')}</tbody></table></div></div></div>`;
  wireTabs(view);

  let group = 0;
  const drawTable = () => {
    const gr = c.groups[group];
    view.querySelector('#ctable').innerHTML = `<div class="table-wrap"><table><thead><tr><th>Acción</th><th>${plat === 1 ? 'PlayStation' : 'Xbox'}</th></tr></thead><tbody>
      ${gr.rows.map(r => `<tr><td>${esc(r[0])}</td><td><strong>${esc(r[plat])}</strong></td></tr>`).join('')}</tbody></table></div>`;
  };
  drawTable();
  view.querySelectorAll('[data-gtab]').forEach(b => b.addEventListener('click', () => {
    group = Number(b.dataset.gtab); view.querySelectorAll('[data-gtab]').forEach(x => x.setAttribute('aria-selected', String(x === b))); drawTable();
  }));
  view.querySelectorAll('[data-pl]').forEach(b => b.addEventListener('click', () => {
    plat = Number(b.dataset.pl); view.querySelectorAll('[data-pl]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); drawTable();
  }));
  const zoneInfo = view.querySelector('#zoneInfo');
  const pick = n => {
    const z = c.zones.find(x => x.n === n);
    view.querySelectorAll('.pad-zone').forEach(el => el.classList.toggle('sel', Number(el.dataset.zone) === n));
    zoneInfo.innerHTML = `<span class="callout-ico">${n}</span><p><strong>${esc(z.zone)}</strong><br>${esc(z.fn)}</p>`;
  };
  view.querySelectorAll('.pad-zone').forEach(el => {
    el.addEventListener('click', () => pick(Number(el.dataset.zone)));
    el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(Number(el.dataset.zone)); } });
  });
}

/* ================= Noticias ================= */
export const NEWS_TYPES = { oficial: 'Noticias oficiales', comunicado: 'Comunicados', parche: 'Parches y actualizaciones', rendimiento: 'Rendimiento', plataformas: 'Plataformas', pc: 'Versión PC', online: 'GTA Online', novedad: 'Novedades', web: 'Cambios de la web' };

export function newsItem(n) {
  const dt = new Date(n.date + 'T12:00:00');
  const body = `<h3 class="mt-1 mb-0">${esc(n.title)}</h3><p class="small mb-1">${richText(n.summary)}</p>`;
  return `<article class="card card-tight news-item"><div class="news-date">${dt.getDate()}<small>${dt.toLocaleDateString('es-ES', { month: 'short' })}</small></div>
    <div style="min-width:0"><span class="badge">${NEWS_TYPES[n.type] || esc(n.type)}</span> <span class="tiny muted">${fmtDate(n.date)}</span> ${tags(n.tags)}
    ${spoiler(n.spoiler || 0, body, 'Noticia con spoiler')}${n.sources && n.sources.length ? sourceLinks(n.sources) : ''}</div></article>`;
}

export function renderNews(view) {
  const list = [...DB.news].sort((a, b) => b.date.localeCompare(a.date));
  const st = { type: '', tag: '', q: '' };
  const usedTypes = Object.keys(NEWS_TYPES);
  view.innerHTML = `
  <div class="page-head"><div><div class="eyebrow">Actualidad</div><h1>Leonida News</h1>
  <p>Noticias recopiladas hasta el ${fmtDate(DB.meta.dataCutoff)}, con fecha, fuente original y etiqueta de fiabilidad. <strong>No hay conexión en tiempo real</strong> con fuentes externas: las noticias se añaden a mano desde el <a href="#/admin">editor local</a> (conjunto «news») y se publican con cada versión. No se generan noticias automáticamente.</p></div></div>
  <div class="toolbar"><label class="sr-only" for="nq">Buscar noticia</label><input id="nq" type="search" placeholder="Buscar en las noticias…">
    <label class="sr-only" for="ntag">Fiabilidad</label><select id="ntag"><option value="">Cualquier fiabilidad</option>${['OFICIAL', 'RESEÑAS', 'COMUNIDAD', 'SIN CONFIRMAR'].map(t => `<option>${t}</option>`).join('')}</select></div>
  <div class="chips mb-2" role="group" aria-label="Tipo de noticia">${['', ...usedTypes].map(t => `<button class="chip" data-nt="${t}" aria-pressed="${t === ''}">${t ? NEWS_TYPES[t] : 'Todas'} <span class="tiny muted">${t ? list.filter(n => n.type === t).length : list.length}</span></button>`).join('')}</div>
  <div id="nlist"></div>`;
  const draw = () => {
    const q = st.q.toLowerCase();
    const items = list.filter(n => (!st.type || n.type === st.type) && (!st.tag || (n.tags || []).includes(st.tag)) && (!q || `${n.title} ${n.summary}`.toLowerCase().includes(q)));
    // Historial agrupado por mes
    const groups = {};
    items.forEach(n => { const k = n.date.slice(0, 7); (groups[k] ||= []).push(n); });
    view.querySelector('#nlist').innerHTML = items.length ? Object.entries(groups).map(([k, arr]) => `<h2 class="section-title mt-2">${new Date(k + '-15').toLocaleDateString('es-ES', { month: 'long', year: 'numeric' })} <span class="badge">${arr.length}</span></h2><div class="stack">${arr.map(newsItem).join('')}</div>`).join('') : '<div class="empty">No hay noticias con estos filtros. Las categorías sin noticias se irán llenando cuando haya información contrastada.</div>';
  };
  draw();
  view.querySelector('#nq').addEventListener('input', e => { st.q = e.target.value; draw(); });
  view.querySelector('#ntag').addEventListener('change', e => { st.tag = e.target.value; draw(); });
  view.querySelectorAll('[data-nt]').forEach(b => b.addEventListener('click', () => { st.type = b.dataset.nt; view.querySelectorAll('[data-nt]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); draw(); }));
}

/* ================= Privacidad ================= */
export function renderPrivacy(view) {
  view.innerHTML = `
  <div class="page-head"><div><div class="eyebrow">Transparencia</div><h1>Privacidad y datos</h1>
  <p>Resumen claro de qué datos usa Leonida Hub y dónde se guardan.</p></div></div>
  <div class="grid grid-2">
    <div class="card"><h2>Qué se guarda</h2><ul>
      <li><strong>Tu progreso, partidas, notas, diario, garaje y ajustes</strong>: en LocalStorage de tu navegador.</li>
      <li><strong>Fotos que añades</strong> (garaje, diario, galería): en IndexedDB de tu navegador, redimensionadas y sin metadatos.</li>
      <li><strong>Ediciones del editor local</strong>: en IndexedDB, solo en tu navegador.</li>
      <li><strong>Avisos y recordatorios</strong>: en LocalStorage. Las notificaciones del sistema solo se usan si las activas y el navegador da permiso.</li>
      <li><strong>Cuenta en la nube (opcional)</strong>: solo existe si el administrador configura Supabase y tú inicias sesión. Se guarda tu correo (para el enlace de acceso) y la copia que subas a mano; nunca una contraseña. Puedes borrarla desde «Cuenta y sincronización».</li></ul>
      <p class="small">Nada de esto se envía a ningún servidor. Leonida Hub <strong>no tiene cuentas, ni registro, ni analítica, ni cookies de seguimiento</strong>.</p></div>
    <div class="card"><h2>Qué se descarga de fuera</h2><ul>
      <li>Chart.js y Leaflet desde <strong>cdn.jsdelivr.net</strong> (solo al abrir gráficos o el mapa). jsDelivr recibe tu IP como cualquier servidor web.</li>
      <li>El alojamiento (Vercel) registra peticiones técnicas como cualquier servidor web.</li></ul>
      <p class="small">Los enlaces a fuentes externas abren otras webs con sus propias políticas.</p></div>
    <div class="card"><h2>Tus derechos y controles</h2><ul>
      <li><strong>Exportar</strong>: Herramientas → Copia de seguridad, o Partidas → Exportar.</li>
      <li><strong>Borrar</strong>: Herramientas → Copia de seguridad → «Borrar todo», o los datos del sitio en tu navegador.</li>
      <li><strong>Compartir</strong> es siempre voluntario: las tarjetas y enlaces que generes solo contienen lo que ves en la vista previa.</li></ul></div>
    <div class="card"><h2>Cuentas y sincronización</h2>
      <p class="small">La web funciona sin registro. La sincronización entre dispositivos con cuentas (p. ej., Supabase) <strong>no está activada</strong>: requiere crear un proyecto externo con sus claves. Mientras tanto, usa exportar/importar para pasar tu progreso a otro dispositivo. Si se activa en el futuro, el perfil será privado por defecto y podrás migrar tu progreso local sin perderlo.</p>
      <p class="tiny muted mb-0">Web de fans no oficial, sin relación con Rockstar Games ni Take-Two Interactive.</p></div>
  </div>`;
}

/* ================= Guía general ================= */
const table = (head, rows) => `<div class="table-wrap"><table>${head ? `<thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead>` : ''}<tbody>${rows.map(r => `<tr>${r.map((c, i) => i === 0 ? `<td><strong>${richText(c)}</strong></td>` : `<td>${richText(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

export function renderGuide(view) {
  const g = DB.guide;
  view.innerHTML = `
  <div class="page-head"><div><div class="eyebrow">Guía</div><h1>Guía de Leonida</h1>
  <p>Todo lo esencial para empezar y avanzar sin perder nada, basado en la guía de coleccionista y sus fuentes.</p></div></div>
  ${tabBar(['Empezar', 'Sistemas', 'Actividades y mundo', 'Consejos', 'Preguntas', 'Referencia'], 'Apartados de la guía')}

  <div data-panel="0">
    <div class="grid grid-2">
      <div class="card"><h2>El juego</h2>${table(null, g.gameInfo.map(i => [i.k, i.v + (i.tag ? ` [${i.tag}]` : '')]))}</div>
      <div class="card"><h2>Ediciones</h2>${table(['', 'Estándar', 'Ultimate'], g.editions.rows)}<p class="small mt-1">${richText(g.editions.note)}</p></div>
    </div>
    <h2 class="mt-3">Diez consejos rápidos</h2>
    <div class="grid grid-auto">${g.quickTips.map((t, i) => `<div class="card card-tight"><div class="eyebrow">${i + 1}</div><h3 class="mb-1">${esc(t.t)}</h3><p class="small mb-0">${richText(t.d)}</p></div>`).join('')}</div>
    <div class="grid grid-2 mt-3">
      <div class="card"><h2>Primeras horas</h2><ol>${g.firstHours.map(t => `<li>${richText(t)}</li>`).join('')}</ol></div>
      <div class="card"><h2>Ruta recomendada</h2>${spoiler(1, table(['Horas', 'Dónde', 'Qué hacer', 'Objetivo'], g.route.map(r => [r.h, r.where, r.what, r.goal])), 'Ruta por capítulos')}</div>
    </div>
  </div>

  <div data-panel="1" hidden>
    <div class="grid grid-auto">${g.systems.map(s => `<div class="card card-tight"><h3>${esc(s.t)}</h3><p class="small mb-0">${richText(s.d)}</p></div>`).join('')}</div>
    <div class="grid grid-2 mt-3">
      <div class="card"><h2>Heat (búsqueda)</h2>${table(['Qué te delata', 'Cómo evitarlo'], g.heat.map(h => [h.clue, h.fix]))}<ul class="mt-1 small">${g.heatNotes.map(t => `<li>${richText(t)}</li>`).join('')}</ul></div>
      <div class="card"><h2>Perfiles de jugador</h2>${table(null, g.profiles.map(p => [p.lvl, p.d]))}
        <h3 class="mt-2">Relación de pareja</h3><p class="small">${richText(g.relationship.levels)}</p></div>
    </div>
  </div>

  <div data-panel="2" hidden>
    <div class="card"><h2>Actividades</h2>${table(['Actividad', 'Qué hay', 'Qué da'], g.activities.map(a => [a.a, a.what, a.gives]))}</div>
    <div class="grid grid-2 mt-2">
      <div class="card"><h2>Fauna</h2><p>${richText(g.animals.intro)}</p>${table(['Registro', 'Entradas'], g.animals.registry.map(r => [r.c, String(r.n)]))}
        <ul class="small mt-1">${g.animals.examples.map(x => `<li><strong>${esc(x.t)}:</strong> ${esc(x.s)}</li>`).join('')}</ul><h3>Consejos</h3><ul class="small">${g.animals.tips.map(t => `<li>${richText(t)}</li>`).join('')}</ul></div>
      <div class="card"><h2>El mundo</h2><ul>${g.world.map(t => `<li>${richText(t)}</li>`).join('')}</ul>
        <h3>Servicios</h3>${table(['Servicio', 'Cuántos', 'Para qué'], g.services.map(s => [s.s, s.n == null ? 'Pendiente de verificar' : String(s.n), s.for]))}</div>
    </div>
    <div class="card mt-2"><h2>Emisoras de radio</h2><div class="grid grid-auto-sm">${g.radio.map(([n, dsc]) => `<div><strong>📻 ${esc(n)}</strong><div class="tiny muted">${esc(dsc)}</div></div>`).join('')}</div></div>
  </div>

  <div data-panel="3" hidden>
    <div class="grid grid-2">
      <div class="card"><h2>30 consejos</h2><ol>${g.tips30.map(t => `<li>${richText(t)}</li>`).join('')}</ol></div>
      <div class="stack">
        <div class="card"><h2>Errores típicos</h2>${table(['Error', 'Solución'], g.errors.map(e => [e.e, e.fix]))}</div>
        <div class="card"><h2>Mitos</h2>${table(['Mito', 'Realidad'], g.myths.map(m => [m.m, m.r + (m.tag ? ` [${m.tag}]` : '')]))}</div>
      </div>
    </div>
  </div>

  <div data-panel="4" hidden>
    <div class="grid grid-2">
      <div class="card"><h2>Preguntas frecuentes</h2>${g.faq.map(f => `<details class="acc"><summary>${esc(f.q)}</summary><div class="acc-body">${richText(f.a)}</div></details>`).join('')}</div>
      <div class="stack">
        <div class="card"><h2>Lo que aún no se sabe</h2>${table(['Pregunta', 'Estado'], g.unknowns.map(u => [u.q, u.s + (u.tag ? ` [${u.tag}]` : '')]))}</div>
        <div class="card"><h2>Trucos</h2><ul class="small">${g.cheats.rules.map(t => `<li>${richText(t)}</li>`).join('')}</ul>${spoiler(1, table(['Truco', 'Cómo se consigue'], g.cheats.list.map(c => [c.cheat, c.how])), 'Lista de trucos')}</div>
      </div>
    </div>
  </div>

  <div data-panel="5" hidden>
    <div class="card"><h2>GTA V frente a GTA VI</h2>${table(['Aspecto', 'GTA V', 'GTA VI'], g.comparison)}</div>
    <div class="grid grid-2 mt-2">
      <div class="card"><h2>Glosario</h2>${table(null, g.glossary)}</div>
      <div class="stack"><div class="card"><h2>Vice City en la saga</h2>${table(['Juego', 'Año', 'Escenario'], g.gtaHistory)}</div>
        <div class="card"><h2>Marcas y empresas</h2>${Object.entries(g.brands).map(([k, v]) => `<details class="acc"><summary>${esc(k)} <span class="badge">${v.length}</span></summary><div class="acc-body"><ul class="small">${v.map(x => `<li>${richText(x)}</li>`).join('')}</ul></div></details>`).join('')}</div></div>
    </div>
  </div>`;
  wireTabs(view);
}

/* ================= Fuentes y metodología ================= */
export function renderSources(view) {
  const TYPE = { OF: 'Oficial', ME: 'Medio especializado', CO: 'Comunidad' };
  view.innerHTML = `
  <div class="page-head"><div><div class="eyebrow">Transparencia</div><h1>Fuentes y metodología</h1>
  <p>${esc(DB.meta.disclaimer)}</p></div></div>
  <div class="grid grid-2">
    <div class="card"><h2>Cómo trabajamos</h2>
      <ul><li>Base: <strong>${esc(DB.meta.baseGuide)}</strong>, con datos recopilados hasta el ${fmtDate(DB.meta.dataCutoff)}.</li>
      <li>No inventamos misiones, estadísticas, precios, personajes, vehículos, armas, coordenadas ni fechas.</li>
      <li>Si un dato no está verificado, lo verás como <span class="pending">Pendiente de verificar</span>.</li>
      <li>El mapa es un esquema propio: las posiciones son orientativas dentro de cada condado.</li>
      <li>Ilustraciones originales. No usamos capturas ni arte oficial.</li>
      <li>Puedes corregir datos en tu copia con el <a href="#/admin">editor local</a>.</li></ul></div>
    <div class="card"><h2>Etiquetas de fiabilidad</h2><div class="stack">${Object.entries(TAG_INFO).map(([k, v]) => `<div>${tag(k)} <span class="small">${esc(v)}</span></div>`).join('')}</div></div>
  </div>
  <div class="card mt-2"><h2>Datos pendientes de verificar</h2><ul>${DB.guide.pending.map(t => `<li>${richText(t)}</li>`).join('')}</ul></div>
  <div class="card mt-2"><h2>Bibliografía</h2><div class="table-wrap"><table><thead><tr><th>#</th><th>Fuente</th><th>Tipo</th><th>Fecha</th></tr></thead><tbody>
    ${DB.sources.map(s => `<tr id="src-${esc(s.id)}"><td>${esc(s.id)}</td><td>${s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.name)}</a>` : esc(s.name)}</td><td>${TYPE[s.type] || esc(s.type || '')}</td><td>${s.date ? fmtDate(s.date) : '<span class="muted">—</span>'}</td></tr>`).join('')}</tbody></table></div></div>`;
}
