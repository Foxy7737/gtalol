/**
 * customs.js — Leonida Customs: configurador visual 2D por capas.
 * No hay modelos 3D autorizados, así que se usa una ilustración SVG propia
 * (silueta genérica) con capas: carrocería, acabado, franjas, alerón, llantas,
 * cristales y neones. TODAS las opciones son conceptuales: no representan el
 * catálogo confirmado del juego. Se puede guardar y compartir por enlace.
 */
import { DB, byId } from './data.js';
import { P, commit } from './storage.js';
import { esc, fmtMoney, toast, uid, encodeState, decodeState, shareLink, confirmDialog, isHidden, fmtDate } from './ui.js';

const COLORS = ['#ff2e88', '#19e6d4', '#ff8a3d', '#8b3dff', '#ffd23f', '#3ddc84', '#f4f1ff', '#111114', '#c0c0c8', '#d4202c', '#1d4ed8', '#0f5132'];
const OPTS = {
  finish: [['gloss', 'Brillante'], ['matte', 'Mate'], ['metallic', 'Metalizado'], ['chrome', 'Cromado']],
  wheels: [['spoke', '5 radios'], ['mesh', 'Malla'], ['dish', 'Plato profundo'], ['turbine', 'Turbina']],
  tint: [['0', 'Sin tintar'], ['0.35', 'Claro'], ['0.6', 'Oscuro'], ['0.85', 'Limusina']],
  neon: [['off', 'Sin neones'], ['#ff2e88', 'Rosa'], ['#19e6d4', 'Turquesa'], ['#8b3dff', 'Morado'], ['#ffd23f', 'Amarillo']],
  stripes: [['none', 'Sin franjas'], ['racing', 'Racing'], ['side', 'Laterales']],
  spoiler: [['none', 'Sin alerón'], ['lip', 'Labio'], ['wing', 'Alerón GT']],
  body: [['stock', 'De serie'], ['wide', 'Aletas anchas']]
};
const DEFAULT = { v: 'thrax', c1: '#ff2e88', c2: '#111114', rim: '#c0c0c8', finish: 'gloss', wheels: 'spoke', tint: '0.35', neon: '#19e6d4', stripes: 'racing', spoiler: 'lip', body: 'stock' };
const HEX = /^#[0-9a-f]{6}$/i;

/** Acepta solo valores conocidos (protege de enlaces manipulados). */
function sanitize(c) {
  const out = { ...DEFAULT };
  if (!c || typeof c !== 'object') return out;
  if (typeof c.v === 'string' && byId('vehicles', c.v)) out.v = c.v;
  for (const k of ['c1', 'c2', 'rim']) if (HEX.test(c[k] || '')) out[k] = c[k];
  for (const k of Object.keys(OPTS)) if (OPTS[k].some(([v]) => v === c[k])) out[k] = c[k];
  return out;
}

