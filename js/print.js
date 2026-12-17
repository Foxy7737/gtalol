/**
 * print.js — Imprimibles y PDF.
 * Genera hojas limpias (checklists e informe personal) y usa la impresión del
 * navegador: «Imprimir» → «Guardar como PDF». No hay archivos PDF prefabricados:
 * cada hoja se crea en el momento con tus datos y respeta tu nivel de spoilers.
 */
import { DB } from './data.js';
import { P, activeProfile } from './storage.js';
import { esc, fmtDate, fmtNum, isHidden } from './ui.js';
import { statsData } from './stats.js';
import { ACHIEVEMENTS } from './achievements.js';

const SHEETS = {
  informe: { icon: '📊', name: 'Informe personal', desc: 'Resumen de tu progreso, nivel, insignias y horas.' },
  misiones: { icon: '🎬', name: 'Checklist de misiones', desc: 'Todas las misiones por capítulo con casillas.' },
  trofeos: { icon: '🏆', name: 'Checklist de trofeos', desc: 'Los trofeos con su tipo y si se pueden perder.' },
  completo: { icon: '✅', name: 'Checklist del 100 %', desc: 'Bloques de la guía del 100 % con tu avance.' },
  coleccionables: { icon: '◆', name: 'Coleccionables', desc: 'Cada tipo con total, requisito y tu registro.' },
  vehiculos: { icon: '🚗', name: 'Vehículos', desc: 'Lista de vehículos para marcar en papel.' }
};
const box = on => `<span class="pbox" aria-hidden="true">${on ? '✔' : ''}</span>`;
const masked = (it, lvl = it.spoiler || 0, ch = it.chapter) => isHidden(lvl, ch) ? '<em>Oculto por spoilers</em>' : esc(it.name);

