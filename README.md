# web/ — código de Leonida Hub (copia de trabajo, v4)

Esta es la carpeta que se edita. Base elegida por el usuario el 2026-12-11: **la v4, el despliegue más reciente**.

- Despliegue de origen: `dpl_3Xb2sNqQX7d2e9UL98pekN7N7fAs` (proyecto `leonida-hub`, 08/12/2026).
- Copiado de `backups/web_2026-12-11/`, que se descargó por HTTP a las 09:39 UTC, cuando el dominio aún servía este despliegue.
- Comprobación: 24 archivos (los 19 que diferencian la v4 del despliegue anterior, más `api/`, `.vercelignore`, datos, mapa y una ficha) tienen el mismo SHA-1 que en Vercel. Están **los 300 archivos** del despliegue.
- `SOURCE_MANIFEST.json`: SHA-256 de la descarga original (no incluye `vercel.json`).
- `vercel.json`: sale de la copia manual del usuario en `Desktop\Pagina web`, convertida a saltos de línea LF. Su SHA-1 (`0a162ab3…`) es el mismo que en Vercel.

Esta carpeta coincide con lo publicado en `leonida-hub-rust.vercel.app`: la v4 se volvió a promocionar el 11/12, después de que el dominio sirviera durante una hora el despliegue anterior (`dpl_6toZ…`). Esa versión anterior se guarda en `backups/web_live_2026-12-11_dpl_6toZ/`.

Para probarla en local, usa cualquier servidor estático con raíz en esta carpeta y abre `http://localhost:PUERTO/#/inicio`. Con `file://` no funciona, porque los datos se cargan con fetch.

`README.md` no se sube a Vercel (`.vercelignore`).

Repositorio: https://github.com/Foxy7737/gtalol (rama `main`).