let svgN = 0;
function carSVG(c) {
  const k = 'cu' + (++svgN); // ids únicos: puede haber varias ilustraciones en la página
  const v = byId('vehicles', c.v);
  const cat = (v?.category || '').toLowerCase();
  const suv = /todoterreno|suv|pick/.test(cat);
  const wide = c.body === 'wide';
  const bodyPath = suv
    ? 'M60 250 L70 185 L170 178 L230 118 L470 118 L520 185 L640 195 L650 250 Z'
    : 'M50 255 L70 205 L200 188 L280 140 L450 140 L540 195 L650 212 L658 255 Z';
  const glass = suv ? 'M245 128 L460 128 L505 182 L225 182 Z' : 'M292 150 L445 150 L520 198 L255 198 Z';
  const fill = { gloss: `url(#gGloss${k})`, matte: c.c1, metallic: `url(#gMetal${k})`, chrome: `url(#gChrome${k})` }[c.finish];
  const wheelY = 258, r = wide ? 46 : 42;
  const rim = cx => {
    const spokes = { spoke: 5, mesh: 12, dish: 8, turbine: 16 }[c.wheels];
    const lines = Array.from({ length: spokes }, (_, i) => { const a = i / spokes * Math.PI * 2; const r1 = c.wheels === 'dish' ? r * .55 : r * .2; return `<line x1="${cx + Math.cos(a) * r1}" y1="${wheelY + Math.sin(a) * r1}" x2="${cx + Math.cos(a) * r * .72}" y2="${wheelY + Math.sin(a) * r * .72}" stroke="${c.rim}" stroke-width="${c.wheels === 'mesh' ? 2 : c.wheels === 'turbine' ? 3 : 6}"/>`; }).join('');
    return `<g><circle cx="${cx}" cy="${wheelY}" r="${r}" fill="#0b0b10" stroke="#2a2a33" stroke-width="4"/><circle cx="${cx}" cy="${wheelY}" r="${r * .75}" fill="#15151c" stroke="${c.rim}" stroke-width="${c.wheels === 'dish' ? 7 : 3}"/>${lines}<circle cx="${cx}" cy="${wheelY}" r="${r * .14}" fill="${c.rim}"/></g>`;
  };
  return `<svg viewBox="0 0 700 330" role="img" aria-label="Ilustración conceptual del ${esc(v?.name || 'vehículo')} personalizado">
    <defs>
      <linearGradient id="gGloss${k}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".25" stop-color="${c.c1}"/><stop offset="1" stop-color="${c.c1}"/></linearGradient>
      <linearGradient id="gMetal${k}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c.c1}"/><stop offset=".45" stop-color="#ffffff" stop-opacity=".7"/><stop offset=".55" stop-color="${c.c1}"/><stop offset="1" stop-color="#000" stop-opacity=".6"/></linearGradient>
      <linearGradient id="gChrome${k}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".45" stop-color="${c.c1}"/><stop offset=".5" stop-color="#222"/><stop offset=".7" stop-color="${c.c1}"/><stop offset="1" stop-color="#fff"/></linearGradient>
      <radialGradient id="gNeon${k}" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="${c.neon === 'off' ? '#000' : c.neon}" stop-opacity=".9"/><stop offset="1" stop-color="${c.neon === 'off' ? '#000' : c.neon}" stop-opacity="0"/></radialGradient>
    </defs>
    ${c.neon !== 'off' ? `<ellipse cx="355" cy="300" rx="320" ry="26" fill="url(#gNeon${k})"/>` : ''}
    <ellipse cx="355" cy="300" rx="300" ry="10" fill="#000" opacity=".5"/>
    <path d="${bodyPath}" fill="${fill}" stroke="rgba(0,0,0,.45)" stroke-width="3" ${c.finish === 'matte' ? 'filter="saturate(.75)"' : ''}/>
    ${wide ? `<path d="M110 250 Q140 196 220 205 L228 250 Z M500 250 Q530 200 610 210 L615 250 Z" fill="${c.c2}" opacity=".9"/>` : ''}
    ${c.stripes === 'racing' ? `<path d="${suv ? 'M240 118 L470 118 L470 134 L236 134 Z M70 214 L650 214 L650 226 L68 226 Z' : 'M285 140 L450 140 L452 152 L280 152 Z M60 222 L654 222 L655 234 L58 234 Z'}" fill="${c.c2}"/>` : ''}
    ${c.stripes === 'side' ? `<path d="M90 232 L630 232 L600 244 L120 244 Z" fill="${c.c2}"/>` : ''}
    <path d="${glass}" fill="#0d1b2a" fill-opacity="${Number(c.tint) * .9 + .1}" stroke="#ffffff55" stroke-width="2"/>
    <path d="${glass}" fill="#9fe7ff" fill-opacity="${(1 - Number(c.tint)) * .35}"/>
    ${c.spoiler === 'lip' ? `<path d="M${suv ? 618 : 628} 198 L${suv ? 660 : 668} 194 L${suv ? 660 : 668} 202 L${suv ? 618 : 628} 206 Z" fill="${c.c2}"/>` : ''}
    ${c.spoiler === 'wing' ? `<g fill="${c.c2}"><rect x="590" y="160" width="90" height="10" rx="3"/><rect x="605" y="168" width="6" height="34"/><rect x="655" y="168" width="6" height="34"/></g>` : ''}
    <rect x="60" y="232" width="22" height="9" rx="3" fill="#ffd23f"/><rect x="636" y="226" width="18" height="10" rx="3" fill="#ff4d5e"/>
    ${rim(suv ? 170 : 175)}${rim(suv ? 540 : 545)}
  </svg>`;
}

