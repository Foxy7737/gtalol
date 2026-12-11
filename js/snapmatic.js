/**
 * snapmatic.js — Galería personal de capturas («Snapmatic» de Leonida Hub).
 * - Las imágenes se guardan SOLO en este navegador (IndexedDB, almacén «photos»),
 *   reducidas a 1600 px y en WebP/JPEG. Nunca se suben a ningún servidor.
 * - Muestra las fotos de la galería propia ('snap') y las del teléfono ('gallery').
 *   Las capturas del garaje y del diario se gestionan en su sección.
 * - Postales: dibuja la foto con un marco y texto en un <canvas> y la descarga en PNG.
 */
import { DB, regions } from './data.js';
import { putPhoto, allPhotos, deletePhoto } from './storage.js';
import { esc, uid, fmtDate, formDialog, confirmDialog, toast, pickImage, openModal, closeModal } from './ui.js';
import { grantXP } from './achievements.js';

const OWNERS = ['snap', 'gallery'];
let snapState = { album: '', fav: false, sort: 'new' };
let urls = [];
const freeUrls = () => { urls.forEach(u => URL.revokeObjectURL(u)); urls = []; };

export async function renderSnapmatic(view) {
  freeUrls();
  const st = snapState;
  const all = (await allPhotos()).filter(p => OWNERS.includes(p.owner) && p.blob);
  if (!view.isConnected) return;
  const albums = [...new Set(all.map(p => p.album).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  let list = all.filter(p => (!st.album || p.album === st.album) && (!st.fav || p.fav));
  list.sort(st.sort === 'old' ? (a, b) => (a.created || '').localeCompare(b.created || '') : st.sort === 'title' ? (a, b) => (a.title || '').localeCompare(b.title || '', 'es') : (a, b) => (b.created || '').localeCompare(a.created || ''));
  const regs = regions();
  view.innerHTML = `
  <div class="page-head"><div><div class="eyebrow">Entretenimiento</div><h1>Snapmatic</h1>
    <p>Tu galería de capturas del juego: álbumes, etiquetas de condado y vehículo, favoritas y postales. Se guarda solo en este dispositivo.</p></div>
    <button class="btn btn-primary" type="button" id="sUp">📷 Subir captura</button></div>
  <div class="callout info mb-2"><span class="callout-ico">🔒</span><p>Las fotos no salen de tu navegador: no se publican ni se sincronizan. Si borras los datos del sitio, se pierden. Formatos: JPG, PNG, WebP o GIF de hasta 10 MB (se reducen a 1600 px).</p></div>
  <div class="row mb-2" style="flex-wrap:wrap;gap:8px">
    <label class="sr-only" for="sAlb">Álbum</label><select id="sAlb" style="max-width:220px"><option value="">Todos los álbumes (${all.length})</option>${albums.map(a => `<option value="${esc(a)}" ${st.album === a ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select>
    <label class="sr-only" for="sSort">Ordenar</label><select id="sSort" style="max-width:200px">${[['new', 'Más recientes'], ['old', 'Más antiguas'], ['title', 'Por título']].map(([v, l]) => `<option value="${v}" ${st.sort === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <label class="check"><input type="checkbox" id="sFav" ${st.fav ? 'checked' : ''}> Solo favoritas</label>
  </div>
  <ul class="snap-grid" id="sGrid">${list.map(p => {
    const u = URL.createObjectURL(p.blob); urls.push(u);
    const r = regs.find(x => x.id === p.region); const v = (DB.vehicles || []).find(x => x.id === p.vehicle);
    return `<li class="snap"><button type="button" class="snap-img" data-open="${p.id}" aria-label="Abrir ${esc(p.title || 'captura')}"><img src="${u}" alt="${esc(p.title || 'Captura del juego')}" loading="lazy" decoding="async"></button>
      <div class="snap-meta"><strong>${esc(p.title || 'Sin título')}</strong><small class="muted" style="display:block">${fmtDate(p.created)}${p.album ? ' · ' + esc(p.album) : ''}${r ? ' · ' + esc(r.name) : ''}${v ? ' · ' + esc(v.name) : ''}</small></div>
      <button class="icon-btn snap-fav" type="button" data-fav="${p.id}" aria-pressed="${!!p.fav}" aria-label="${p.fav ? 'Quitar de favoritas' : 'Marcar como favorita'}">${p.fav ? '★' : '☆'}</button></li>`;
  }).join('') || `<li class="empty" style="grid-column:1/-1"><p>${all.length ? 'No hay fotos con este filtro.' : 'Aún no hay capturas. Sube la primera.'}</p></li>`}</ul>`;

  const rerender = () => renderSnapmatic(view);
  const byId = id => all.find(p => p.id === id);
  view.querySelector('#sAlb').addEventListener('change', e => { st.album = e.target.value; rerender(); });
  view.querySelector('#sSort').addEventListener('change', e => { st.sort = e.target.value; rerender(); });
  view.querySelector('#sFav').addEventListener('change', e => { st.fav = e.target.checked; rerender(); });
  view.querySelector('#sUp').addEventListener('click', async () => {
    let img; try { img = await pickImage({ max: 1600 }); } catch (err) { toast(err.message, { type: 'error' }); return; }
    if (!img) return;
    const meta = await editMeta({ title: img.name.replace(/\.[a-z0-9]+$/i, ''), album: st.album }, albums, regs);
    if (!meta) return;
    try { await putPhoto({ id: uid('sn'), owner: 'snap', blob: img.blob, width: img.width, height: img.height, created: new Date().toISOString(), fav: false, ...meta }); }
    catch { toast('No se pudo guardar la foto: el almacenamiento puede estar lleno.', { type: 'error' }); return; }
    grantXP('snap:first', 20, 'Primera captura en Snapmatic');
    toast('Captura guardada.', { type: 'success' }); rerender();
  });
  view.querySelector('#sGrid').addEventListener('click', async e => {
    const f = e.target.closest('[data-fav]'); if (f) { const p = byId(f.dataset.fav); if (p) { await putPhoto({ ...p, fav: !p.fav }); rerender(); } return; }
    const o = e.target.closest('[data-open]'); if (o) openPhoto(byId(o.dataset.open), albums, regs, rerender);
  });
}

async function editMeta(p, albums, regs) {
  const v = await formDialog('Datos de la captura', [
    { name: 'title', label: 'Título', value: p.title || '' },
    { name: 'desc', label: 'Descripción', type: 'textarea', value: p.desc || '' },
    { name: 'album', label: 'Álbum', value: p.album || '', help: albums.length ? 'Existentes: ' + albums.slice(0, 8).join(', ') : 'Escribe un nombre para crear un álbum.' },
    { name: 'region', label: 'Condado', type: 'select', value: p.region || '', options: [{ value: '', label: '— Sin indicar —' }, ...regs.map(r => ({ value: r.id, label: r.name }))] },
    { name: 'vehicle', label: 'Vehículo', type: 'select', value: p.vehicle || '', options: [{ value: '', label: '— Ninguno —' }, ...(DB.vehicles || []).map(x => ({ value: x.id, label: x.name }))] }
  ], { okText: 'Guardar' });
  if (!v) return null;
  return { title: v.title.slice(0, 80), desc: v.desc.slice(0, 500), album: v.album.slice(0, 40), region: regs.some(r => r.id === v.region) ? v.region : null, vehicle: (DB.vehicles || []).some(x => x.id === v.vehicle) ? v.vehicle : null };
}

function openPhoto(p, albums, regs, rerender) {
  if (!p) return;
  const u = URL.createObjectURL(p.blob); urls.push(u);
  const body = openModal(esc(p.title || 'Captura'), `<img src="${u}" alt="${esc(p.title || 'Captura del juego')}" style="width:100%;border-radius:12px">
    ${p.desc ? `<p class="mt-1">${esc(p.desc)}</p>` : ''}
    <div class="modal-actions"><button class="btn btn-danger" type="button" data-del>Eliminar</button><button class="btn" type="button" data-edit>Editar datos</button><button class="btn btn-primary" type="button" data-card>🖼 Crear postal</button></div>`, { wide: true });
  body.querySelector('[data-edit]').addEventListener('click', async () => { closeModal(); const m = await editMeta(p, albums, regs); if (m) { await putPhoto({ ...p, ...m }); rerender(); } });
  body.querySelector('[data-del]').addEventListener('click', async () => {
    closeModal();
    if (!(await confirmDialog('La captura se borrará de este dispositivo y no se puede recuperar.', { title: 'Eliminar captura', okText: 'Eliminar', danger: true }))) return;
    await deletePhoto(p.id); rerender();
  });
  body.querySelector('[data-card]').addEventListener('click', () => postcard(p, regs));
}

/** Postal: foto + marco + «Saludos desde …» en un canvas que se descarga como PNG. */
async function postcard(p, regs) {
  try {
    const bmp = await createImageBitmap(p.blob);
    const W = 1600, H = 1000, pad = 48;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#FF8A45'); g.addColorStop(.5, '#FF3CAC'); g.addColorStop(1, '#160D2B');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    const iw = W - pad * 2, ih = H - pad * 2 - 140;
    const k = Math.max(iw / bmp.width, ih / bmp.height); const sw = iw / k, sh = ih / k;
    x.drawImage(bmp, (bmp.width - sw) / 2, (bmp.height - sh) / 2, sw, sh, pad, pad, iw, ih);
    const r = regs.find(y => y.id === p.region);
    x.fillStyle = '#F5F5F7'; x.font = 'bold 64px system-ui, sans-serif'; x.textBaseline = 'middle';
    x.fillText(`Saludos desde ${r ? r.name : 'Leonida'}`, pad, H - pad - 70);
    x.font = '28px system-ui, sans-serif'; x.globalAlpha = .85;
    x.fillText((p.title || '') + '  ·  Leonida Hub (web de fans, no oficial)', pad, H - pad - 14);
    const blob = await new Promise(res => c.toBlob(res, 'image/png'));
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `postal-leonida-${(p.title || 'captura').replace(/[^\w-]+/g, '-').slice(0, 40)}.png`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    grantXP('snap:postcard', 15, 'Primera postal de Snapmatic');
    toast('Postal descargada.', { type: 'success' });
  } catch { toast('No se pudo crear la postal en este navegador.', { type: 'error' }); }
}
