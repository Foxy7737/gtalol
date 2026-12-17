/**
 * games.js — Gestor de partidas (perfiles independientes).
 * Cada partida guarda su propio progreso: misiones, trofeos, vehículos,
 * coleccionables, notas, diario… Nunca se mezclan datos entre partidas.
 * También genera tarjetas de progreso compartibles (imagen PNG local).
 */
import { DB } from './data.js';
import { store, activeProfile, listProfiles, createProfile, switchProfile, renameProfile, deleteProfile, duplicateProfile, exportProfile, importProfile, commit, P } from './storage.js';
import { esc, fmtDate, fmtNum, toast, confirmDialog, formDialog, downloadJSON, pickJSONFile, openModal, currentChapter, bar, animateBars } from './ui.js';
import { levelInfo, ACHIEVEMENTS } from './achievements.js';
import { computeProgress } from './progress.js';

const n = o => Object.keys(o || {}).length;
const hoursOf = d => Math.round((d.hours || []).reduce((s, h) => s + (Number(h.hours) || 0), 0) * 10) / 10;
const PLAT = { ps: 'PlayStation 5', xbox: 'Xbox Series X|S', pro: 'PS5 Pro', cloud: 'Xbox Cloud Gaming' };

export function renderGames(view) {
  view.innerHTML = '<div id="gRoot"></div>';
  const root = view.querySelector('#gRoot');
  const draw = () => {
    const act = activeProfile();
    const list = listProfiles();
    root.innerHTML = `
    <div class="page-head"><div><div class="eyebrow">Tu partida</div><h1>Partidas</h1>
    <p>Crea una partida por cada run (primera vuelta, 100 %, otra plataforma…). Cada una tiene su progreso <strong>independiente</strong>.</p></div>
    <div class="row"><button class="btn btn-primary" data-g="new">＋ Nueva partida</button><button class="btn" data-g="import">⬆ Importar partida</button></div></div>
    <div class="grid grid-auto stagger">${list.map(p => {
      const d = p.data; const g = d.game || {}; const on = p.id === act.id;
      const lvl = levelInfo(d);
      return `<article class="card ${on ? 'card-neon' : 'card-hover'}" aria-label="Partida ${esc(p.name)}">
        <div class="row-between"><h2 class="mb-0">${esc(p.name)}</h2>${on ? '<span class="badge badge-ok">Activa</span>' : ''}</div>
        <p class="tiny muted">${PLAT[g.platform] || 'Plataforma sin indicar'} · empezada ${g.startDate ? fmtDate(g.startDate) : 'sin fecha'} · creada ${fmtDate(p.created)}</p>
        <table class="small"><tbody>
          <tr><td>Capítulo actual</td><td class="num">${g.chapter ? g.chapter : 'Auto (' + autoChapter(d) + ')'}</td></tr>
          <tr><td>Horas jugadas</td><td class="num">${fmtNum(hoursOf(d))} h</td></tr>
          <tr><td>Misiones</td><td class="num">${n(d.missions)} / ${DB.missions.length}</td></tr>
          <tr><td>Trofeos</td><td class="num">${n(d.trophies)} / ${DB.trophies.length}</td></tr>
          <tr><td>Vehículos</td><td class="num">${n(d.vehicles.owned)} / ${DB.vehicles.length}</td></tr>
          <tr><td>Coleccionables</td><td class="num">${fmtNum(Object.values(d.collectibles).reduce((s, v) => s + (Number(v) || 0), 0))}</td></tr>
          <tr><td>Nivel web</td><td class="num">${lvl.level} · ${esc(lvl.rank.name)}</td></tr>
        </tbody></table>
        <div class="row mt-1">
          ${on ? '' : `<button class="btn btn-sm btn-primary" data-g="use" data-id="${esc(p.id)}">Usar</button>`}
          <button class="btn btn-sm" data-g="edit" data-id="${esc(p.id)}">✎ Editar</button>
          <button class="btn btn-sm" data-g="dup" data-id="${esc(p.id)}">⧉ Duplicar</button>
          <button class="btn btn-sm" data-g="export" data-id="${esc(p.id)}">⬇ Exportar</button>
          <button class="btn btn-sm btn-danger" data-g="del" data-id="${esc(p.id)}" ${list.length < 2 ? 'disabled title="Necesitas al menos una partida"' : ''}>Eliminar</button>
        </div></article>`;
    }).join('')}</div>

    <div class="grid grid-2 mt-3">
      <div class="card"><h2>Comparar partidas</h2>${list.length < 2 ? '<p class="muted small">Crea otra partida para compararlas.</p>' : `<div class="table-wrap"><table><thead><tr><th>Partida</th><th class="num">Misiones</th><th class="num">Trofeos</th><th class="num">Vehículos</th><th class="num">Horas</th></tr></thead><tbody>
        ${list.map(p => `<tr><td>${esc(p.name)}</td><td class="num">${n(p.data.missions)}</td><td class="num">${n(p.data.trophies)}</td><td class="num">${n(p.data.vehicles.owned)}</td><td class="num">${fmtNum(hoursOf(p.data))}</td></tr>`).join('')}</tbody></table></div>`}
        <p class="tiny muted mt-1">Para comparar con amigos sin servidor: exporta tu partida y que la importen (se añade como partida nueva, sin tocar la suya).</p></div>
      <div class="card"><h2>Tarjeta de progreso</h2><p class="small">Genera una imagen con tu nivel y avance de la partida activa para compartirla. Se crea en tu navegador; tú decides si la publicas.</p>
        <button class="btn btn-sunset" data-g="card">🖼 Crear tarjeta</button></div>
    </div>`;
    animateBars(view);
  };
  draw();

  root.addEventListener('click', async e => {
    const b = e.target.closest('[data-g]'); if (!b) return;
    const id = b.dataset.id; const a = b.dataset.g;
    if (a === 'new') {
      const r = await gameForm('Nueva partida', {});
      if (!r) return;
      createProfile(r.name); applyForm(activeProfile(), r); commit('game'); draw();
    }
    if (a === 'use') { switchProfile(id); }
    if (a === 'edit') {
      const p = store.list[id];
      const r = await gameForm('Editar partida', { name: p.name, ...p.data.game });
      if (!r) return;
      renameProfile(id, r.name); applyForm(p, r); commit('game'); draw(); toast('Partida guardada.', { type: 'success', duration: 1500 });
    }
    if (a === 'dup') { duplicateProfile(id); draw(); toast('Partida duplicada.', { type: 'success' }); }
    if (a === 'export') { const p = store.list[id]; downloadJSON(exportProfile(id), `leonida-partida-${p.name.replace(/[^\w-]+/g, '_')}.json`); P().stats.exports = (P().stats.exports || 0) + 1; commit('export'); }
    if (a === 'import') {
      try { const obj = await pickJSONFile(); if (!obj) return; importProfile(obj); draw(); toast('Partida importada como partida nueva.', { type: 'success' }); }
      catch (err) { toast(err.message, { type: 'error' }); }
    }
    if (a === 'del') {
      const p = store.list[id];
      if (await confirmDialog(`Se borrará la partida <strong>${esc(p.name)}</strong> con todo su progreso. Esta acción no se puede deshacer (exporta antes si quieres conservarla).`, { title: 'Eliminar partida', okText: 'Eliminar', danger: true })) { deleteProfile(id); draw(); }
    }
    if (a === 'card') shareCard();
  });
}