export function renderCustoms(view, param) {
  const d = P();
  let c = param ? sanitize(decodeState(param)) : { ...DEFAULT };
  const vehicles = DB.vehicles.filter(v => !isHidden(v.spoiler) && !/barco|kayak|moto/i.test(v.category || ''));
  view.innerHTML = `
  <div class="page-head"><div><div class="eyebrow">Taller</div><h1>Leonida Customs</h1>
  <p>Configurador visual con ilustraciones 2D por capas. <strong class="concept-note">⚠ Todas las piezas y colores son conceptuales</strong>: no representan opciones confirmadas del juego (la lista de piezas de los 14 talleres no está publicada).</p></div></div>
  <div class="customs-layout">
    <div><div class="customs-stage" id="stage"></div>
      <div class="card mt-2"><h2>Presupuesto estimado</h2><div id="budget"></div></div></div>
    <div class="card stack" id="controls">
      <label class="field" for="cuV">Vehículo base<select id="cuV">${vehicles.map(v => `<option value="${v.id}">${esc(v.name)} · ${esc(v.category)}</option>`).join('')}</select><small>La silueta es genérica según la categoría.</small></label>
      ${colorRow('c1', 'Color principal')}${colorRow('c2', 'Color secundario (franjas, alerón, aletas)')}${colorRow('rim', 'Color de llantas')}
      ${Object.entries({ finish: 'Acabado', wheels: 'Llantas', tint: 'Cristales', neon: 'Neones', stripes: 'Elementos: franjas', spoiler: 'Elementos: alerón', body: 'Elementos: carrocería' }).map(([k, l]) => `<label class="field" for="cu-${k}">${l}<select id="cu-${k}" data-k="${k}">${OPTS[k].map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select></label>`).join('')}
      <div class="row"><button class="btn btn-primary" id="cuSave">💾 Guardar</button><button class="btn" id="cuShare">🔗 Compartir</button><button class="btn" id="cuRandom">🎲 Aleatorio</button><button class="btn" id="cuReset">↺</button></div>
    </div>
  </div>
  <section class="section"><h2 class="section-title">Tus configuraciones</h2><div id="saved" class="grid grid-auto"></div></section>`;

  function colorRow(k, label) {
    return `<div><span class="small">${label}</span><div class="color-row mt-1" data-color="${k}">${COLORS.map(col => `<button type="button" style="background:${col}" data-c="${col}" aria-label="Color ${col}"></button>`).join('')}<input type="color" data-custom="${k}" aria-label="Otro color" style="width:36px;height:30px;padding:0;border:0;background:none"></div></div>`;
  }
  function draw() {
    view.querySelector('#stage').innerHTML = carSVG(c);
    view.querySelector('#cuV').value = c.v;
    for (const k of Object.keys(OPTS)) view.querySelector('#cu-' + k).value = c[k];
    view.querySelectorAll('[data-color]').forEach(row => { const k = row.dataset.color; row.querySelectorAll('[data-c]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.c.toLowerCase() === c[k].toLowerCase()))); row.querySelector('[data-custom]').value = c[k]; });
    const v = byId('vehicles', c.v);
    view.querySelector('#budget').innerHTML = `<table class="small"><tbody>
      <tr><td>Vehículo base (${esc(v.name)})</td><td class="num">${v.price ? fmtMoney(v.price) + ' <span class="tiny muted">documentado</span>' : '<span class="pending">Pendiente de verificar</span>'}</td></tr>
      <tr><td>Pintura, llantas, cristales, neones y piezas</td><td class="num"><span class="pending">Pendiente de verificar</span></td></tr></tbody></table>
      <p class="tiny muted mt-1 mb-0">Ninguna fuente fiable publica los precios de las piezas de tuning, así que no se suman importes inventados. ${esc(v.customization || '')}</p>`;
  }
  function drawSaved() {
    view.querySelector('#saved').innerHTML = d.customs.length ? d.customs.map(s => `<article class="card"><div style="border-radius:14px;background:#0b0614;padding:6px">${carSVG(sanitize(s.cfg))}</div>
      <h3 class="mt-1 mb-0">${esc(s.name)}</h3><p class="tiny muted">${esc(byId('vehicles', s.cfg.v)?.name || '')} · ${fmtDate(s.date)}</p>
      <div class="row"><button class="btn btn-xs" data-ld="${s.id}">Cargar</button><button class="btn btn-xs" data-sh="${s.id}">🔗</button><button class="btn btn-xs btn-danger" data-dl="${s.id}">Borrar</button></div></article>`).join('') : '<p class="muted small">Aún no has guardado ninguna configuración.</p>';
  }
  draw(); drawSaved();

  const controls = view.querySelector('#controls');
  controls.addEventListener('change', e => {
    if (e.target.id === 'cuV') c.v = e.target.value;
    else if (e.target.dataset.k) c[e.target.dataset.k] = e.target.value;
    draw();
  });
  controls.addEventListener('input', e => { if (e.target.dataset.custom && HEX.test(e.target.value)) { c[e.target.dataset.custom] = e.target.value; draw(); } });
  controls.addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (!b) return; c[b.closest('[data-color]').dataset.color] = b.dataset.c; draw(); });
  const link = cfg => location.origin + location.pathname + '#/customs/' + encodeState(cfg);
  view.querySelector('#cuShare').addEventListener('click', () => shareLink(link(c), 'Mi configuración en Leonida Customs'));
  view.querySelector('#cuReset').addEventListener('click', () => { c = { ...DEFAULT }; draw(); });
  view.querySelector('#cuRandom').addEventListener('click', () => {
    const r = a => a[Math.floor(Math.random() * a.length)];
    c = { v: r(vehicles).id, c1: r(COLORS), c2: r(COLORS), rim: r(COLORS), ...Object.fromEntries(Object.keys(OPTS).map(k => [k, r(OPTS[k])[0]])) };
    draw();
  });
  view.querySelector('#cuSave').addEventListener('click', () => {
    if (d.customs.length >= 30) return toast('Máximo 30 configuraciones: borra alguna.', { type: 'error' });
    const name = `${byId('vehicles', c.v).name} · ${OPTS.finish.find(x => x[0] === c.finish)[1]}`;
    d.customs.unshift({ id: uid('cu'), name, cfg: { ...c }, date: new Date().toISOString() }); commit('customs'); drawSaved();
    toast('Configuración guardada.', { type: 'success', duration: 1500 });
  });
  view.querySelector('#saved').addEventListener('click', async e => {
    const id = e.target.closest('[data-ld],[data-sh],[data-dl]'); if (!id) return;
    const s = d.customs.find(x => x.id === (id.dataset.ld || id.dataset.sh || id.dataset.dl)); if (!s) return;
    if (id.dataset.ld) { c = sanitize(s.cfg); draw(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    if (id.dataset.sh) shareLink(link(s.cfg), s.name);
    if (id.dataset.dl && await confirmDialog(`¿Borrar «${esc(s.name)}»?`, { title: 'Borrar configuración', okText: 'Borrar', danger: true })) { d.customs.splice(d.customs.indexOf(s), 1); commit('customs'); drawSaved(); }
  });
}
