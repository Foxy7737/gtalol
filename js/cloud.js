/**
 * cloud.js — Cuenta opcional y sincronización con Supabase.
 * Solo se activa si el despliegue define SUPABASE_URL y SUPABASE_ANON_KEY (ver
 * README y docs/supabase.sql). Sin esa configuración NO se simula nada: la web
 * sigue en modo invitado con todo guardado en este navegador.
 * Inicio de sesión sin contraseña (enlace mágico por correo): la web nunca ve ni
 * guarda contraseñas. Solo se sube tu copia de progreso cuando tú lo pides.
 */
import { exportAll, importAll } from './storage.js';
import { esc, toast, fmtDate, confirmDialog, loadScript } from './ui.js';

// Versión fijada (antes «@2», que cambiaba sola) y archivo original del paquete, con su hash SRI (A5, 17/12).
const SDK = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1/dist/umd/supabase.js';
const SDK_SRI = 'sha384-FwcSWLQVADltHPNUvAcFYVAWQOxfo21+ooyn1d4/w2k41CctUzs4Fn9o3nO11RE7';
let cfgPromise = null; let client = null;

/** Lee la configuración pública del servidor. Devuelve null si no hay. */
export function cloudConfig() {
  cfgPromise ||= fetch('/api/cloud-config', { cache: 'no-store' })
    .then(r => r.ok && (r.headers.get('content-type') || '').includes('json') ? r.json() : { configured: false })
    .then(c => c && c.configured && /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(c.url) ? c : null)
    .catch(() => null);
  return cfgPromise;
}
async function getClient() {
  if (client) return client;
  const cfg = await cloudConfig(); if (!cfg) return null;
  await loadScript(SDK, SDK_SRI);
  client = window.supabase.createClient(cfg.url, cfg.anonKey, { auth: { persistSession: true, detectSessionInUrl: true, flowType: 'pkce' } });
  return client;
}