function autoChapter(d) {
  for (let c = 1; c <= 5; c++) if (DB.missions.some(m => m.chapter === c && !d.missions[m.id])) return c;
  return 5;
}

function gameForm(title, v) {
  return formDialog(title, [
    { name: 'name', label: 'Nombre', required: true, value: v.name || '', placeholder: 'Ej.: Primera partida' },
    { name: 'platform', label: 'Plataforma', type: 'select', value: v.platform || 'ps', options: Object.entries(PLAT).map(([value, label]) => ({ value, label })) },
    { name: 'startDate', label: 'Fecha de inicio', type: 'date', value: v.startDate || '' },
    { name: 'chapter', label: 'Capítulo actual', type: 'select', value: String(v.chapter || ''), options: [{ value: '', label: 'Automático (primer capítulo con misiones pendientes)' }, ...[1, 2, 3, 4, 5].map(c => ({ value: String(c), label: 'Capítulo ' + c }))], help: 'Se usa para el modo de spoilers «Hasta mi capítulo» y las recomendaciones.' }
  ]);
}
function applyForm(p, r) {
  p.data.game = { platform: r.platform || null, startDate: /^\d{4}-\d{2}-\d{2}$/.test(r.startDate) ? r.startDate : null, chapter: r.chapter ? Number(r.chapter) : null };
}

