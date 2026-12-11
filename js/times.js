/**
 * times.js — «Leonida Times», portada de periódico de Leonida Hub.
 * Las noticias de la portada salen del archivo de noticias (news.json) con sus
 * fuentes. La sección «Ficción y humor» está escrita para esta web, va marcada
 * en cada pieza y NO son noticias reales ni contenido del juego.
 */
import { DB } from './data.js';
import { P } from './storage.js';
import { esc, fmtDate, tags, sourceLinks, isHidden } from './ui.js';
import { grantXP, activityText } from './achievements.js';

/** Piezas de humor originales (no citan hechos reales ni del juego). */
const FICTION = [
  { h: 'Un flamenco de plástico se declara «residente de honor» de un jardín de los cayos', b: 'Los vecinos aseguran que lleva allí desde antes de que existiera el césped.' },
  { h: 'El tráfico de Vice City bate su récord… de cláxones por minuto', b: 'Un estudio imaginario concluye que el semáforo más paciente del estado necesita vacaciones.' },
  { h: 'Un caimán vuelve a ganar el concurso anual de «mejor sonrisa del pantano»', b: 'El jurado, prudente, votó desde la orilla contraria.' },
  { h: 'Turista pregunta dónde está «la parte tranquila» de Leonida', b: 'Sigue buscándola. Le acompaña un mapa doblado al revés.' },
  { h: 'La humedad del verano alcanza un nivel «sopa»', b: 'Los meteorólogos de esta sección recomiendan llevar toalla, abanico y paciencia.' },
  { h: 'Un loro de Ocean Drive aprende a decir «spoiler» y ya nadie se fía de él', b: 'Su dueño asegura que solo repite lo que oye en la radio.' },
  { h: 'Récord: alguien encuentra aparcamiento a la primera en el centro', b: 'Testigos lo describen como «un milagro menor». No hay fotos.' },
  { h: 'Las gaviotas convocan una huelga contra las patatas fritas sin sal', b: 'Exigen condiciones dignas y servilletas más grandes.' }
];
const WEATHER = ['☀ Sol radiante y humedad de piscina', '⛈ Tormenta de tarde, como cada tarde', '🌤 Nubes con ganas de lluvia que no llega', '🌴 Brisa tropical y cero prisas'];

export function renderTimes(view) {
  grantXP('times:visit', 10, 'Primera lectura de Leonida Times');
  const news = [...DB.news].sort((a, b) => b.date.localeCompare(a.date));
  const [lead, ...rest] = news;
  const day = Math.floor(Date.now() / 864e5);
  const fic = [0, 1, 2].map(i => FICTION[(day + i * 3) % FICTION.length]);
  const d = P();
  const week = d.activity.filter(a => a.type !== 'xp' && Date.now() - Date.parse(a.t) < 7 * 864e5);
  const today = new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  view.innerHTML = `
  <article class="times">
    <header class="times-mast"><p class="tiny">${esc(today)} · Edición de Leonida Hub</p><h1>Leonida Times</h1><p class="tiny">Periódico de fan · no oficial · noticias con fuentes y una sección de humor claramente marcada</p></header>
    ${lead ? `<section class="times-lead"><span class="eyebrow">Portada</span><h2>${esc(lead.title)}</h2><p class="times-date">${fmtDate(lead.date)}</p><p>${esc(lead.summary)}</p>${tags(lead.tags)} ${sourceLinks(lead.sources)}</section>` : ''}
    <div class="times-cols">
      <section><h3 class="times-sec">Más noticias</h3>${rest.slice(0, 6).map(n => `<div class="times-item"><h4>${esc(n.title)}</h4><p class="tiny muted">${fmtDate(n.date)}</p><p class="small">${esc(n.summary)}</p>${tags(n.tags)}</div>`).join('') || '<p class="muted small">No hay más noticias en el archivo.</p>'}
        <a class="btn btn-sm" href="#/noticias">Archivo de noticias completo</a></section>
      <section><h3 class="times-sec">Tu semana en Leonida</h3>
        ${week.length ? `<p class="small">Esta semana has registrado <strong>${week.length}</strong> avances.</p><ul class="mini-list">${week.slice(0, 6).map(a => { const x = activityText(a, isHidden); return `<li><span aria-hidden="true">${x.icon}</span><span class="grow small">${esc(x.text)}</span></li>`; }).join('')}</ul>` : '<p class="small muted">Esta semana no has registrado avances. Tu crónica aparecerá aquí cuando marques misiones, lugares o vehículos.</p>'}
        <p class="tiny muted">Sección generada con tus propios registros de esta web.</p></section>
      <section class="times-fiction" aria-labelledby="ficT"><h3 class="times-sec" id="ficT">Ficción y humor</h3>
        <p class="fiction-flag">⚠ FICCIÓN · Piezas inventadas para esta web en tono de humor. No son noticias reales ni contenido del juego.</p>
        ${fic.map(f => `<div class="times-item"><span class="fiction-tag">Humor</span><h4>${esc(f.h)}</h4><p class="small">${esc(f.b)}</p></div>`).join('')}
        <div class="times-item"><span class="fiction-tag">Humor</span><h4>El tiempo según nuestra redacción</h4><p class="small">${esc(WEATHER[day % WEATHER.length])}. Previsión de broma: no la uses para planear nada.</p></div>
      </section>
    </div>
  </article>`;
}