export async function renderCloud(view) {
  view.innerHTML = `<div class="page-head"><div><div class="eyebrow">Opcional</div><h1>Cuenta y sincronización</h1><p>Comprobando la configuración…</p></div></div>`;
  const cfg = await cloudConfig();
  if (!view.isConnected) return;
  if (!cfg) {
    view.innerHTML = `<div class="page-head"><div><div class="eyebrow">Opcional</div><h1>Cuenta y sincronización</h1>
      <p>Estás en <strong>modo invitado</strong>: todo tu progreso se guarda solo en este navegador. Es el modo normal de Leonida Hub y no necesitas cuenta.</p></div></div>
      <div class="callout info"><span class="callout-ico">ℹ</span><p>Las cuentas en la nube <strong>no están activadas en esta instalación</strong>. No hay ningún servidor guardando tus datos ni un inicio de sesión simulado.</p></div>
      <div class="grid grid-2 mt-2">
        <div class="card"><h2 class="h3">Mientras tanto</h2><ul class="small"><li>Haz copias con <a href="#/ajustes">Ajustes → Exportar progreso</a> (archivo JSON).</li><li>Pásalas a otro dispositivo con «Importar».</li><li>Puedes tener varias partidas en <a href="#/partidas">Partidas</a>.</li></ul></div>
        <div class="card"><h2 class="h3">Para quien administra la web</h2><ol class="small"><li>Crea un proyecto gratuito en Supabase.</li><li>Ejecuta <code>docs/supabase.sql</code> en su editor SQL (tabla con RLS).</li><li>En Authentication activa «Email» (enlace mágico) y añade la URL de la web en Redirect URLs.</li><li>En Vercel define <code>SUPABASE_URL</code> y <code>SUPABASE_ANON_KEY</code> y vuelve a desplegar.</li></ol><p class="tiny muted mb-0">La clave <code>service_role</code> nunca debe ir en la web. Detalles en el README.</p></div>
      </div>`;
    return;
  }
  let sb;
  try { sb = await getClient(); } catch { sb = null; }
  if (!sb) { view.innerHTML = '<div class="callout warn"><span class="callout-ico">⚠</span><p>No se pudo cargar el cliente de Supabase. Comprueba la conexión.</p></div>'; return; }
  const { data: { session } } = await sb.auth.getSession();
  if (!view.isConnected) return;
  if (!session) {
    view.innerHTML = `<div class="page-head"><div><div class="eyebrow">Opcional</div><h1>Cuenta y sincronización</h1>
      <p>Inicia sesión para guardar una copia de tu progreso en la nube y recuperarla en otro dispositivo. Sin contraseñas: te enviamos un enlace al correo.</p></div></div>
      <form class="card stack" id="cLogin" style="max-width:480px"><label class="field" for="cMail">Correo electrónico<input id="cMail" type="email" required autocomplete="email" maxlength="120"></label>
      <button class="btn btn-primary" type="submit">Enviar enlace de acceso</button>
      <p class="tiny muted mb-0">Solo se usa para identificarte. Puedes seguir sin cuenta: el modo invitado no cambia.</p></form>`;
    view.querySelector('#cLogin').addEventListener('submit', async e => {
      e.preventDefault(); const email = view.querySelector('#cMail').value.trim(); if (!email) return;
      const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + '/#/cuenta' } });
      toast(error ? 'No se pudo enviar: ' + error.message : 'Revisa tu correo y abre el enlace en este navegador.', { type: error ? 'error' : 'success', duration: 6000 });
    });
    return;
  }
  const uid = session.user.id;
  const remote = await sb.from('leonida_saves').select('updated_at, app_version').eq('user_id', uid).maybeSingle();
  if (!view.isConnected) return;
  view.innerHTML = `<div class="page-head"><div><div class="eyebrow">Sesión iniciada</div><h1>Cuenta y sincronización</h1>
    <p>Conectado como <strong>${esc(session.user.email || 'usuario')}</strong>. La sincronización es manual: tú decides cuándo subir o bajar.</p></div><button class="btn" type="button" id="cOut">Cerrar sesión</button></div>
    <div class="grid grid-2">
      <div class="card stack"><h2 class="h3">Subir este navegador a la nube</h2><p class="small mb-0">Sube todas tus partidas y ajustes locales (migración desde modo invitado). Sustituye la copia que haya en la nube.</p><button class="btn btn-primary" type="button" id="cUp">⬆ Subir copia</button></div>
      <div class="card stack"><h2 class="h3">Bajar la copia de la nube</h2><p class="small mb-0">${remote.data ? `Última copia: ${fmtDate(remote.data.updated_at, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}` : 'Aún no hay copia en la nube.'}</p>
        <div class="row"><button class="btn" type="button" id="cDownMerge" ${remote.data ? '' : 'disabled'}>Añadir como partidas nuevas</button><button class="btn btn-danger" type="button" id="cDownReplace" ${remote.data ? '' : 'disabled'}>Reemplazar todo</button></div></div>
    </div>
    <div class="card mt-2"><h2 class="h3">Tus datos</h2><p class="small mb-1">Puedes borrar tu copia de la nube cuando quieras. Lo que hay en este navegador no se toca.</p><button class="btn btn-danger btn-sm" type="button" id="cDel" ${remote.data ? '' : 'disabled'}>Borrar mi copia de la nube</button></div>`;
  const reload = () => renderCloud(view);
  view.querySelector('#cOut').addEventListener('click', async () => { await sb.auth.signOut(); toast('Sesión cerrada'); reload(); });
  view.querySelector('#cUp').addEventListener('click', async () => {
    const data = exportAll();
    const { error } = await sb.from('leonida_saves').upsert({ user_id: uid, data, app_version: '3.0.0', updated_at: new Date().toISOString() });
    toast(error ? 'Error al subir: ' + error.message : 'Copia subida a la nube.', { type: error ? 'error' : 'success' }); reload();
  });
  const down = async mode => {
    if (mode === 'replace' && !await confirmDialog('Se sustituirán TODAS las partidas de este navegador por la copia de la nube. Antes se descargará una copia local de seguridad.', { title: 'Reemplazar todo', okText: 'Reemplazar', danger: true })) return;
    const { data, error } = await sb.from('leonida_saves').select('data').eq('user_id', uid).maybeSingle();
    if (error || !data) { toast('No se pudo bajar la copia.', { type: 'error' }); return; }
    if (mode === 'replace') { const blob = new Blob([JSON.stringify(exportAll())], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'leonida-copia-antes-de-nube.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
    try { const n = importAll(data.data, mode); toast(`${n} partida(s) recuperadas de la nube.`, { type: 'success' }); } catch (e) { toast(e.message, { type: 'error' }); }
  };
  view.querySelector('#cDownMerge').addEventListener('click', () => down('merge'));
  view.querySelector('#cDownReplace').addEventListener('click', () => down('replace'));
  view.querySelector('#cDel').addEventListener('click', async () => {
    if (!await confirmDialog('Se borrará tu copia de la nube. No se puede deshacer.', { title: 'Borrar copia', okText: 'Borrar', danger: true })) return;
    const { error } = await sb.from('leonida_saves').delete().eq('user_id', uid);
    toast(error ? 'Error: ' + error.message : 'Copia de la nube borrada.', { type: error ? 'error' : 'success' }); reload();
  });
}
