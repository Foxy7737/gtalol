/**
 * assistant.js — Leonida AI (versión gratuita, 100 % local).
 * No es un modelo de lenguaje: interpreta la pregunta con reglas sencillas,
 * consulta la base de datos de Leonida Hub y TU progreso, y responde citando
 * las fuentes. Si no encuentra un dato verificado, lo dice en lugar de inventarlo.
 * Respeta el nivel de spoilers en cada respuesta.
 * (Una IA externa debería llamarse desde una función de servidor con la clave en
 * una variable de entorno; nunca desde el navegador. Ver README.)
 */
import { DB, places, byId } from './data.js';
import { P, commit } from './storage.js';
import { esc, richText, sourceLinks, tags, isHidden, normalize, fmtMoney, fmtNum, currentChapter } from './ui.js';
import { computeProgress } from './progress.js';
import { search, SEARCH_TYPES } from './search.js';

const SUGGESTIONS = ['¿Qué me falta para completar el juego?', '¿Qué misión debería hacer ahora?', '¿Dónde están los flamencos?', '¿Qué vehículo es mejor?', '¿Qué contenido puedo perder?', '¿Cómo consigo el trofeo platino?', 'Tengo 1 hora, ¿qué hago?', '¿Qué cambia en la edición Ultimate?', '¿Cómo rinde en Xbox Series S?', 'Dame un consejo'];
const STOP = new Set('a al como con cual cuales cuanto cuantos de del donde el en encuentro encontrar es esta estan este esto hay la las lo los me mi para por puedo que quien se sobre su un una y o consigo conseguir saco sacar trofeo logro coleccionable coleccionables esta ubicacion ubicado'.split(' '));
const has = (q, ...words) => words.some(w => q.includes(w));

