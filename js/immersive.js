/**
 * immersive.js — Modo inmersivo: pantalla completa con reloj, paisaje ilustrado
 * que cambia entre día, atardecer y noche, efectos ambientales suaves, accesos
 * rápidos y estadísticas de la partida. No reproduce audio (ni automáticamente
 * ni de ninguna otra forma) y permite desactivar las animaciones.
 */
import { P } from './storage.js';
import { esc, fmtNum, currentChapter } from './ui.js';
import { computeProgress, totalHours } from './progress.js';
import { levelInfo } from './achievements.js';

let timer = null; let forced = null; let anim = true; let lastFocus = null;

const phaseOf = h => (h >= 7 && h < 18) ? 'day' : (h >= 18 && h < 21) || (h >= 5 && h < 7) ? 'sunset' : 'night';

export function openImmersive() {
  const el = document.getElementById('immersive');
  lastFocus = document.activeElement;
  anim = !document.documentElement.classList.contains('reduce-motion');
  const { overall, cats } = computeProgress(); const l = levelInfo(); const d = P();
  el.innerHTML = `<div class="imm-sky"></div><div class="imm-stars"></div><div class="imm-sun"></div>
    <img class="imm-skyline" src="assets/images/skyline.svg" alt="" aria-hidden="true"><div class="imm-sea"></div>
    <div class="imm-top">
      <span class="imm-btn" style="cursor:default">🌴 Leonida Hub · ${esc(l.rank.name)}</span>
      <div class="row">
        <button class="imm-btn" type="button" data-ph="auto" aria-pressed="true">Hora real</button>
        <button class="imm-btn" type="button" data-ph="day" aria-pressed="false">☀ Día</button>
        <button class="imm-btn" type="button" data-ph="sunset" aria-pressed="false">🌅 Atardecer</button>
        <button class="imm-btn" type="button" data-ph="night" aria-pressed="false">🌙 Noche</button>
        <button class="imm-btn" type="button" data-anim aria-pressed="${anim}">${anim ? '⏸ Animaciones' : '▶ Animaciones'}</button>
        <button class="imm-btn" type="button" disabled title="Leonida Hub no reproduce audio">🔇 Sin sonido</button>
        <button class="imm-btn" type="button" data-exit aria-label="Salir del modo inmersivo">✕ Salir</button>
      </div></div>
    <div class="imm-clock"><time id="immClock"></time><p id="immDate" style="font-size:1.1rem"></p></div>
    <div class="imm-bottom">
      <div class="imm-tile"><strong>${overall}%</strong>registrado en la web</div>
      <div class="imm-tile"><strong>${cats.missions.have}/${cats.missions.total}</strong>misiones · capítulo ${currentChapter()}</div>
      <div class="imm-tile"><strong>${cats.trophies.have}/${cats.trophies.total}</strong>trofeos</div>
      <div class="imm-tile"><strong>${fmtNum(totalHours())} h</strong>jugadas · ${Object.keys(d.vehicles.owned).length} vehículos</div>
      <a class="imm-tile" href="#/mapa" data-go>🗺 <strong>Mapa</strong>Abrir Leonida Maps</a>
      <a class="imm-tile" href="#/sesion" data-go>⏳ <strong>Sesión</strong>¿Qué hago hoy?</a>
      <a class="imm-tile" href="#/asistente" data-go>🤖 <strong>Leonida AI</strong>Pregunta</a>
    </div>`;
  el.hidden = false;
  el.classList.toggle('no-anim', !anim);
  forced = null;
  const tick = () => {
    const now = new Date();
    el.querySelector('#immClock').textContent = now.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
    el.querySelector('#immDate').textContent = now.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
    el.dataset.phase = forced || phaseOf(now.getHours());
  };
  tick(); timer = setInterval(tick, 10000);
  el.onclick = e => {
    const ph = e.target.closest('[data-ph]');
    if (ph) { forced = ph.dataset.ph === 'auto' ? null : ph.dataset.ph; el.querySelectorAll('[data-ph]').forEach(b => b.setAttribute('aria-pressed', String(b === ph))); tick(); }
    const an = e.target.closest('[data-anim]');
    if (an) { anim = !anim; el.classList.toggle('no-anim', !anim); an.setAttribute('aria-pressed', String(anim)); an.textContent = anim ? '⏸ Animaciones' : '▶ Animaciones'; }
    if (e.target.closest('[data-exit]') || e.target.closest('[data-go]')) closeImmersive();
  };
  document.addEventListener('keydown', onKey);
  if (el.requestFullscreen && !document.fullscreenElement) el.requestFullscreen().catch(() => { /* el navegador puede negarlo: sigue en pantalla completa de la ventana */ });
  setTimeout(() => el.querySelector('[data-exit]').focus(), 50);
}
function onKey(e) { if (e.key === 'Escape') closeImmersive(); }
export function closeImmersive() {
  const el = document.getElementById('immersive');
  clearInterval(timer); document.removeEventListener('keydown', onKey);
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  el.hidden = true; el.innerHTML = '';
  if (lastFocus && lastFocus.focus) lastFocus.focus();
}
