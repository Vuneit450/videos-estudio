# Videos para estudiar — tu propia biblioteca

Pega enlaces de video o audio, se descargan solos a tu nube y los ves o
escuchas sin conexión desde el teléfono. Cada quien tiene **su** copia:
su repo, su Cloudflare, su almacenamiento. Nadie comparte datos con nadie.

## Qué necesitas (gratis para empezar)

1. Cuenta de GitHub.
2. Cuenta de Cloudflare (plan gratis; R2 incluye 10 GB).
3. 10 minutos.

## Instalación en 10 minutos

1. **Copia el repo**: botón verde «Use this template» → crea tu repo
   (público o privado, como quieras).
2. **Crea tu bucket**: en Cloudflare → R2 → Create bucket →
   nombre exacto `videos-estudio-media`.
3. **Pon tu usuario**: en `wrangler.jsonc` cambia `TU-USUARIO` por tu
   usuario de GitHub y `GITHUB_REPO` por el nombre de tu repo.
4. **Secretos del repo** (GitHub → Settings → Secrets and variables →
   Actions → New repository secret), uno por uno:
   - `CLOUDFLARE_API_TOKEN`: en Cloudflare → My Profile → API Tokens →
     plantilla «Edit Cloudflare Workers» + permiso R2 de edición.
   - `CLOUDFLARE_ACCOUNT_ID`: en Cloudflare, columna derecha de Workers.
   - `ADMIN_KEY`: inventa una llave larga; es la que te pedirá la app.
   - `WORKER_URL`: déjalo para el paso 6.
5. **Despliega**: GitHub → Actions → «Desplegar Videos-estudio» →
   Run workflow. Al terminar, Cloudflare te da tu URL
   `https://videos-estudio.TU-SUBDOMINIO.workers.dev`.
6. Guarda esa URL como secreto `WORKER_URL` y corre otra vez el despliegue.
7. **Descarga automática al encolar** (opcional pero recomendado):
   crea un token fino en GitHub (Settings → Developer settings →
   Fine-grained tokens) con acceso solo a tu repo y permiso
   Actions: Read and write. Pónlo en el Worker:
   `npx wrangler secret put GITHUB_DISPATCH_TOKEN`.
   Sin esto, la cola se descarga cada hora por el horario del workflow.
8. Abre tu URL en el teléfono, mete tu `ADMIN_KEY` una vez y
   «Agregar a pantalla de inicio». Listo: pega tu primer enlace.

## Cómo funciona

- `worker/index.js`: la app completa (PWA) y la API, en un solo Worker.
- R2 (`videos-estudio-media`): tus videos, audios, miniaturas y la lista.
  Tus datos viven ahí, **no en el repo**.
- `scripts/descargar-cola.mjs`: el descargador (yt-dlp + ffmpeg), corre
  en GitHub Actions cada hora y al encolar si pusiste el token del paso 7.
- Sin conexión: en la app toca «Guardar sin conexión» y deja el teléfono
  despierto con Wi-Fi hasta que termine.

## Actualizar sin perder datos

Tus datos están en tu R2, así que actualizar código no los toca:
en tu repo usa «Sync fork» si lo copiaste como fork, o copia los archivos
nuevos del template y haz push; el workflow despliega solo.

## Costos y límites

- Cloudflare gratis: Workers y R2 10 GB incluidos; si pasas de 10 GB,
  R2 cobra por GB extra (revisa precios vigentes).
- GitHub Actions: minutos gratis mensuales en repos públicos; en
  privados hay cuota gratis menor. Descargar cada hora consume minutos.
- YouTube a veces bloquea las IP de Actions («bot-check»): la cola no se
  pierde, reintenta en la siguiente corrida. Ver `docs/problemas.md`.

## Uso personal

Los términos de YouTube, Instagram y Facebook solo permiten descargar por
sus funciones oficiales offline. Esto es para estudio personal: no
redistribuyas el contenido descargado.

Licencia MIT: úsalo, cópialo y compártelo.
