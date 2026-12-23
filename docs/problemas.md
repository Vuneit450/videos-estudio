# Problemas frecuentes

**La app pide llave y no acepta la mía**
La llave es tu secreto `ADMIN_KEY`. Si la cambiaste en GitHub, vuelve a
correr «Desplegar Videos-estudio» para que llegue al Worker.

**Pego un enlace y no descarga**
Revisa GitHub → Actions → «Descargar cola»: si no hay corridas, falta el
secreto `WORKER_URL` o el token `GITHUB_DISPATCH_TOKEN` (sin token solo
descarga cada hora). Si la corrida falla, el log dice el motivo.

**«Bot-check» / YouTube bloquea**
YouTube a veces bloquea las IP de GitHub Actions. La cola no se pierde ni
gasta intentos: reintenta sola en la siguiente corrida. No subas cookies
de tu cuenta al repo nunca.

**Spotify no descarga**
Spotify es solo-audio: se busca la canción equivalente y solo se acepta
si duración y título coinciden. Si no hay equivalente seguro, queda en
error con el motivo; reintentar prueba el siguiente candidato.

**Se llenó el almacenamiento**
R2 gratis son 10 GB. Borra videos desde la app (borrado manual, nada se
borra solo) o baja la calidad al encolar (360p/480p).

**En el teléfono se ve sin datos / redescarga todo**
Cada origen (app instalada vs Safari) guarda su propio offline. Usa solo
la app instalada; abrirla en Safari descarga otra copia.

**El despliegue falla**
Casi siempre es el token de Cloudflare sin permiso R2 o el bucket con
otro nombre: debe llamarse `videos-estudio-media`.