/** Devuelve { html, sources } para una pregunta. */
export function answer(question) {
  const q = normalize(question);
  const d = P();
  if (!q) return { html: 'Escribe una pregunta sobre GTA VI o sobre tu partida.' };

  // N1) Tengo X horas/minutos: plan rápido con tu progreso
  const tm = q.match(/(\d+(?:[.,]\d+)?)\s*(h|hora|horas|min|minuto|minutos)\b/);
  if (tm && has(q, 'tengo', 'dispongo', 'que hago', 'que puedo', 'plan', 'sesion', 'rato')) {
    const mins = Math.round(parseFloat(tm[1].replace(',', '.')) * (tm[2].startsWith('h') ? 60 : 1));
    const next = [...DB.missions].sort((a, b) => a.chapter - b.chapter || a.order - b.order).find(m => !d.missions[m.id]);
    const coll = DB.collectibles.filter(c => (Number(d.collectibles[c.id]) || 0) < c.total).slice(0, 2);
    const items = [];
    if (next && mins >= 30) items.push(`Avanzar la historia: misión nº ${next.order} del capítulo ${next.chapter}${isHidden(next.spoiler, next.chapter) ? '' : ` (<a href="#/misiones/${next.id}">${esc(next.name)}</a>)`}.`);
    if (coll.length) items.push(`Coleccionables cercanos a tu ruta: ${coll.map(c => esc(c.name)).join(', ')} (<a href="#/100">guía del 100 %</a>).`);
    items.push('Retos del día en el <a href="#/retos">centro de retos</a> (se comprueban con lo que registres).');
    if (mins < 30) items.push('Con poco tiempo: estudia animales o escanea vehículos mientras viajas, según los consejos de las guías.');
    return { html: `<p>Con unos <strong>${fmtNum(mins)} minutos</strong>, esto es lo que te propongo según tu registro (las duraciones del juego son estimaciones de las guías):</p><ul>${items.map(i => `<li>${i}</li>`).join('')}</ul><p>Para una lista ordenada por tiempo usa el <a href="#/sesion">planificador de sesiones</a>.</p>` };
  }

  // N2) Mi nivel, XP, rango, insignias
  if (has(q, 'mi nivel', 'que nivel', 'experiencia', ' xp', 'mi rango', 'prestigio', 'insignia')) {
    return { html: `<p>Los niveles, rangos e insignias son <strong>de Leonida Hub</strong>, no del juego.</p><p>Consulta tu nivel, XP y vitrina en <a href="#/logros">Perfil y logros</a>; el detalle de dónde sale tu XP está en <a href="#/estadisticas">Estadísticas</a>.</p>` };
  }

  // N3) Retos y cartas
  if (has(q, 'reto', 'desafio')) return { html: '<p>Los retos diarios, semanales y mensuales están en el <a href="#/retos">Centro de retos</a>. Se comprueban con lo que registras en la web y dan XP una vez por periodo.</p>' };
  if (has(q, 'carta', 'album')) return { html: '<p>Tu álbum está en <a href="#/cartas">Cartas de Leonida</a>. Las cartas se consiguen usando la web (registrar vehículos, visitar lugares, minijuegos…). Son de fan, no oficiales, y no hay compras.</p>' };

  // N4) Ediciones
  if (has(q, 'edicion', 'ultimate', 'estandar', 'standard', 'precio del juego', 'cuanto cuesta el juego')) {
    const e = DB.guide.editions;
    return { html: `<p>Diferencias entre ediciones según la guía base:</p><ul>${e.rows.map(r => `<li><strong>${esc(r[0])}</strong>: Estándar — ${esc(r[1])}; Ultimate — ${esc(r[2])}</li>`).join('')}</ul><p class="small">${richText(e.note || '')}</p><p><a href="#/comparar/ediciones">Abrir en el comparador</a></p>` };
  }

  // N5) Rendimiento por plataforma
  if (has(q, 'rendimiento', 'fps', 'resolucion', 'series s', 'series x', 'ps5 pro', 'que consola', 'plataforma', 'pc')) {
    return { html: `<p>Rendimiento publicado por plataforma (análisis técnicos, no medición propia):</p><ul>${DB.guide.performance.map(p => `<li><strong>${esc(p.console)}</strong>: ${esc(p.res)} — ${esc(p.notes)}</li>`).join('')}</ul><p><a href="#/comparar/plataformas">Ver en el comparador</a></p>` };
  }

  // N6) Dinero
  if (has(q, 'dinero', 'ganar pasta', 'economia', 'ahorrar', 'banco')) {
    const ec = DB.guide.economy || {};
    return { html: `<p>Lo documentado sobre la economía:</p><ul>${(ec.rules || []).slice(0, 5).map(r => `<li>${richText(r.t + (r.tag ? ` [${r.tag}]` : ''))}</li>`).join('')}</ul><p>Calcula tus ahorros en <a href="#/economia">Economía</a>.</p>` };
  }

  // N7) Consejo al azar
  if (has(q, 'consejo', 'truco rapido', 'tip')) {
    const tips = DB.guide.tips30 || []; const t = tips[Math.floor(Math.random() * tips.length)];
    return { html: `<p>💡 ${richText(t || 'Sin consejos en la base.')}</p><p class="small muted">Pídeme otro cuando quieras.</p>` };
  }

  // 1) ¿Qué me falta?
  if (has(q, 'falta', 'completar', 'pendiente', '100')) {
    const { cats, overall } = computeProgress();
    const rows = Object.values(cats).filter(c => c.pct < 100).sort((a, b) => a.pct - b.pct);
    const blocks = DB.completion.filter(b => (Number(d.completion[b.id]) || 0) < b.need).slice(0, 6);
    return {
      html: `<p>Según lo que has registrado en Leonida Hub llevas un <strong>${overall}%</strong> (no es el % oficial del juego). Te falta:</p>
        <ul>${rows.map(c => `<li><a href="${c.href}">${esc(c.label)}</a>: ${fmtNum(c.have)} de ${fmtNum(c.total)} (${c.pct}%)</li>`).join('')}</ul>
        ${blocks.length ? `<p>Bloques del 100 % con más pendiente: ${blocks.map(b => `${esc(b.name)} (${fmtNum(Number(d.completion[b.id]) || 0)}/${fmtNum(b.need)})`).join(', ')}.</p>` : ''}
        <p class="small muted">Consejo de las guías: ${richText(DB.guide.completionOrder[0])}</p>`,
      sources: ['17', '19']
    };
  }

  // 2) ¿Qué misión hago ahora?
  if (has(q, 'mision', 'siguiente', 'ahora', 'que hago', 'continuar')) {
    const next = [...DB.missions].sort((a, b) => a.chapter - b.chapter || a.order - b.order).find(m => !d.missions[m.id]);
    if (!next) return { html: '<p>Has registrado todas las misiones principales. 🎉 Ahora toca el 100 %: pregúntame «¿qué me falta?».</p>' };
    const ch = DB.guide.chapters.find(c => c.n === next.chapter);
    const pend = ch.missables.filter((_, i) => !d.chapterChecks[`c${ch.n}-${i}`]);
    const hidden = isHidden(next.spoiler, next.chapter);
    return {
      html: `<p>La siguiente misión pendiente en tu registro es la <strong>nº ${next.order} del capítulo ${next.chapter}</strong>${hidden ? ' (nombre oculto por tu nivel de spoilers)' : `: <a href="#/misiones/${next.id}">«${esc(next.name)}»</a>`}.</p>
        ${pend.length ? `<p>⚠ Antes de avanzar, revisa los perdibles del capítulo ${ch.n}${isHidden(ch.spoiler, ch.n) ? ' (ocultos por spoilers; ábrelos en Misiones)' : `: <ul>${pend.slice(0, 4).map(t => `<li>${richText(t)}</li>`).join('')}</ul>`}</p>` : ''}
        ${next.flags.includes('pnr') ? '<p><strong>Ojo:</strong> es un punto sin retorno. Guarda en una ranura nueva antes.</p>' : ''}`,
      sources: next.sources
    };
  }

  // 3) ¿Qué puedo perder?
  if (has(q, 'perder', 'perdible', 'sin retorno', 'missable')) {
    const cur = currentChapter();
    return {
      html: `<p>Contenido perdible documentado por capítulo (tu capítulo actual es el ${cur}):</p>
        <ul>${DB.guide.chapters.map(ch => `<li><strong>Capítulo ${ch.n}</strong>: ${isHidden(ch.spoiler, ch.n) ? '<em>oculto por tu nivel de spoilers</em>' : ch.missables.length ? ch.missables.map(t => richText(t)).join('; ') : 'nada documentado'}</li>`).join('')}</ul>
        <p>${richText(DB.guide.timedMissions)}</p><p><a href="#/misiones">Abre Misiones</a> para marcarlos uno a uno.</p>`,
      sources: ['21', '9']
    };
  }

  // 4) ¿Qué vehículo es mejor?
  if (has(q, 'mejor vehiculo', 'mejor coche', 'mas rapido', 'vehiculo es mejor', 'coche es mejor', 'que coche', 'que vehiculo')) {
    const withSpeed = DB.vehicles.filter(v => v.speed != null && !isHidden(v.spoiler)).sort((a, b) => b.speed - a.speed).slice(0, 5);
    const cheap = DB.vehicles.filter(v => v.price && !isHidden(v.spoiler)).sort((a, b) => a.price - b.price).slice(0, 3);
    return {
      html: `<p>«Mejor» depende de para qué. Solo hay <strong>velocidad documentada</strong> (escala del juego, 0–10) para algunos vehículos; aceleración, frenada y manejo siguen <span class="pending">pendientes de verificar</span>, así que no los invento.</p>
        ${withSpeed.length ? `<p>Más rápidos según el registro del juego:</p><ol>${withSpeed.map(v => `<li><a href="#/vehiculos/${v.id}">${esc(v.name)}</a> · ${esc(v.category)} · velocidad ${String(v.speed).replace('.', ',')}${v.price ? ' · ' + fmtMoney(v.price) : ''}</li>`).join('')}</ol>` : ''}
        ${cheap.length ? `<p>Más baratos con precio documentado: ${cheap.map(v => `<a href="#/vehiculos/${v.id}">${esc(v.name)}</a> (${fmtMoney(v.price)})`).join(', ')}.</p>` : ''}
        <p>Compáralos en el <a href="#/vehiculos">comparador</a> o en <a href="#/garaje">tu garaje</a>.</p>`,
      sources: [...new Set(withSpeed.flatMap(v => v.sources || []))].slice(0, 4)
    };
  }

  // 5) Trofeos
  if (has(q, 'trofeo', 'logro', 'platino')) {
    const terms = q.split(/\s+/).filter(w => !STOP.has(w) && w.length > 2);
    let t = null;
    if (has(q, 'platino')) t = DB.trophies.find(x => x.type === 'platino');
    if (!t && terms.length) { const r = search(terms.join(' '), 'trophy', { limit: 1 })[0]; t = r && DB.trophies.find(x => x.id === r.id); }
    if (t) {
      const lvl = Math.max(t.spoiler, t.hidden ? 1 : 0);
      if (isHidden(lvl)) return { html: '<p>He encontrado un trofeo que coincide, pero está <strong>oculto por tu nivel de spoilers</strong>. Cambia el nivel arriba si quieres verlo.</p>' };
      return { html: `<p><strong>${esc(t.name)}</strong> (${esc(t.type)}): ${esc(t.description)}</p><p><strong>Cómo conseguirlo:</strong> ${richText(t.guide || 'Sin guía verificada.')}</p>${t.missable ? '<p>⚠ Se puede perder.</p>' : ''}<p><a href="#/trofeos">Ver todos los trofeos</a> · ${P().trophies[t.id] ? '✓ Lo tienes registrado.' : 'Aún no lo tienes registrado.'}</p>`, sources: t.sources || ['17'] };
    }
  }

  // 6) ¿Dónde está…? (coleccionables, lugares, secretos, armas, vehículos)
  if (has(q, 'donde', 'ubicacion', 'encuentro', 'encontrar', 'localizar')) {
    const terms = q.split(/\s+/).filter(w => !STOP.has(w) && w.length > 2).join(' ');
    const r = terms ? search(terms, '', { limit: 5 }).filter(x => ['collectible', 'place', 'secret', 'weapon', 'vehicle', 'business'].includes(x.type)) : [];
    if (r.length) {
      const top = r[0];
      if (isHidden(top.spoiler, top.chapter)) return { html: '<p>Hay un resultado, pero está oculto por tu nivel de spoilers.</p>' };
      let where = '';
      if (top.type === 'collectible') { const c = DB.collectibles.find(x => x.id === top.id); where = `<p><strong>${esc(c.name)}</strong>: ${fmtNum(c.total)} ${esc(c.unit)}. ${richText(c.detail)}</p><p>${richText(c.reward)}</p><p class="small">⚠ Ninguna fuente fiable publica la ubicación numerada de cada unidad, así que no doy coordenadas.</p>`; return { html: where + `<p><a href="#/100">Registrar en la guía del 100 %</a></p>`, sources: c.sources }; }
      if (top.type === 'place' || top.type === 'business') { const p = byId('locations', top.id); const reg = p && byId('locations', p.region); where = `<p><strong>${esc(top.title)}</strong>: ${esc(top.sub)}</p><p>Condado: ${reg ? esc(reg.name) : 'sin confirmar'}. El mapa de Leonida Hub es un esquema orientativo, no a escala.</p><p><a href="${top.href}">Verlo en Leonida Maps</a></p>`; return { html: where, sources: p?.sources }; }
      if (top.type === 'secret') { const s = DB.secrets.find(x => x.id === top.id); return { html: `<p><strong>${esc(s.name)}</strong>: ${esc(s.where || 'ubicación sin confirmar')}.</p><p>${esc(s.description)}</p><p><a href="#/secretos/${s.id}">Abrir expediente</a></p>`, sources: s.sources }; }
      if (top.type === 'weapon') { const w = DB.weapons.find(x => x.id === top.id); return { html: `<p><strong>${esc(w.name)}</strong>: ${w.location ? esc(w.location) : '<span class="pending">Ubicación pendiente de verificar</span>'}. ${w.unlock ? esc(w.unlock) : ''}</p><p><a href="#/armas/${w.id}">Ver ficha</a></p>`, sources: w.sources }; }
      if (top.type === 'vehicle') { const v = DB.vehicles.find(x => x.id === top.id); return { html: `<p><strong>${esc(v.name)}</strong>: ${v.location ? esc(v.location) : '<span class="pending">Ubicación pendiente de verificar</span>'}. ${v.unlock ? esc(v.unlock) : ''}</p><p><a href="#/vehiculos/${v.id}">Ver ficha</a></p>`, sources: v.sources }; }
    }
  }

  // 7) Respuesta general: mejores coincidencias del índice
  const terms = q.split(/\s+/).filter(w => !STOP.has(w)).join(' ') || q;
  const r = search(terms, '', { limit: 5 });
  if (!r.length) return { html: `<p>No tengo un dato verificado sobre eso en la base de Leonida Hub, así que prefiero no inventarlo. 🙏</p><p class="small muted">Prueba con otras palabras, usa el <a href="#" data-action="open-search">buscador</a> o mira <a href="#/fuentes">qué datos siguen pendientes</a>.</p>` };
  return {
    html: `<p>Esto es lo que he encontrado en la base de datos:</p><ul>${r.map(x => `<li>${SEARCH_TYPES[x.type].icon} ${isHidden(x.spoiler, x.chapter) ? '<em>resultado con spoiler</em>' : `<a href="${x.href}">${esc(x.title)}</a> — <span class="small">${esc(x.sub.slice(0, 140))}</span> ${tags(x.tags)}`}</li>`).join('')}</ul>`,
    sources: []
  };
}

