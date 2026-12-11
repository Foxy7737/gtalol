/**
 * admin.js — Editor LOCAL de datos.
 *
 * ⚠ No es un panel de administración seguro: no hay usuarios ni contraseñas y
 * los cambios solo se guardan en IndexedDB de ESTE navegador. Sirve para
 * corregir o ampliar tu copia y exportar los JSON para publicarlos después
 * (sustituyendo los archivos de /data). Un panel remoto real necesitaría un
 * servidor con autenticación.
 */
import { DB, ORIGINAL, OVERRIDDEN, DATASETS } from './data.js';
import { setOverride, deleteOverride, logAdmin, adminLog } from './storage.js';
import { esc, toast, confirmDialog, downloadJSON, pickJSONFile, normalize, slug, TAG_LIST, fmtDate } from './ui.js';
import { buildIndex } from './search.js';

const LABELS = { vehicles: 'Vehículos', weapons: 'Armas', missions: 'Misiones', news: 'Noticias', characters: 'Personajes', collectibles: 'Coleccionables', locations: 'Lugares y condados', sources: 'Fuentes', secrets: 'Secretos', trophies: 'Trofeos', completion: 'Bloques del 100 %', guide: 'Guía (objeto)', meta: 'Metadatos (objeto)' };
const TAGS = TAG_LIST;

/** Revisa la calidad de los datos: ids, duplicados, etiquetas, fuentes y spoilers. */
export function validateData() {
  const issues = [];
  const srcIds = new Set((DB.sources || []).map(s => String(s.id)));
  for (const [name, data] of Object.entries(DB)) {
    if (!Array.isArray(data)) continue;
    const seen = new Set();
    data.forEach((it, i) => {
      const where = `${LABELS[name] || name} › ${it && (it.name || it.title || it.id) || '#' + i}`;
      if (!it || typeof it.id !== 'string' || !it.id) { issues.push({ lvl: 'error', where, msg: 'Sin «id» de texto.' }); return; }
      if (seen.has(it.id)) issues.push({ lvl: 'error', where, msg: `Id duplicado «${it.id}».` }); seen.add(it.id);
      if (Array.isArray(it.tags)) it.tags.filter(t => !TAG_LIST.includes(t)).forEach(t => issues.push({ lvl: 'warn', where, msg: `Etiqueta desconocida «${t}».` }));
      if (name !== 'sources' && 'sources' in it) {
        if (!Array.isArray(it.sources) || !it.sources.length) issues.push({ lvl: 'warn', where, msg: 'Sin fuentes.' });
        else it.sources.filter(s => !srcIds.has(String(s))).forEach(s => issues.push({ lvl: 'error', where, msg: `Fuente inexistente «${s}».` }));
      }
      if ('spoiler' in it && ![0, 1, 2].includes(it.spoiler)) issues.push({ lvl: 'warn', where, msg: `Nivel de spoiler no válido (${it.spoiler}).` });
      if (name === 'locations' && it.region && !data.some(r => r.id === it.region && r.kind === 'region')) issues.push({ lvl: 'error', where, msg: `Condado inexistente «${it.region}».` });
    });
  }
  return issues;
}