export function renderPrint(view, param) {
  const s = SHEETS[param] ? param : null;
  if (!s) {
    view.innerHTML = `<div class="page-head"><div><div class="eyebrow">Tu partida</div><h1>Imprimibles y PDF</h1>
      <p>Hojas generadas al momento con tus datos. Ábrelas y pulsa «Imprimir / Guardar como PDF»: en el diálogo del navegador elige «Guardar como PDF» como destino. Se respeta tu nivel de spoilers.</p></div></div>
      <div class="grid grid-auto">${Object.entries(SHEETS).map(([k, x]) => `<a class="card card-hover quick-link" href="#/imprimir/${k}"><span class="q-ico" aria-hidden="true">${x.icon}</span><strong>${x.name}</strong><small>${x.desc}</small></a>`).join('')}</div>
      <div class="callout info mt-2"><span class="callout-ico">ℹ</span><p>La enciclopedia completa en PDF está en la <a href="#/biblioteca">Biblioteca</a>. Estas hojas, en cambio, se crean en tu navegador con tus datos.</p></div>`;
    return;
  }
  const d = P(); const prof = activeProfile();
  const head = `<header class="print-head"><div><strong>Leonida Hub</strong> · ${esc(SHEETS[s].name)}</div><div class="tiny">${esc(prof.name)} · ${fmtDate(new Date().toISOString())}</div></header>`;
  let body = '';
  if (s === 'informe') {
    const st = statsData();
    const got = ACHIEVEMENTS.filter(a => d.achievements[a.id]);
    body = `<h1>Informe personal</h1>
      <table class="ptable"><tbody><tr><th>Progreso registrado</th><td>${st.overall} %</td></tr><tr><th>Nivel</th><td>${st.lvl.level} · ${esc(st.lvl.rank.name)}${st.lvl.prestige ? ` · prestigio ${st.lvl.prestige}` : ''}</td></tr><tr><th>XP</th><td>${fmtNum(st.lvl.xp)}</td></tr><tr><th>Horas registradas</th><td>${fmtNum(st.hours)}</td></tr><tr><th>Insignias</th><td>${got.length} / ${ACHIEVEMENTS.length}</td></tr><tr><th>Cartas</th><td>${Object.keys(d.cards?.unlocked || {}).length}</td></tr></tbody></table>
      <h2>Por categoría</h2><table class="ptable"><thead><tr><th>Categoría</th><th>Registrado</th><th>%</th></tr></thead><tbody>${Object.values(st.cats).map(c => `<tr><td>${esc(c.label)}</td><td>${c.have}/${c.total}</td><td>${c.pct} %</td></tr>`).join('')}</tbody></table>
      <h2>Misiones por capítulo</h2><table class="ptable"><tbody>${st.chapters.map(c => `<tr><td>Capítulo ${c.c}</td><td>${c.got}/${c.total}</td></tr>`).join('')}</tbody></table>
      <h2>Insignias conseguidas</h2><p>${got.map(a => `${a.icon} ${esc(a.name)}`).join(' · ') || 'Ninguna todavía.'}</p>
      <p class="tiny">Datos registrados por el usuario en Leonida Hub (web de fan no oficial). No es el progreso oficial del juego.</p>`;
  } else if (s === 'misiones') {
    body = `<h1>Checklist de misiones</h1>${[1, 2, 3, 4, 5].map(c => { const ch = DB.guide.chapters.find(x => x.n === c); return `<h2>Capítulo ${c}${ch && !isHidden(ch.spoiler, c) ? ' · ' + esc(ch.title) : ''}</h2><ul class="plist">${DB.missions.filter(m => m.chapter === c).sort((a, b) => a.order - b.order).map(m => `<li>${box(d.missions[m.id])} ${m.order}. ${masked(m)}</li>`).join('')}</ul>`; }).join('')}`;
  } else if (s === 'trofeos') {
    body = `<h1>Checklist de trofeos</h1><ul class="plist">${DB.trophies.map(t => `<li>${box(d.trophies[t.id])} ${masked(t, Math.max(Number(t.spoiler) || 0, t.hidden ? 1 : 0), null)} <span class="tiny">(${esc(t.type)}${t.missable ? ', perdible' : ''})</span></li>`).join('')}</ul>`;
  } else if (s === 'completo') {
    const groups = [...new Set(DB.completion.map(b => b.group))];
    body = `<h1>Checklist del 100 %</h1>${groups.map(g => `<h2>${esc(g)}</h2><table class="ptable"><thead><tr><th></th><th>Bloque</th><th>Tu registro</th><th>Necesario</th></tr></thead><tbody>${DB.completion.filter(b => b.group === g).map(b => { const v = Number(d.completion[b.id]) || 0; return `<tr><td>${box(v >= b.need)}</td><td>${esc(b.name)}</td><td>${fmtNum(v)}</td><td>${fmtNum(b.need)}${b.total && b.total !== b.need ? ` de ${fmtNum(b.total)}` : ''} ${esc(b.unit || '')}</td></tr>`; }).join('')}</tbody></table>`).join('')}`;
  } else if (s === 'coleccionables') {
    body = `<h1>Coleccionables</h1><table class="ptable"><thead><tr><th>Tipo</th><th>Total</th><th>Para el 100 %</th><th>Tu registro</th></tr></thead><tbody>${DB.collectibles.map(c => `<tr><td>${esc(c.name)}</td><td>${fmtNum(c.total)} ${esc(c.unit || '')}</td><td>${c.need100 != null ? fmtNum(c.need100) : '—'}</td><td>${fmtNum(Number(d.collectibles[c.id]) || 0)}</td></tr>`).join('')}</tbody></table>`;
  } else if (s === 'vehiculos') {
    body = `<h1>Vehículos</h1><ul class="plist cols">${[...DB.vehicles].sort((a, b) => a.name.localeCompare(b.name, 'es')).map(v => `<li>${box(d.vehicles.owned[v.id])} ${masked(v, v.spoiler || 0, null)} <span class="tiny">${esc(v.category || '')}</span></li>`).join('')}</ul>`;
  }
  view.innerHTML = `<div class="no-print row-between mb-2"><a class="btn" href="#/imprimir">‹ Imprimibles</a><button class="btn btn-primary" type="button" id="pPrint">🖨 Imprimir / Guardar como PDF</button></div>
    <article class="print-sheet">${head}${body}<footer class="print-foot tiny">Leonida Hub · web de fan no oficial, sin relación con Rockstar Games ni Take-Two.</footer></article>`;
  view.querySelector('#pPrint').addEventListener('click', () => window.print());
}
