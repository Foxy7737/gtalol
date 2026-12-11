/**
 * Función de servidor de Vercel: entrega al navegador la configuración PÚBLICA de
 * Supabase (URL del proyecto y clave «anon»). La clave anon está pensada para ir
 * en el navegador y queda protegida por las políticas RLS de la base de datos.
 * La clave «service_role» NUNCA debe ponerse aquí ni en ninguna variable pública.
 * Si las variables no existen, responde { configured: false } y la web sigue en
 * modo invitado (solo almacenamiento local).
 */
module.exports = (req, res) => {
  const url = process.env.SUPABASE_URL || '';
  const anonKey = process.env.SUPABASE_ANON_KEY || '';
  const ok = /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url) && anonKey.length > 20;
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(ok ? { configured: true, url, anonKey } : { configured: false }));
};
