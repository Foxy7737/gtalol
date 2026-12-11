/**
 * secrets.js — Secretos, easter eggs, misterios y teorías con estética oscura.
 * Cada entrada indica si está confirmada, si viene de la comunidad o si es
 * un rumor/teoría. El usuario puede marcar lo que ha descubierto.
 */
import { DB, byId } from './data.js';
import { P, commit } from './storage.js';
import { esc, tags, sourceLinks, spoiler, isHidden, normalize, bar, animateBars, pct, openModal, toast } from './ui.js';
import { copyLink } from './vehicles.js';

const TYPES = { 'easter-egg': 'Easter egg', 'lugar-oculto': 'Lugar oculto', misterio: 'Misterio', referencia: 'Referencia', teoria: 'Teoría', curiosidad: 'Curiosidad', evento: 'Evento' };
const STATUS = { confirmado: { name: 'Confirmado', color: '#3ddc84' }, comunidad: { name: 'Comunidad', color: '#ff8a3d' }, rumor: { name: 'Rumor / teoría', color: '#ff4d5e' } };

export function renderSecrets(view, param) {
  const d = P(); const list = DB.secrets;
  const state = { q: '', status: '', type: '', found: '' };
  view.classList.add('secrets-page');

  view.innerHTML = `
  <div class="files-hero"><div class="eyebrow" style="color:#c9b88f">Expedientes clasificados · Lo que Leonida esconde</div>
    <h1 style="margin:.2em 0">LEONIDA FILES</h1>
    <p>${list.length} expedientes entre easter eggs, lugares ocultos, referencias y teorías. Cada archivo lleva un sello: <strong style="color:${STATUS.confirmado.color}">HECHO CONFIRMADO</strong>, <strong style="color:${STATUS.comunidad.color}">COMUNIDAD</strong> (sin confirmación oficial) o <strong style="color:${STATUS.rumor.color}">RUMOR / TEORÍA</strong> (no lo tomes como cierto).</p>
    <div class="row" style="gap:16px;flex-wrap:wrap">${Object.entries(STATUS).map(([k, v]) => `<span class="small">${v.name}: <strong>${list.filter(s => s.status === k).length}</strong></span>`).join('')}</div>
    <div class="row-between small mt-1"><span id="sCount"></span></div><div id="sBar"></div></div>
  <div class="toolbar">
    <label class="sr-only" for="sq">Buscar</label><input id="sq" type="search" placeholder="Buscar secreto…">
    <div class="chips" role="group" aria-label="Fiabilidad">${['', ...Object.keys(STATUS)].map(s => `<button class="chip" data-ss="${s}" aria-pressed="${s === ''}">${s ? STATUS[s].name : 'Todos'}</button>`).join('')}</div>
    <label class="sr-only" for="stype">Tipo</label><select id="stype"><option value="">Todos los tipos</option>${Object.entries(TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
    <label class="sr-only" for="sfound">Estado</label><select id="sfound"><option value="">Todos</option><option value="yes">Descubiertos</option><option value="no">Por descubrir</option></select>
  </div>
  <div class="grid grid-auto" id="slist"></div>`;

  function header() {
    const n = list.filter(s => d.secrets[s.id]).length;
    view.querySelector('#sCount').textContent = `${n} de ${list.length} descubiertos (${pct(n, list.length)}%)`;
    view.querySelector('#sBar').innerHTML = bar(pct(n, list.length)); animateBars(view.querySelector('#sBar'));
  }
  function draw() {
    const q = normalize(state.q);
    const items = list.filter(s => (!state.status || s.status === state.status) && (!state.type || s.type === state.type)
      && (!state.found || (state.found === 'yes' ? d.secrets[s.id] : !d.secrets[s.id])) && (!q || (!isHidden(s.spoiler) && normalize(`${s.name} ${s.where} ${s.description}`).includes(q))));
    view.querySelector('#slist').innerHTML = items.length ? items.map(s => {
      const f = !!d.secrets[s.id]; const st = STATUS[s.status] || STATUS.rumor;
      const stamp = s.status in STATUS ? s.status : 'rumor';
      return `<article class="file-card ${f ? 'found' : ''}">
        <span class="stamp ${stamp}" aria-label="Fiabilidad: ${st.name}">${stamp === 'confirmado' ? 'Confirmado' : stamp === 'comunidad' ? 'Comunidad' : 'Rumor'}</span>
        <div class="case">EXP. Nº ${String(list.indexOf(s) + 1).padStart(3, '0')} · ${TYPES[s.type] || esc(s.type)}</div>
        ${spoiler(s.spoiler, `<h3 class="mt-1 mb-0" style="padding-right:110px">${esc(s.name)}</h3><p class="tiny muted">📍 ${esc(s.where || 'Ubicación sin confirmar')}</p><p class="small">${esc(s.description)}</p>`)}
        <div class="row">${tags(s.tags)}</div>
        <div class="item-actions"><button class="btn btn-xs ${f ? 'is-on' : ''}" data-sf="${s.id}" aria-pressed="${f}">${f ? '✓ Descubierto' : '👁 Marcar descubierto'}</button><a class="btn btn-xs" href="#/secretos/${s.id}">Detalles</a></div></article>`;
    }).join('') : '<div class="empty">Nada por aquí… prueba otros filtros.</div>';
  }
  header(); draw();
  view.querySelector('#sq').addEventListener('input', e => { state.q = e.target.value; draw(); });
  view.querySelector('#stype').addEventListener('change', e => { state.type = e.target.value; draw(); });
  view.querySelector('#sfound').addEventListener('change', e => { state.found = e.target.value; draw(); });
  view.querySelectorAll('[data-ss]').forEach(b => b.addEventListener('click', () => { state.status = b.dataset.ss; view.querySelectorAll('[data-ss]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); draw(); }));
  const toggle = id => { if (d.secrets[id]) delete d.secrets[id]; else { d.secrets[id] = new Date().toISOString(); toast('Secreto descubierto.', { type: 'success', icon: '👁', duration: 1800 }); } commit('secret'); header(); draw(); };
  view.querySelector('#slist').addEventListener('click', e => { const b = e.target.closest('[data-sf]'); if (b) toggle(b.dataset.sf); });

  if (param) {
    const s = byId('secrets', param);
    if (!s) toast('No existe ese secreto.', { type: 'error' });
    else {
      const body = openModal(spoiler(s.spoiler, esc(s.name)), spoiler(s.spoiler, `<p><span class="badge">${STATUS[s.status]?.name || esc(s.status)}</span> <span class="badge">${TYPES[s.type] || esc(s.type)}</span> ${tags(s.tags)}</p>
        <p><strong>Dónde:</strong> ${esc(s.where || 'Ubicación sin confirmar')}</p><p>${esc(s.description)}</p><p>${sourceLinks(s.sources)}</p>
        ${s.status === 'rumor' ? '<p class="small muted">⚠ Rumor o teoría: no está confirmado. Lo incluimos para que sepas qué se comenta, no como un hecho.</p>' : ''}`) +
        (() => { const rel = list.filter(o => o.id !== s.id && (o.type === s.type || (s.where && o.where === s.where)) && !isHidden(o.spoiler)).slice(0, 5);
          return rel.length ? `<h4 class="mt-2">Expedientes relacionados</h4><ul class="small">${rel.map(o => `<li><a href="#/secretos/${o.id}">${esc(o.name)}</a> <span class="muted">· ${STATUS[o.status]?.name || ''}</span></li>`).join('')}</ul>` : ''; })() +
        `<div class="modal-actions"><button class="btn" data-share>🔗 Copiar enlace</button><button class="btn btn-primary" data-found>${d.secrets[s.id] ? '✓ Descubierto (desmarcar)' : 'Marcar descubierto'}</button></div>`,
        { onClose: () => { if (location.hash === '#/secretos/' + s.id) history.replaceState(null, '', '#/secretos'); } });
      body.querySelector('[data-share]').addEventListener('click', () => copyLink('#/secretos/' + s.id));
      body.querySelector('[data-found]').addEventListener('click', e => { toggle(s.id); e.currentTarget.textContent = d.secrets[s.id] ? '✓ Descubierto (desmarcar)' : 'Marcar descubierto'; });
    }
  }
  return () => view.classList.remove('secrets-page');
}