export function renderAssistant(view) {
  const history = [];
  view.innerHTML = `
  <div class="page-head"><div><div class="eyebrow">Asistente</div><h1>Leonida AI</h1>
  <p>Pregunta sobre GTA VI o sobre tu partida. Responde con la base de datos de Leonida Hub y tu progreso, <strong>cita las fuentes</strong> y respeta tu nivel de spoilers. Es una versión gratuita y local: no usa servicios externos ni envía tus preguntas a ningún sitio.</p></div></div>
  <div class="grid" style="grid-template-columns:minmax(0,1fr)">
    <div class="card">
      <div class="chips mb-2" id="sugg">${SUGGESTIONS.map(s => `<button class="chip" type="button" data-q="${esc(s)}">${esc(s)}</button>`).join('')}</div>
      <div class="chat" id="chat" role="log" aria-live="polite" aria-label="Conversación con Leonida AI">
        <div class="msg bot">👋 Hola. Soy <strong>Leonida AI</strong>. Puedo decirte qué te falta, qué misión hacer, dónde está algo, qué vehículo elegir, qué puedes perder, cómo conseguir un trofeo, qué hacer si tienes poco tiempo, ediciones, rendimiento por consola o un consejo rápido.</div>
      </div>
      <form class="chat-form" id="chatForm"><label class="sr-only" for="chatIn">Tu pregunta</label><input id="chatIn" type="text" maxlength="200" autocomplete="off" placeholder="Ej.: ¿Dónde están los hallazgos submarinos?"><button class="btn btn-primary" type="submit">Preguntar</button></form>
      <p class="tiny muted mt-1 mb-0">Leonida AI no es un modelo de IA generativa: busca en datos citados. Si no sabe algo, lo dice.</p>
    </div>
  </div>`;
  const chat = view.querySelector('#chat'); const input = view.querySelector('#chatIn');
  const ask = q => {
    q = q.trim().slice(0, 200); if (!q) return;
    chat.insertAdjacentHTML('beforeend', `<div class="msg user">${esc(q)}</div><div class="msg bot typing" aria-label="Pensando"><span></span><span></span><span></span></div>`);
    chat.scrollTop = chat.scrollHeight;
    const d = P(); d.stats.assistant = (d.stats.assistant || 0) + 1; commit('assistant');
    setTimeout(() => {
      let a;
      try { a = answer(q); } catch (e) { console.warn(e); a = { html: 'Ha ocurrido un error al buscar la respuesta.' }; }
      chat.querySelector('.typing')?.remove();
      chat.insertAdjacentHTML('beforeend', `<div class="msg bot">${a.html}${a.sources && a.sources.length ? `<div class="cite">${sourceLinks(a.sources)}</div>` : ''}</div>`);
      chat.scrollTop = chat.scrollHeight;
      history.push(q);
    }, document.documentElement.classList.contains('reduce-motion') ? 0 : 350);
  };
  view.querySelector('#chatForm').addEventListener('submit', e => { e.preventDefault(); ask(input.value); input.value = ''; });
  view.querySelector('#sugg').addEventListener('click', e => { const b = e.target.closest('[data-q]'); if (b) ask(b.dataset.q); });
}
