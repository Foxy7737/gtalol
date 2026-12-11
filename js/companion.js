/**
 * companion.js — Modo compañero: para usar el móvil al lado de la consola.
 * Botones grandes, uso con una mano, controles PS5/Xbox, sin spoilers por
 * defecto, cronómetro de sesión que registra horas reales y pantalla siempre
 * encendida opcional (Screen Wake Lock API, solo si el navegador la admite).
 */
import { DB } from './data.js';
import { P, commit, settings, saveSettingsQuiet } from './storage.js';
import { esc, toast, isHidden, currentChapter, fmtNum } from './ui.js';
import { openSearch } from './search.js';

let lock = null;
const lockSupported = () => 'wakeLock' in navigator;
async function requestLock() {
  if (!lockSupported()) return false;
  try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); return true; } catch { lock = null; return false; }
}
function releaseLock() { try { lock?.release(); } catch { /* ya liberado */ } lock = null; }

const TIMER_KEY = 'leonidaHub.sessionTimer';
const readTimer = () => { try { return JSON.parse(localStorage.getItem(TIMER_KEY) || 'null'); } catch { return null; } };
const fmtClock = ms => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };

let stopTimers = null;
let padGroup = 0;
export function renderCompanion(view) {
  if (stopTimers) stopTimers();
  const d = P();
  const ch = currentChapter();
  const pad = settings.companionPad === 'xbox' ? 'xbox' : 'ps';
  const hand = settings.companionHand === 'left' ? 'left' : 'right';
  // Sin spoilers: solo misiones del capítulo actual (o anteriores) y nunca más allá
  const next = DB.missions.filter(m => !d.missions[m.id] && m.chapter <= ch).sort((a, b) => a.chapter - b.chapter || a.order - b.order)[0];
  const nextName = next ? (isHidden(next.spoiler, next.chapter) ? `Capítulo ${next.chapter} · misión ${next.order}` : next.name) : null;
  const groups = DB.guide?.controls?.groups || [];
  const gi = Math.min(padGroup, Math.max(0, groups.length - 1));
  const timer = readTimer();

  view.innerHTML = `
  <div class="companion ${hand === 'left' ? 'hand-left' : ''}">
    <div class="row-between"><div><div class="eyebrow">Modo compañero</div><h1 class="mb-0">Jugando ahora</h1></div><a class="btn btn-sm" href="#/inicio">Salir</a></div>
    <p class="small muted">Pensado para el móvil junto a la consola: botones grandes y sin spoilers más allá de tu capítulo (${ch}).</p>

    <div class="comp-grid">
      <a class="comp-btn" href="#/mapa"><span aria-hidden="true">🗺</span>Mapa</a>
      <button class="comp-btn" type="button" id="cSearch"><span aria-hidden="true">⌕</span>Buscar</button>
      <a class="comp-btn" href="#/100"><span aria-hidden="true">✅</span>Checklist</a>
      <a class="comp-btn" href="#/asistente"><span aria-hidden="true">🤖</span>Leonida AI</a>
    </div>

    <section class="card mt-2" aria-labelledby="cNextT"><h2 id="cNextT" class="h3">Siguiente misión</h2>
      ${next ? `<p class="mb-1"><strong>${esc(nextName)}</strong> <span class="tiny muted">Capítulo ${next.chapter}</span></p>
      <div class="row"><a class="btn" href="#/misiones/${esc(next.id)}">Ver guía</a><button class="btn btn-primary btn-lg" type="button" id="cDone">✓ Hecha</button></div>`
      : '<p class="mb-0 small">No quedan misiones pendientes hasta tu capítulo actual. Cambia el capítulo en Ajustes → Spoilers si has avanzado.</p>'}
    </section>

    <section class="card mt-2" aria-labelledby="cTimerT"><h2 id="cTimerT" class="h3">Cronómetro de sesión</h2>
      <p class="comp-clock" id="cClock" aria-live="off">${timer ? fmtClock(Date.now() - timer.start) : '0:00:00'}</p>
      <div class="row"><button class="btn btn-lg ${timer ? '' : 'btn-primary'}" type="button" id="cTimer">${timer ? '■ Parar y guardar horas' : '▶ Empezar sesión'}</button>${timer ? '<button class="btn" type="button" id="cTimerX">Descartar</button>' : ''}</div>
      <p class="tiny muted mb-0">Al parar se añaden las horas a tu registro (mínimo 1 minuto, máximo 16 h). Total registrado: ${fmtNum(Math.round(d.hours.reduce((s, h) => s + (Number(h.hours) || 0), 0) * 10) / 10)} h.</p>
    </section>

    <section class="card mt-2" aria-labelledby="cNoteT"><h2 id="cNoteT" class="h3">Nota rápida</h2>
      <label class="sr-only" for="cNote">Nota rápida</label><textarea id="cNote" rows="2" maxlength="300" placeholder="Ej.: volver al taller de Port Gellhorn a por el localizador"></textarea>
      <button class="btn mt-1" type="button" id="cNoteSave">Guardar en el bloc de notas</button>
    </section>

    <section class="card mt-2" aria-labelledby="cPadT"><div class="row-between"><h2 id="cPadT" class="h3 mb-0">Controles</h2>
      <div class="seg" role="group" aria-label="Mando"><button type="button" data-pad="ps" aria-pressed="${pad === 'ps'}">PS5</button><button type="button" data-pad="xbox" aria-pressed="${pad === 'xbox'}">Xbox</button></div></div>
      ${groups.length ? `<div class="chips mt-1" role="group" aria-label="Situación">${groups.map((g, i) => `<button class="chip" type="button" data-g="${i}" aria-pressed="${i === gi}">${esc(g.name)}</button>`).join('')}</div>
      <table class="small mt-1"><tbody>${groups[gi].rows.map(r => `<tr><td>${esc(r[0])}</td><td class="num"><kbd>${esc(pad === 'ps' ? r[1] : r[2])}</kbd></td></tr>`).join('')}</tbody></table>
      <p class="tiny muted mb-0">Esquema predeterminado según las fuentes citadas en Controles; algunos de Xbox no están confirmados.</p>` : '<p class="muted small">Sin datos de controles.</p>'}
    </section>

    <section class="card mt-2 stack" aria-labelledby="cOptT"><h2 id="cOptT" class="h3">Opciones</h2>
      <label class="check"><input type="checkbox" id="cWake" ${settings.wakeLock && lock ? 'checked' : ''} ${lockSupported() ? '' : 'disabled'}> Mantener la pantalla encendida</label>
      ${lockSupported() ? '' : '<p class="tiny muted mb-0">Tu navegador no admite mantener la pantalla encendida.</p>'}
      <div class="seg" role="group" aria-label="Mano con la que usas el móvil"><button type="button" data-hand="right" aria-pressed="${hand === 'right'}">Mano derecha</button><button type="button" data-hand="left" aria-pressed="${hand === 'left'}">Mano izquierda</button></div>
    </section>
  </div>`;

  const rerender = () => renderCompanion(view);
  view.querySelector('#cSearch').addEventListener('click', () => openSearch());
  view.querySelector('#cDone')?.addEventListener('click', () => { d.missions[next.id] = new Date().toISOString(); commit('mission'); toast('Misión registrada', { type: 'success', icon: '✓', duration: 1600 }); rerender(); });
  view.querySelector('#cTimer').addEventListener('click', () => {
    const t = readTimer();
    if (!t) { localStorage.setItem(TIMER_KEY, JSON.stringify({ start: Date.now() })); rerender(); return; }
    const h = Math.min(16, (Date.now() - t.start) / 36e5);
    localStorage.removeItem(TIMER_KEY);
    if (h < 1 / 60) { toast('Sesión de menos de 1 minuto: no se ha guardado.', { type: 'warn' }); rerender(); return; }
    const rounded = Math.round(h * 100) / 100;
    d.hours.push({ id: 'h' + Date.now().toString(36), date: new Date().toISOString().slice(0, 10), hours: rounded, note: 'Modo compañero' });
    commit('hours'); toast(`Sesión guardada: ${rounded} h`, { type: 'success' }); rerender();
  });
  view.querySelector('#cTimerX')?.addEventListener('click', () => { localStorage.removeItem(TIMER_KEY); rerender(); });
  view.querySelector('#cNoteSave').addEventListener('click', () => {
    const v = view.querySelector('#cNote').value.trim(); if (!v) return;
    const stamp = new Date().toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    d.notes = ((d.notes || '') + (d.notes ? '\n' : '') + `[${stamp}] ${v}`).slice(-20000);
    commit('notes'); view.querySelector('#cNote').value = ''; toast('Nota guardada', { type: 'success', duration: 1500 });
  });
  view.querySelectorAll('[data-pad]').forEach(b => b.addEventListener('click', () => { saveSettingsQuiet({ companionPad: b.dataset.pad }); rerender(); }));
  view.querySelectorAll('[data-hand]').forEach(b => b.addEventListener('click', () => { saveSettingsQuiet({ companionHand: b.dataset.hand }); rerender(); }));
  view.querySelectorAll('[data-g]').forEach(b => b.addEventListener('click', () => { padGroup = Number(b.dataset.g) || 0; rerender(); }));
  view.querySelector('#cWake').addEventListener('change', async e => {
    if (e.target.checked) { const ok = await requestLock(); if (!ok) { e.target.checked = false; toast('El navegador no permitió mantener la pantalla encendida.', { type: 'warn' }); } saveSettingsQuiet({ wakeLock: ok }); }
    else { releaseLock(); saveSettingsQuiet({ wakeLock: false }); }
  });
  if (settings.wakeLock && !lock) requestLock().then(ok => { const c = view.querySelector('#cWake'); if (c) c.checked = ok; });

  const tick = setInterval(() => { const t = readTimer(); const el = view.querySelector('#cClock'); if (el && t) el.textContent = fmtClock(Date.now() - t.start); }, 1000);
  const onVis = () => { if (document.visibilityState === 'visible' && settings.wakeLock && !lock) requestLock(); };
  document.addEventListener('visibilitychange', onVis);
  stopTimers = () => { clearInterval(tick); document.removeEventListener('visibilitychange', onVis); stopTimers = null; };
  return () => { if (stopTimers) stopTimers(); releaseLock(); };
}
