/**
 * phone.js — Teléfono virtual de Leonida Hub.
 * Una interfaz alternativa para llegar a las herramientas de la web, con
 * pantalla de bloqueo, fondos personalizables y apps propias. No es una copia
 * del teléfono del juego y no reproduce música (la radio solo muestra emisoras).
 */
import { DB } from './data.js';
import { P, commit, settings, saveSettings, putPhoto, allPhotos, deletePhoto } from './storage.js';
import { esc, isHidden, fmtDate, fmtNum, pickImage, uid, toast, bar, animateBars, currentChapter } from './ui.js';
import { computeProgress } from './progress.js';
import { levelInfo } from './achievements.js';

const APPS = [
  { id: 'maps', name: 'Maps', icon: '🗺', bg: 'linear-gradient(135deg,#19e6d4,#2f7bff)', go: '#/mapa' },
  { id: 'news', name: 'News', icon: '📰', bg: 'linear-gradient(135deg,#ff2e88,#ff8a3d)' },
  { id: 'garage', name: 'Garage', icon: '🏁', bg: 'linear-gradient(135deg,#8b3dff,#ff2e88)' },
  { id: 'contacts', name: 'Contactos', icon: '👥', bg: 'linear-gradient(135deg,#3ddc84,#19e6d4)' },
  { id: 'camera', name: 'Galería', icon: '📷', bg: 'linear-gradient(135deg,#444,#111)' },
  { id: 'notes', name: 'Notas', icon: '🗒', bg: 'linear-gradient(135deg,#ffd23f,#ff8a3d)' },
  { id: 'calc', name: 'Calculadora', icon: '🧮', bg: 'linear-gradient(135deg,#ff8a3d,#d4202c)' },
  { id: 'trophies', name: 'Trofeos', icon: '🏆', bg: 'linear-gradient(135deg,#ffd23f,#c08a00)' },
  { id: 'stats', name: 'Estadísticas', icon: '📊', bg: 'linear-gradient(135deg,#6bb8ff,#8b3dff)' },
  { id: 'radio', name: 'Radio', icon: '📻', bg: 'linear-gradient(135deg,#ff6b8a,#8b3dff)' },
  { id: 'missions', name: 'Misiones', icon: '🎬', bg: 'linear-gradient(135deg,#ff2e88,#8b3dff)' },
  { id: 'ai', name: 'Asistente', icon: '🤖', bg: 'linear-gradient(135deg,#19e6d4,#8b3dff)', go: '#/asistente' },
  { id: 'challenges', name: 'Retos', icon: '🎯', bg: 'linear-gradient(135deg,#ff8a3d,#ffd23f)', go: '#/retos' },
  { id: 'cards', name: 'Cartas', icon: '🃏', bg: 'linear-gradient(135deg,#8b3dff,#19e6d4)', go: '#/cartas' },
  { id: 'times', name: 'Times', icon: '🗞', bg: 'linear-gradient(135deg,#f6f1e7,#b8ab94)', go: '#/times' },
  { id: 'games', name: 'Juegos', icon: '🕹', bg: 'linear-gradient(135deg,#3ddc84,#2f7bff)', go: '#/minijuegos' },
  { id: 'companion', name: 'Compañero', icon: '🎮', bg: 'linear-gradient(135deg,#111,#ff2e88)', go: '#/companero' },
  { id: 'alerts', name: 'Avisos', icon: '🔔', bg: 'linear-gradient(135deg,#ff4d5e,#ff8a3d)', go: '#/avisos' },
  { id: 'board', name: 'Tablero', icon: '🧷', bg: 'linear-gradient(135deg,#7a4b2a,#3b2a1c)', go: '#/investigacion' },
  { id: 'snapmatic', name: 'Snapmatic', icon: '🖼', bg: 'linear-gradient(135deg,#FF3CAC,#FF8A45)', go: '#/snapmatic' },
  { id: 'fauna', name: 'Fauna', icon: '🐾', bg: 'linear-gradient(135deg,#3ddc84,#0b6b3a)', go: '#/fauna' },
  { id: 'visit', name: 'Visit Leonida', icon: '🏖', bg: 'linear-gradient(135deg,#00E5FF,#FFD166)', go: '#/visita' },
  { id: 'bank', name: 'Economía', icon: '🏦', bg: 'linear-gradient(135deg,#FFD166,#3ddc84)', go: '#/economia' },
  { id: 'calendar', name: 'Calendario', icon: '📅', bg: 'linear-gradient(135deg,#f5f5f7,#ff4d5e)', go: '#/sesion' },
  { id: 'collect', name: 'Colecciones', icon: '◆', bg: 'linear-gradient(135deg,#8b3dff,#FFD166)', go: '#/100' },
  { id: 'settings', name: 'Ajustes', icon: '⚙', bg: 'linear-gradient(135deg,#888,#444)' }
];
const WALLS = [['sunset', 'Atardecer'], ['ocean', 'Océano'], ['night', 'Noche'], ['palms', 'Palmeras'], ['amoled', 'Negro']];