/** Dibuja una tarjeta 1200×630 en un canvas y permite descargarla o compartirla. */
export function shareCard() {
  const p = activeProfile(); const d = p.data; const lvl = levelInfo(d); const { cats, overall } = computeProgress();
  const c = document.createElement('canvas'); c.width = 1200; c.height = 630;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 630); g.addColorStop(0, '#1a0633'); g.addColorStop(.55, '#6a1b6e'); g.addColorStop(1, '#ff8a3d');
  x.fillStyle = g; x.fillRect(0, 0, 1200, 630);
  x.fillStyle = 'rgba(255,210,63,.9)'; x.beginPath(); x.arc(960, 470, 150, Math.PI, 0); x.fill();
  x.fillStyle = 'rgba(8,3,18,.55)'; x.fillRect(0, 520, 1200, 110);
  x.fillStyle = '#fff'; x.font = 'bold 30px system-ui, sans-serif'; x.fillText('LEONIDA HUB · tarjeta de progreso', 60, 80);
  x.font = '900 72px "Arial Black", system-ui, sans-serif'; x.fillText(p.name.slice(0, 22), 60, 175);
  x.font = 'bold 34px system-ui, sans-serif'; x.fillText(`Nivel ${lvl.level} · ${lvl.rank.name}${lvl.prestige ? ' · Prestigio ' + lvl.prestige : ''}`, 60, 235);
  // Vitrina de insignias (hasta 6 emojis elegidos por el jugador)
  const shown = (d.showcase || []).map(id => ACHIEVEMENTS.find(a => a.id === id && d.achievements[id])).filter(Boolean).slice(0, 6);
  if (shown.length) { x.font = '54px system-ui, "Segoe UI Emoji", sans-serif'; shown.forEach((a, i) => x.fillText(a.icon, 720 + (i % 3) * 120, 120 + Math.floor(i / 3) * 90)); }
  x.font = '28px system-ui, sans-serif';
  const rows = [['Registrado en la web', overall + ' %'], ['Misiones', `${cats.missions.have}/${cats.missions.total}`], ['Trofeos', `${cats.trophies.have}/${cats.trophies.total}`], ['Vehículos', `${cats.vehicles.have}/${cats.vehicles.total}`], ['Capítulo', String(currentChapter())]];
  rows.forEach(([k, v], i) => { x.fillStyle = 'rgba(255,255,255,.8)'; x.fillText(k, 60, 300 + i * 44); x.fillStyle = '#fff'; x.fillText(v, 420, 300 + i * 44); });
  x.fillStyle = 'rgba(255,255,255,.85)'; x.font = '22px system-ui, sans-serif';
  x.fillText('Web de fans no oficial · sin relación con Rockstar Games · leonida-web-gta6.vercel.app', 60, 585);
  const body = openModal('Tarjeta de progreso', `<div class="share-preview"></div><p class="tiny muted mt-1">Solo incluye lo que ves. No contiene datos personales más allá del nombre de la partida.</p>
    <div class="modal-actions"><button class="btn" data-s="dl">⬇ Descargar PNG</button><button class="btn btn-primary" data-s="share">Compartir…</button></div>`, { wide: true });
  body.querySelector('.share-preview').appendChild(c);
  const toBlob = () => new Promise(r => c.toBlob(r, 'image/png'));
  body.querySelector('[data-s="dl"]').addEventListener('click', async () => { const blob = await toBlob(); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'leonida-hub-progreso.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); });
  body.querySelector('[data-s="share"]').addEventListener('click', async () => {
    const blob = await toBlob(); const file = new File([blob], 'leonida-hub-progreso.png', { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: 'Mi progreso en Leonida Hub' }); } catch { /* cancelado */ } }
    else toast('Tu navegador no permite compartir imágenes directamente: descárgala y compártela tú.', { duration: 5000 });
  });
}
