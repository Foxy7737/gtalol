/* Aplica el tema guardado antes de pintar (evita parpadeos). Archivo aparte para
   poder usar una política de seguridad de contenido (CSP) sin scripts en línea. */
(function () {
  try {
    var s = JSON.parse(localStorage.getItem('leonidaHub.settings') || '{}');
    var r = document.documentElement;
    var t = s.theme || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
    var p = s.palette || 'sunset';
    var a = s.autoTheme;
    if (a && a.on) { // modo automático según la hora local (misma lógica que app.js)
      var h = new Date().getHours(), f = +(a.dayFrom == null ? 8 : a.dayFrom), n = +(a.nightFrom == null ? 20 : a.nightFrom);
      var day = f <= n ? (h >= f && h < n) : (h >= f || h < n);
      var id = day ? (a.day || 'light') : (a.night || 'midnight');
      if (id === 'light') t = 'light'; else { t = 'dark'; p = id; }
    }
    r.setAttribute('data-theme', t);
    r.setAttribute('data-palette', p);
    if (s.contrast === 'high') r.classList.add('high-contrast');
    r.setAttribute('data-bg', s.background || 'scene');
    r.setAttribute('data-density', s.density || 'comfortable');
    if (s.fontScale) r.style.setProperty('--fs', String(s.fontScale));
    if (s.reduceMotion || s.motion === 'none') r.classList.add('reduce-motion');
  } catch (e) { /* sin ajustes guardados */ }
})();