export function renderAdmin(view) {
  let ds = 'vehicles';
  let selId = null;
  let q = '';

  view.innerHTML = `
  <div class="page-head"><div><div class="eyebrow">Herramienta avanzada</div><h1>Editor local de datos</h1></div></div>
  <div class="callout danger mb-2"><span class="callout-ico">🔓</span><div><strong>No es un panel de administración seguro.</strong>
    <p class="mb-0">Los cambios se guardan solo en este navegador (IndexedDB) y cualquiera con acceso a este dispositivo puede verlos o editarlos. Para publicar cambios, exporta el JSON y sustituye el archivo correspondiente de <code>/data</code> antes de desplegar. Un panel remoto de verdad necesita un servidor con autenticación. Respeta las reglas: no inventes datos y marca su fiabilidad con etiquetas y fuentes.</p></div></div>
  <div class="toolbar">
    <label class="field" for="adDs" style="min-width:220px">Conjunto de datos<select id="adDs">${Object.keys(DATASETS).map(k => `<option value="${k}">${LABELS[k] || k}</option>`).join('')}</select></label>
    <span id="adState"></span>
    <span class="row" style="margin-left:auto"><button class="btn btn-sm" id="adExport">⬇ Exportar JSON</button><button class="btn btn-sm" id="adImport">⬆ Importar JSON</button><button class="btn btn-sm btn-danger" id="adRestore">Restaurar original</button></span>
  </div>
  <div class="grid" style="grid-template-columns:320px minmax(0,1fr)" id="adLayout">
    <div class="card card-tight" id="adLeft"></div>
    <div class="card" id="adRight"></div>
  </div>
  <div class="grid grid-2 mt-2">
    <section class="card"><div class="row-between"><h2 class="mb-0">Validación de datos</h2><button class="btn btn-sm" id="adValidate">Revisar ahora</button></div><div id="adIssues" class="mt-1"><p class="small muted">Comprueba ids, duplicados, etiquetas, fuentes, spoilers y condados de todos los conjuntos.</p></div></section>
    <section class="card"><h2>Cambios pendientes de publicar</h2><div id="adPending"></div>
      <div class="row mt-1"><button class="btn btn-sm" id="adBackup">⬇ Copia de seguridad completa</button></div>
      <p class="tiny muted mt-1">Antes de importar o restaurar se descarga automáticamente una copia del conjunto actual. <strong>Leonida News</strong> se actualiza a mano: edita el conjunto «Noticias» (fecha, fuente y etiqueta de fiabilidad), exporta <code>news.json</code> y súbelo a <code>/data</code> antes de desplegar. Nunca publiques noticias sin fuente.</p></section>
  </div>
  <section class="card mt-2"><div class="row-between"><h2 class="mb-0">Historial de cambios (este navegador)</h2><button class="btn btn-xs" id="adLogExport">Exportar historial</button></div><div id="adLog" class="mt-1"></div></section>`;

  const left = view.querySelector('#adLeft'); const right = view.querySelector('#adRight');
  const isList = () => Array.isArray(DB[ds]);
  const label = it => it.name || it.title || it.id;

  function state() {
    view.querySelector('#adState').innerHTML = OVERRIDDEN.has(ds) ? '<span class="badge badge-pending">Usando tu edición local</span>' : '<span class="badge">Datos originales</span>';
  }

  async function persist(data, msg) {
    const before = DB[ds];
    DB[ds] = data; OVERRIDDEN.add(ds);
    try {
      await setOverride(ds, data); toast(msg || 'Guardado en este navegador.', { type: 'success', duration: 1800 });
      // El historial guarda la versión anterior para poder recuperarla
      await logAdmin({ ds, action: msg || 'Guardado', item: selId, count: Array.isArray(data) ? data.length : null, previous: before });
    } catch (e) { toast('No se pudo guardar en IndexedDB: ' + e.message, { type: 'error' }); }
    buildIndex(); state(); drawPending(); drawLog();
  }
  const backupCurrent = () => downloadJSON(DB[ds], `copia-${ds}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`);
  function drawPending() {
    const list = [...OVERRIDDEN];
    view.querySelector('#adPending').innerHTML = list.length ? `<ul class="small">${list.map(n => `<li><strong>${LABELS[n] || n}</strong> → exporta y sustituye <code>${esc(DATASETS[n])}</code></li>`).join('')}</ul>` : '<p class="small muted">No hay ediciones locales: todo usa los archivos publicados.</p>';
  }
  let logCache = [];
  async function drawLog() {
    logCache = (await adminLog()).reverse();
    const box = view.querySelector('#adLog');
    box.innerHTML = logCache.length ? `<div class="table-wrap"><table class="table small"><thead><tr><th scope="col">Fecha</th><th scope="col">Conjunto</th><th scope="col">Acción</th><th scope="col">Elemento</th><th scope="col"></th></tr></thead><tbody>
      ${logCache.slice(0, 50).map((l, i) => `<tr><td>${esc(new Date(l.date).toLocaleString('es-ES'))}</td><td>${esc(LABELS[l.ds] || l.ds)}</td><td>${esc(l.action)}</td><td>${esc(l.item || '—')}</td><td>${l.previous ? `<button class="btn btn-xs" data-undo="${i}">Volver a la versión anterior</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="small muted">Sin cambios registrados.</p>';
  }
  view.querySelector('#adLog').addEventListener('click', async e => {
    const b = e.target.closest('[data-undo]'); if (!b) return;
    const l = logCache[Number(b.dataset.undo)]; if (!l || !l.previous) return;
    if (!(await confirmDialog(`Se restaurará «${LABELS[l.ds] || l.ds}» tal como estaba antes de este cambio (${new Date(l.date).toLocaleString('es-ES')}).`, { title: 'Deshacer cambio', okText: 'Restaurar' }))) return;
    ds = l.ds; view.querySelector('#adDs').value = ds; selId = null;
    await persist(structuredClone(l.previous), 'Versión anterior restaurada'); drawLeft(); drawRight();
  });
  view.querySelector('#adValidate').addEventListener('click', () => {
    const issues = validateData(); const errs = issues.filter(i => i.lvl === 'error').length;
    view.querySelector('#adIssues').innerHTML = issues.length ? `<p class="small"><strong>${errs}</strong> errores y <strong>${issues.length - errs}</strong> avisos.</p><ul class="small" style="max-height:260px;overflow:auto">${issues.slice(0, 200).map(i => `<li>${i.lvl === 'error' ? '⛔' : '⚠'} <strong>${esc(i.where)}</strong>: ${esc(i.msg)}</li>`).join('')}</ul>` : '<p class="small">✅ Sin problemas detectados.</p>';
  });
  view.querySelector('#adBackup').addEventListener('click', () => downloadJSON({ app: 'leonida-hub', kind: 'data-backup', date: new Date().toISOString(), data: DB }, `leonida-hub-datos-${new Date().toISOString().slice(0, 10)}.json`));
  view.querySelector('#adLogExport').addEventListener('click', async () => downloadJSON((await adminLog()).map(({ previous, ...rest }) => rest), 'leonida-hub-historial-admin.json'));

  function drawLeft() {
    if (!isList()) { left.innerHTML = `<p class="small">«${LABELS[ds]}» es un objeto único: edítalo como JSON en el panel de la derecha.</p>`; return; }
    const nq = normalize(q);
    const items = DB[ds].filter(it => !nq || normalize(`${label(it)} ${it.id}`).includes(nq));
    left.innerHTML = `<div class="row mb-1"><input id="adQ" type="search" placeholder="Buscar…" value="${esc(q)}" aria-label="Buscar elemento" style="flex:1"><button class="btn btn-sm btn-primary" id="adNew">＋ Nuevo</button></div>
      <p class="tiny muted">${items.length} de ${DB[ds].length}</p>
      <div class="admin-list" role="listbox" aria-label="Elementos">${items.map(it => `<div class="admin-item ${it.id === selId ? 'sel' : ''}" role="option" tabindex="0" aria-selected="${it.id === selId}" data-id="${esc(it.id)}"><span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(label(it))}</span><span class="tiny muted">${esc(it.id)}</span></div>`).join('')}</div>`;
    const qi = left.querySelector('#adQ');
    qi.addEventListener('input', () => { q = qi.value; drawLeft(); const n = left.querySelector('#adQ'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); });
    left.querySelector('#adNew').addEventListener('click', newItem);
    left.querySelectorAll('[data-id]').forEach(el => {
      el.addEventListener('click', () => { selId = el.dataset.id; drawLeft(); drawRight(); });
      el.addEventListener('keydown', e => { if (e.key === 'Enter') { selId = el.dataset.id; drawLeft(); drawRight(); } });
    });
  }

  /** Formulario genérico a partir de las claves del elemento. */
  function fieldFor(k, v) {
    const id = 'af-' + k;
    if (k === 'tags') return `<fieldset class="field"><legend>Etiquetas de fiabilidad</legend><div class="chips">${TAGS.map(t => `<label class="check small"><input type="checkbox" data-tag="${t}" ${Array.isArray(v) && v.includes(t) ? 'checked' : ''}> ${t}</label>`).join('')}</div></fieldset>`;
    if (typeof v === 'boolean') return `<label class="check"><input type="checkbox" id="${id}" data-k="${k}" data-t="bool" ${v ? 'checked' : ''}> ${esc(k)}</label>`;
    if (typeof v === 'number' || (v === null && /price|speed|handling|order|chapter|total|need|spoiler|min|max|seats|hideouts|acceleration|braking/.test(k))) return `<label class="field" for="${id}">${esc(k)}<input id="${id}" type="number" step="any" data-k="${k}" data-t="num" value="${v ?? ''}" placeholder="vacío = pendiente de verificar"></label>`;
    if (v !== null && typeof v === 'object') return `<label class="field" for="${id}">${esc(k)} <small>(JSON)</small><textarea id="${id}" class="code" data-k="${k}" data-t="json" rows="${Math.min(10, JSON.stringify(v, null, 2).split('\n').length + 1)}">${esc(JSON.stringify(v, null, 2))}</textarea></label>`;
    const long = typeof v === 'string' && v.length > 70;
    return `<label class="field" for="${id}">${esc(k)}${long ? `<textarea id="${id}" data-k="${k}" data-t="str" rows="3">${esc(v)}</textarea>` : `<input id="${id}" type="text" data-k="${k}" data-t="str" value="${esc(v ?? '')}" ${k === 'id' ? 'required' : ''} placeholder="${v === null ? 'vacío = pendiente de verificar' : ''}">`}</label>`;
  }

  function drawRight() {
    if (!isList()) {
      right.innerHTML = `<h2>${LABELS[ds]}</h2><label class="field" for="adObj">JSON<textarea id="adObj" class="code" rows="24" spellcheck="false">${esc(JSON.stringify(DB[ds], null, 2))}</textarea></label>
        <div class="modal-actions"><button class="btn btn-primary" id="adSaveObj">Guardar</button></div>`;
      right.querySelector('#adSaveObj').addEventListener('click', () => {
        try { const obj = JSON.parse(right.querySelector('#adObj').value); if (typeof obj !== 'object' || Array.isArray(obj)) throw new Error('Debe ser un objeto JSON.'); persist(obj); }
        catch (e) { toast('JSON no válido: ' + e.message, { type: 'error' }); }
      });
      return;
    }
    const it = DB[ds].find(x => x.id === selId);
    if (!it) { right.innerHTML = '<div class="empty">Selecciona un elemento o crea uno nuevo.</div>'; return; }
    right.innerHTML = `<div class="row-between"><h2 class="mb-0">${esc(label(it))}</h2><div class="chips" role="group" aria-label="Modo de edición"><button class="chip" data-mode="form" aria-pressed="true">Formulario</button><button class="chip" data-mode="json" aria-pressed="false">JSON</button></div></div>
      <form id="adForm" class="stack mt-2" novalidate>${Object.entries(it).map(([k, v]) => fieldFor(k, v)).join('')}</form>
      <div id="adJsonWrap" hidden><textarea id="adJson" class="code w-100" rows="22" spellcheck="false" aria-label="JSON del elemento"></textarea></div>
      <div class="modal-actions"><button class="btn btn-danger" id="adDel">Borrar</button><button class="btn" id="adDup">Duplicar</button><button class="btn btn-primary" id="adSave">Guardar cambios</button></div>`;
    let mode = 'form';
    const form = right.querySelector('#adForm'); const jsonWrap = right.querySelector('#adJsonWrap'); const json = right.querySelector('#adJson');
    right.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => {
      if (b.dataset.mode === mode) return;
      if (b.dataset.mode === 'json') { const o = readForm(it); if (!o) return; json.value = JSON.stringify(o, null, 2); }
      mode = b.dataset.mode; form.hidden = mode !== 'form'; jsonWrap.hidden = mode !== 'json';
      right.querySelectorAll('[data-mode]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    }));
    right.querySelector('#adSave').addEventListener('click', () => {
      let obj;
      if (mode === 'json') { try { obj = JSON.parse(json.value); } catch (e) { return toast('JSON no válido: ' + e.message, { type: 'error' }); } }
      else obj = readForm(it);
      if (!obj) return;
      if (!obj.id || typeof obj.id !== 'string') return toast('El campo «id» es obligatorio.', { type: 'error' });
      if (obj.id !== it.id && DB[ds].some(x => x.id === obj.id)) return toast('Ya existe un elemento con ese id.', { type: 'error' });
      const data = DB[ds].map(x => x.id === it.id ? obj : x);
      selId = obj.id; persist(data); drawLeft(); drawRight();
    });
    right.querySelector('#adDup').addEventListener('click', () => {
      const copy = structuredClone(it); let n = 2; while (DB[ds].some(x => x.id === `${it.id}-${n}`)) n++;
      copy.id = `${it.id}-${n}`; if (copy.name) copy.name += ' (copia)'; if (copy.title) copy.title += ' (copia)';
      const data = [...DB[ds]]; data.splice(DB[ds].indexOf(it) + 1, 0, copy); selId = copy.id; persist(data, 'Elemento duplicado.'); drawLeft(); drawRight();
    });
    right.querySelector('#adDel').addEventListener('click', async () => {
      if (!(await confirmDialog(`¿Borrar «${esc(label(it))}» de tu copia local? Puedes recuperarlo con «Restaurar original».`, { title: 'Borrar elemento', okText: 'Borrar', danger: true }))) return;
      selId = null; persist(DB[ds].filter(x => x.id !== it.id), 'Elemento borrado.'); drawLeft(); drawRight();
    });
  }

  function readForm(orig) {
    const form = right.querySelector('#adForm'); const out = {};
    for (const k of Object.keys(orig)) {
      if (k === 'tags') { out.tags = [...form.querySelectorAll('[data-tag]:checked')].map(c => c.dataset.tag); continue; }
      const el = form.querySelector(`[data-k="${k}"]`); if (!el) { out[k] = orig[k]; continue; }
      const t = el.dataset.t;
      if (t === 'bool') out[k] = el.checked;
      else if (t === 'num') out[k] = el.value === '' ? null : Number(el.value);
      else if (t === 'json') { try { out[k] = JSON.parse(el.value || 'null'); } catch { el.focus(); toast(`El campo «${k}» no es JSON válido.`, { type: 'error' }); return null; } }
      else out[k] = el.value.trim() === '' ? null : el.value.trim();
    }
    return out;
  }

  /** Plantilla de un elemento nuevo: mismas claves que el primero, vacías. */
  function newItem() {
    const base = DB[ds][0] || { id: '', name: '' };
    const blank = {};
    for (const [k, v] of Object.entries(base)) blank[k] = Array.isArray(v) ? [] : typeof v === 'boolean' ? false : (v && typeof v === 'object') ? {} : null;
    if ('kind' in base) blank.kind = 'place';
    blank.tags = ['SIN CONFIRMAR'];
    if ('spoiler' in base) blank.spoiler = 0;
    let id = 'nuevo'; let n = 1; while (DB[ds].some(x => x.id === id)) id = 'nuevo-' + (++n);
    blank.id = id; if ('name' in base) blank.name = 'Nuevo elemento'; if ('title' in base) blank.title = 'Nuevo elemento';
    if ('date' in base) blank.date = new Date().toISOString().slice(0, 10);
    selId = id; persist([...DB[ds], blank], 'Elemento creado: completa sus campos.'); drawLeft(); drawRight();
  }

  view.querySelector('#adDs').addEventListener('change', e => { ds = e.target.value; selId = null; q = ''; state(); drawLeft(); drawRight(); });
  view.querySelector('#adExport').addEventListener('click', () => downloadJSON(DB[ds], DATASETS[ds].split('/').pop()));
  view.querySelector('#adImport').addEventListener('click', async () => {
    try {
      const data = await pickJSONFile(); if (data == null) return;
      if (Array.isArray(ORIGINAL[ds]) !== Array.isArray(data)) throw new Error(Array.isArray(ORIGINAL[ds]) ? 'Este conjunto debe ser una lista JSON ([…]).' : 'Este conjunto debe ser un objeto JSON ({…}).');
      if (Array.isArray(data) && data.some(x => !x || typeof x.id !== 'string')) throw new Error('Cada elemento necesita un «id» de texto.');
      if (!(await confirmDialog(`Se sustituirá «${LABELS[ds]}» por el archivo importado${Array.isArray(data) ? ` (${data.length} elementos)` : ''}. Antes se descargará una copia de seguridad del conjunto actual.`, { title: 'Importar datos', okText: 'Importar' }))) return;
      backupCurrent(); selId = null; await persist(data, 'Datos importados.'); drawLeft(); drawRight();
    } catch (e) { toast(e.message, { type: 'error' }); }
  });
  view.querySelector('#adRestore').addEventListener('click', async () => {
    if (!OVERRIDDEN.has(ds)) return toast('Este conjunto ya usa los datos originales.');
    if (!(await confirmDialog(`Se descartarán tus ediciones de «${LABELS[ds]}» y se volverá a usar el archivo original.`, { title: 'Restaurar original', okText: 'Restaurar', danger: true }))) return;
    backupCurrent();
    await logAdmin({ ds, action: 'Restaurado el original', previous: DB[ds] });
    await deleteOverride(ds); DB[ds] = structuredClone(ORIGINAL[ds]); OVERRIDDEN.delete(ds); buildIndex();
    selId = null; state(); drawLeft(); drawRight(); drawPending(); drawLog(); toast('Datos originales restaurados.', { type: 'success' });
  });

  const mq = matchMedia('(max-width: 1000px)');
  const fit = () => { view.querySelector('#adLayout').style.gridTemplateColumns = mq.matches ? '1fr' : '320px minmax(0,1fr)'; };
  fit(); mq.addEventListener('change', fit);
  state(); drawLeft(); drawRight(); drawPending(); drawLog();
  return () => mq.removeEventListener('change', fit);
}
export { slug };
