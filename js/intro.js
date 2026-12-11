/**
 * intro.js — Intro de bienvenida (opcional).
 * - Solo se muestra la PRIMERA vez (ajuste seenIntro) o si el usuario la pide.
 * - Dura 2,6 s como máximo, se puede saltar (botón, Esc, clic) y no tiene sonido.
 * - Con «reducir movimiento» (del sistema o de la web) no se reproduce.
 * - Todo es SVG/CSS propio: ciudad, palmeras y sol son ilustraciones, no capturas del juego.
 */
import { settings, saveSettingsQuiet } from './storage.js';

const DURATION = 2600;

export function shouldPlayIntro() {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches || settings.reduceMotion || settings.motion === 'none';
  return !settings.seenIntro && !reduced && settings.introEnabled !== false;
}

export function playIntro(force = false) {
  if (!force && !shouldPlayIntro()) return Promise.resolve();
  saveSettingsQuiet({ seenIntro: true });
  return new Promise(resolve => {
    const prevFocus = document.activeElement;
    const el = document.createElement('div');
    el.className = 'intro';
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Introducción de Leonida Hub');
    el.innerHTML = `
      <div class="intro-sky" aria-hidden="true"></div>
      <div class="intro-sun" aria-hidden="true"></div>
      <svg class="intro-city" viewBox="0 0 1200 300" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <path d="M0 300V210h40v-30h30v50h25v-90h45v90h20v-60h35v60h30V120h50v110h25v-70h40v70h30v-40h30v40h40V90h20l10-30 10 30h20v140h30v-80h45v80h25v-50h35v50h30V140h55v90h25v-60h40v60h35v-100h45v100h30v-50h35v50h40v-80h30v80h40v90z" fill="#080810"/>
        <g fill="#080810"><path d="M120 300c6-60 10-110 4-150" stroke="#080810" stroke-width="7" fill="none"/><path d="M124 150c-40-10-70 5-90 25 30-12 60-14 90-25zm0 0c30-25 65-30 95-20-35 0-65 8-95 20zm0 0c-10-30-35-45-60-50 22 15 40 30 60 50zm0 0c20-30 45-40 70-40-25 10-48 22-70 40z"/>
        <path d="M1060 300c-8-55-6-100 8-140" stroke="#080810" stroke-width="7" fill="none"/><path d="M1068 160c-38-14-70-2-92 18 30-10 62-10 92-18zm0 0c28-28 62-36 94-28-35 2-66 12-94 28zm0 0c-14-28-40-40-64-42 24 12 44 26 64 42zm0 0c18-30 42-42 68-44-24 12-46 26-68 44z"/></g>
      </svg>
      <div class="intro-title"><span>Proyecto de fans · no oficial</span><strong>LEONIDA HUB</strong><em>Todo un mundo por descubrir</em></div>
      <button class="btn intro-skip" type="button">Saltar intro ⏭</button>`;
    document.body.appendChild(el);
    const skip = el.querySelector('.intro-skip');
    skip.focus({ preventScroll: true });
    let done = false;
    const finish = () => {
      if (done) return; done = true;
      clearTimeout(timer); document.removeEventListener('keydown', onKey);
      el.classList.add('out');
      setTimeout(() => { el.remove(); if (prevFocus && prevFocus.isConnected) prevFocus.focus?.({ preventScroll: true }); resolve(); }, 350);
    };
    const onKey = e => { if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); finish(); } };
    document.addEventListener('keydown', onKey);
    el.addEventListener('click', finish);
    const timer = setTimeout(finish, DURATION);
  });
}