let state = { locked: true, app: null };
let clockTimer = null;
let urls = [];
let lastFocus = null;

export function openPhone() {
  const ov = document.getElementById('phoneOverlay');
  lastFocus = document.activeElement;
  state = { locked: true, app: null };
  ov.hidden = false;
  ov.innerHTML = `<div class="phone" role="dialog" aria-modal="true" aria-label="Teléfono de Leonida Hub"><div class="phone-notch" aria-hidden="true"></div>
    <div class="phone-screen" id="phScreen" data-wall="${esc(settings.phoneWallpaper || 'sunset')}"></div></div>`;
  ov.onmousedown = e => { if (e.target === ov) closePhone(); };
  document.addEventListener('keydown', onKey);
  draw();
  clockTimer = setInterval(() => { const t = ov.querySelector('[data-clock]'); if (t) t.textContent = clock(); }, 15000);
}
function onKey(e) {
  if (e.key === 'Escape') { e.stopPropagation(); if (state.app) { state.app = null; draw(); } else closePhone(); }
  if (state.locked && (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowUp') && document.activeElement?.closest('.phone-lock')) { e.preventDefault(); unlock(); }
}
export function closePhone() {
  const ov = document.getElementById('phoneOverlay');
  const ph = ov.querySelector('.phone');
  document.removeEventListener('keydown', onKey);
  clearInterval(clockTimer);
  urls.forEach(u => URL.revokeObjectURL(u)); urls = [];
  const done = () => { ov.hidden = true; ov.innerHTML = ''; if (lastFocus && lastFocus.focus) lastFocus.focus(); };
  if (ph && !document.documentElement.classList.contains('reduce-motion')) { ph.classList.add('closing'); setTimeout(done, 230); } else done();
}
const clock = () => new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
function unlock() { state.locked = false; draw(); }

function draw() {
  const scr = document.getElementById('phScreen'); if (!scr) return;
  scr.dataset.wall = settings.phoneWallpaper || 'sunset';
  const status = `<div class="phone-status"><span data-clock>${clock()}</span><span aria-hidden="true">📶 🔋</span></div>`;
  if (state.locked) {
    const d = new Date();
    scr.innerHTML = `${status}<div class="phone-lock" tabindex="0" role="button" aria-label="Desbloquear el teléfono"><div><time data-clock>${clock()}</time>
      <p>${d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
      <p class="small" style="opacity:.85">Leonida Hub · capítulo ${currentChapter()}</p>
      <p class="hint">Toca o desliza hacia arriba para desbloquear</p><p class="tiny" style="opacity:.7;margin-top:18px">Teléfono de fan de Leonida Hub. No es el teléfono del juego ni está afiliado a Rockstar Games.</p></div></div>`;
    const lock = scr.querySelector('.phone-lock');
    lock.addEventListener('click', unlock);
    let y0 = null;
    lock.addEventListener('pointerdown', e => { y0 = e.clientY; });
    lock.addEventListener('pointerup', e => { if (y0 != null && y0 - e.clientY > 40) unlock(); y0 = null; });
    setTimeout(() => lock.focus(), 50);
    return;
  }
  if (!state.app) {
    scr.innerHTML = `${status}<div class="phone-apps">${APPS.map(a => `<button class="phone-app" type="button" data-app="${a.id}"><span class="ico" style="background:${a.bg}" aria-hidden="true">${a.icon}</span>${a.name}</button>`).join('')}</div>
      <div class="phone-home-bar"><button type="button" data-close aria-label="Cerrar el teléfono"></button></div>`;
    scr.querySelector('.phone-apps').addEventListener('click', e => {
      const b = e.target.closest('[data-app]'); if (!b) return;
      const app = APPS.find(a => a.id === b.dataset.app);
      if (app.go) { closePhone(); location.hash = app.go; return; }
      state.app = app.id; draw();
    });
    scr.querySelector('[data-close]').addEventListener('click', closePhone);
    setTimeout(() => scr.querySelector('.phone-app')?.focus(), 30);
    return;
  }
  const app = APPS.find(a => a.id === state.app);
  scr.innerHTML = `${status}<div class="phone-view"><div class="phone-view-head"><button class="icon-btn" type="button" data-back aria-label="Volver a las apps">‹</button><h3>${app.icon} ${app.name}</h3><button class="icon-btn" type="button" data-close aria-label="Cerrar el teléfono">✕</button></div>
    <div class="phone-view-body" id="phBody"></div></div><div class="phone-home-bar"><button type="button" data-back aria-label="Volver al inicio del teléfono"></button></div>`;
  scr.querySelectorAll('[data-back]').forEach(b => b.addEventListener('click', () => { state.app = null; draw(); }));
  scr.querySelector('[data-close]').addEventListener('click', closePhone);
  const body = scr.querySelector('#phBody');
  APP_VIEWS[state.app](body);
  // Los enlaces internos cierran el teléfono
  body.addEventListener('click', e => { const a = e.target.closest('a[href^="#/"]'); if (a) closePhone(); });
  setTimeout(() => scr.querySelector('[data-back]')?.focus(), 30);
}

const APP_VIEWS = {
  news(b) {
    const list = [...DB.news].sort((x, y) => y.date.localeCompare(x.date)).slice(0, 6);
    b.innerHTML = list.map(n => `<div style="padding:8px 0;border-bottom:1px solid #ffffff22"><div class="tiny" style="opacity:.7">${fmtDate(n.date)}</div>${isHidden(n.spoiler || 0) ? '<em>Noticia con spoiler</em>' : `<strong>${esc(n.title)}</strong>`}</div>`).join('') + '<p class="mt-1"><a href="#/noticias">Abrir Leonida News</a></p>';
  },
  garage(b) {
    const d = P(); const own = DB.vehicles.filter(v => d.vehicles.owned[v.id]);
    b.innerHTML = `<p><strong>${own.length}</strong> vehículos en tu colección.</p><ul>${own.slice(0, 12).map(v => `<li>${esc(isHidden(v.spoiler) ? 'Vehículo con spoiler' : v.name)}</li>`).join('') || '<li>Vacío</li>'}</ul><p><a href="#/garaje">Abrir Leonida Garage</a></p>`;
  },
  contacts(b) {
    const list = DB.characters.filter(c => !['banda', 'organizacion'].includes(c.type));
    b.innerHTML = `<ul style="list-style:none;padding:0;margin:0">${list.map(c => `<li style="padding:8px 0;border-bottom:1px solid #ffffff22">${isHidden(c.spoiler) ? '<em>Contacto con spoiler</em>' : `<a href="#/personajes/${c.id}"><strong>${esc(c.name)}</strong></a><br><span class="tiny" style="opacity:.75">${esc(c.role || '')}</span>`}</li>`).join('')}</ul>`;
  },
  async camera(b) {
    b.innerHTML = `<p class="tiny" style="opacity:.8">Tus capturas del juego y fotos del garaje y del diario. Solo se guardan en este navegador.</p><button class="btn btn-sm" type="button" id="phAdd">＋ Añadir captura</button><div class="gallery-grid mt-1" id="phGal"><div class="skeleton" style="aspect-ratio:1"></div></div>`;
    const drawGal = async () => {
      const all = (await allPhotos()).sort((x, y) => (y.created || '').localeCompare(x.created || ''));
      urls.forEach(u => URL.revokeObjectURL(u)); urls = [];
      const gal = b.querySelector('#phGal'); if (!gal) return;
      gal.innerHTML = all.length ? all.map(p => { const u = URL.createObjectURL(p.blob); urls.push(u); return `<div style="position:relative"><img src="${u}" alt="Captura guardada">${p.owner === 'gallery' ? `<button class="btn btn-xs btn-danger" style="position:absolute;top:2px;right:2px;min-height:24px;padding:0 6px" data-del="${p.id}" aria-label="Borrar captura">✕</button>` : ''}</div>`; }).join('') : '<p class="small">Aún no hay fotos.</p>';
    };
    await drawGal();
    b.querySelector('#phAdd').addEventListener('click', async () => {
      try { const img = await pickImage(); if (!img) return; await putPhoto({ id: uid('ph'), blob: img.blob, owner: 'gallery', created: new Date().toISOString() }); drawGal(); }
      catch (e) { toast(e.message, { type: 'error' }); }
    });
    b.querySelector('#phGal').addEventListener('click', async e => { const x = e.target.closest('[data-del]'); if (x) { await deletePhoto(x.dataset.del); drawGal(); } });
  },
  notes(b) {
    const d = P();
    b.innerHTML = `<label class="sr-only" for="phNotes">Notas</label><textarea id="phNotes" style="width:100%;min-height:360px;background:#fff8d6;color:#222;border-radius:12px;padding:10px;border:0" maxlength="20000">${esc(d.notes || '')}</textarea><p class="tiny" style="opacity:.75">Se guarda solo. Es el mismo bloc que en Herramientas.</p>`;
    let t = null;
    b.querySelector('#phNotes').addEventListener('input', e => { clearTimeout(t); t = setTimeout(() => { d.notes = e.target.value; commit('notes'); }, 400); });
  },
  calc(b) {
    b.innerHTML = `<div class="calc"><output id="cOut" aria-live="polite">0</output>${['C', '±', '%', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '0', ',', '='].map(k => `<button type="button" class="${'÷×−+='.includes(k) ? 'op' : ''} ${k === '0' ? 'wide' : ''}" data-k="${k}">${k}</button>`).join('')}</div>`;
    let cur = '0', acc = null, op = null, fresh = false;
    const out = b.querySelector('#cOut');
    const num = s => Number(s.replace(',', '.'));
    const fmt = n => isFinite(n) ? String(Math.round(n * 1e8) / 1e8).replace('.', ',') : 'Error';
    const calc = (a, o, x) => ({ '+': a + x, '−': a - x, '×': a * x, '÷': x === 0 ? NaN : a / x })[o];
    b.querySelector('.calc').addEventListener('click', e => {
      const k = e.target.closest('[data-k]')?.dataset.k; if (!k) return;
      if (/\d/.test(k)) { cur = (fresh || cur === '0') ? k : (cur + k).slice(0, 14); fresh = false; }
      else if (k === ',') { if (fresh) { cur = '0'; fresh = false; } if (!cur.includes(',')) cur += ','; }
      else if (k === 'C') { cur = '0'; acc = null; op = null; }
      else if (k === '±') cur = fmt(-num(cur));
      else if (k === '%') cur = fmt(num(cur) / 100);
      else if (k === '=') { if (op != null && acc != null) { cur = fmt(calc(acc, op, num(cur))); acc = null; op = null; fresh = true; } }
      else { if (op != null && acc != null && !fresh) cur = fmt(calc(acc, op, num(cur))); acc = num(cur); op = k; fresh = true; }
      out.textContent = cur;
    });
  },
  trophies(b) {
    const d = P(); const got = Object.keys(d.trophies).length;
    b.innerHTML = `<p style="font-size:2rem;margin:0"><strong>${got}</strong> / ${DB.trophies.length}</p><p class="small">trofeos registrados</p>${bar(Math.round(got / DB.trophies.length * 100))}<p class="mt-1"><a href="#/trofeos">Abrir trofeos</a></p>`;
    animateBars(b);
  },
  stats(b) {
    const { cats, overall } = computeProgress(); const l = levelInfo();
    b.innerHTML = `<p><strong>${overall}%</strong> registrado · nivel ${l.level} (${esc(l.rank.name)})</p>${Object.values(cats).map(c => `<div class="small mt-1">${esc(c.label)} · ${c.pct}%</div>${bar(c.pct)}`).join('')}`;
    animateBars(b);
  },
  radio(b) {
    b.innerHTML = `<div class="callout warn" style="color:#fff"><span class="callout-ico">🔇</span><p class="small mb-0">Leonida Hub no reproduce música: no tiene licencia para ello. Aquí solo ves las emisoras documentadas. Para escuchar la banda sonora usa los servicios oficiales y legales donde Rockstar la publique.</p></div>
      <ul style="list-style:none;padding:0">${DB.guide.radio.map(r => `<li style="padding:8px 0;border-bottom:1px solid #ffffff22"><strong>${esc(r[0])}</strong><br><span class="tiny" style="opacity:.75">${esc(r[1])}</span></li>`).join('')}</ul>`;
  },
  missions(b) {
    const d = P(); const next = [...DB.missions].sort((x, y) => x.chapter - y.chapter || x.order - y.order).find(m => !d.missions[m.id]);
    b.innerHTML = next ? `<p>Siguiente misión pendiente:</p><p style="font-size:1.2rem"><strong>${isHidden(next.spoiler, next.chapter) ? `Capítulo ${next.chapter} · nº ${next.order}` : esc(next.name)}</strong></p><p><a href="#/misiones/${next.id}">Abrir la misión</a></p>` : '<p>🎉 Historia registrada al completo.</p>';
    b.innerHTML += `<p class="small">${Object.keys(d.missions).length} de ${DB.missions.length} misiones registradas.</p>`;
  },
  settings(b) {
    b.innerHTML = `<p class="small">Fondo de pantalla</p><div class="row">${WALLS.map(([id, n]) => `<button class="btn btn-sm ${settings.phoneWallpaper === id ? 'is-on' : ''}" type="button" data-w="${id}">${n}</button>`).join('')}</div>
      <p class="small mt-2">Botón «Más» de la barra inferior (móvil)</p><div class="row"><button class="btn btn-sm ${settings.navMode !== 'phone' ? 'is-on' : ''}" type="button" data-nav="menu" aria-pressed="${settings.navMode !== 'phone'}">Menú clásico</button><button class="btn btn-sm ${settings.navMode === 'phone' ? 'is-on' : ''}" type="button" data-nav="phone" aria-pressed="${settings.navMode === 'phone'}">Este teléfono</button></div>
      <p class="mt-2"><button class="btn btn-sm" type="button" data-lock>🔒 Bloquear</button></p><p class="mt-1"><a href="#/ajustes">Ajustes de la web</a></p>`;
    b.addEventListener('click', e => {
      const w = e.target.closest('[data-w]'); if (w) { saveSettings({ phoneWallpaper: w.dataset.w }); draw(); }
      const nv = e.target.closest('[data-nav]'); if (nv) { saveSettings({ navMode: nv.dataset.nav }); toast(nv.dataset.nav === 'phone' ? 'El botón «Más» abrirá el teléfono.' : 'El botón «Más» abrirá el menú.', { duration: 1800 }); draw(); }
      if (e.target.closest('[data-lock]')) { state = { locked: true, app: null }; draw(); }
    });
  }
};
