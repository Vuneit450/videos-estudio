// Descargador de Videos para estudiar: lo corre el corredor de la VM
// (runner/correr.sh, VE_RUNNER=vm) o GitHub Actions
// (descargar.yml cada hora, VE_RUNNER=actions; orden
// 2026-12-17 para apagar la vigía con agente). Descargas simultáneas (2026-12-14, decisión de diseño):
// VE_PARALELO (defecto 3) descargas en vuelo a la vez, arrancando en
// orden (pendiente más antiguo primero); cada ítem trabaja en su propio
// subdirectorio temporal y reporta su progreso por su propia cadena.
// BLOQUES (2026-12-14, decisión de diseño «bloques mejor no uno por uno»):
// la cola se procesa en bloques de VE_BLOQUE (defecto 33, 30–36); el
// recuento/deduplicado de la cola se hace UNA vez al cierre de cada
// bloque (no por ítem ni por reintento) y la misma corrida sigue con el
// siguiente bloque si quedan pendientes y cabe en el presupuesto del
// watchdog. Un fallo transitorio no duerme en su hueco: va al final del
// bloque con máximo 1 reintento por bloque. Si los timeouts/bot-check
// dominan la sonda (primeros ítems sin ningún éxito), el circuito se
// abre: se aborta sin convertir la cola en error ni gastar intentos
// (los ítems se liberan a pendiente) y el siguiente tick reintenta.
// Corredores válidos: vm y actions (guarda VE_RUNNER en main()). Un
// ítem en 'descargando' reciente no se toca, así VM y Actions no se
// pisan el mismo ítem; el circuito de bot-check libera sin gastar
// intentos si YouTube bloquea la IP de Actions.
//
//   1. GET {WORKER_URL}/api/cola (x-admin-key) → pendientes y descargas
//      colgadas (estado 'descargando' con actualizado de hace más de 40 min:
//      la corrida que las llevaba se murió a media descarga).
//   2. Por cada pendiente: yt-dlp (mejor mp4 según la calidad elegida al
//      encolar — 360p/480p/720p/mejor, defecto 720p — + metadatos JSON +
//      miniatura jpg) y ffprobe para la duración real del archivo. Durante
//      la descarga, yt-dlp reporta el progreso con --newline y el
//      descargador lo manda al Worker (POST /api/videos/:id/progreso): 0
//      al empezar, luego cada cambio ≥1 punto y ≥2 s desde el último
//      reporte; si el tamaño es desconocido, reporta descargando sin
//      porcentaje (null).
//   2b. PARTES (lote partes 2026-12-10): si el video estimado supera los
//      300 MiB (tope de subida de wrangler), se descarga ENTERO con el
//      descargador nativo de yt-dlp y se parte EN LOCAL con ffmpeg -c copy
//      (sin re-codificar); cada parte se sube a R2 como
//      videos/<id>/parte-NN.mp4. Tras subir cada parte se anota en la cola
//      (POST /progreso con `partes`); si la corrida muere, la siguiente
//      reutiliza las partes ya subidas sin re-subirlas (la descarga del
//      archivo entero se repite por la vía rápida nativa, ~11 min para
//      1,09 GB, porque el split es local y el dir temporal no sobrevive
//      entre corridas; dentro de la misma corrida el archivo se reutiliza).
//      Por qué NO --download-sections (medido 2026-12-10): con secciones
//      yt-dlp usa su descargador ffmpeg (una sola conexión) a ~150 KB/s —
//      una parte de 1 h tardaría ~36 min, más que el timeout de descarga
//      de 25 min — mientras el descargador nativo (fragmentos en paralelo)
//      baja a ~1,4 MB/s (Big Buck Bunny, 100,6 MB en 71 s). El split local
//      es -c copy y dura segundos.
//   Instagram (lote 2026-12-10): sin --extractor-args youtube ni cookies
//   de YouTube (son de YouTube; para IG se corre sin cookies y sin login,
//   así que las cuentas privadas fallan con su error tal cual). El
//   selector -f es propio (formatoYtDlp con origen 'instagram': los reels
//   son verticales, height=1280, y el progresivo se pide por id 1/2/3/0).
//   La duración y el tamaño NO vienen en el JSON de IG (null): se miden
//   del archivo real como siempre, con --max-filesize como guarda. El
//   título es la caption (description), no «Video by <usuario>». Un /p/
//   carrusel trae un JSON por ítem de vídeo (las imágenes no traen JSON):
//   se baja el primer ítem de vídeo con --playlist-items <índice>.
//   Instagram responde vacío de forma intermitente («empty media
//   response»): el reintento de bloque lo cubre.
//   Facebook (lote 2026-12-10): como Instagram, sin --extractor-args
//   youtube ni cookies (sin login); el selector -f es propio
//   (formatoYtDlp con origen 'facebook': los reels son verticales y el
//   tope prueba height y luego width, como en IG). La duración SÍ viene
//   en el JSON de Facebook (9,6 s el reel de prueba 2128025731369328) y
//   el título es la caption; un video que pide inicio de sesión o es
//   privado falla al leer los metadatos con el error de yt-dlp y se
//   marca con el mensaje claro en español (ver esErrorLoginFacebook).
//   3. Topes: duración ≤ 240 min (4 h) y tamaño ≤ 4 GB (medidos del archivo
//      real, no del metadato). Decisión 2026-12-10 12:56 (antes
//      60 min / 500 MB): UXSxWVajMBg dura 225 min y a 720p pesa 1,09 GB.
//      Tope por parte: 300 MiB (límite de wrangler; ver worker/util.js).
//   4. Sube el mp4 + la miniatura a R2 con wrangler (`r2 object put`).
//   4b. AUDIO (lote 2026-12-10): tras subir el mp4, extrae el audio con
//      ffmpeg (libmp3lame 128k) desde el archivo ya bajado y lo sube a R2
//      como videos/<id>/audio.mp3; /listo lleva tamanoAudio y
//      duracionAudioSeg. Si el video no tiene pista de audio, /listo
//      lleva sinAudio y el backfill no lo reintenta. La extracción es
//      best-effort: si ffmpeg falla por otra cosa, el video queda listo
//      sin audio y el backfill lo genera en la siguiente corrida.
//      SOLO AUDIO: con soloAudio se baja solo el audio (bestaudio de
//      yt-dlp + --extract-audio a mp3, sin video) y /listo lleva
//      soloAudio (sin mp4 ni partes).
//   4c. BACKFILL (lote 2026-12-10): tras los pendientes, los videos ya
//      listos sin audio (ni sinAudio) se completan: si el mp3 ya está en
//      R2 se mide y se registra; si no, se baja el mp4 de R2, se extrae
//      el audio y se sube, y POST /api/videos/:id/audio/listo lo
//      registra sin tocar el estado. Nunca re-encola ni resetea nada:
//      un video en curso (como UXSxWVajMBg) no es candidato.
//   4d. SPOTIFY (lote mejoras 2026-12-11, diseño §5c): un enlace de Spotify
//      es SIEMPRE solo-audio (nunca video). resolverSpotify(id) trae los
//      metadatos — vía principal Spotify Web API con client-credentials
//      (SPOTIFY_CLIENT_ID/SECRET solo en el entorno de la VM, nunca en el
//      repo), vía de reserva oEmbed público si no hay credenciales (solo
//      título, sin artista ni duración) — y buscarEnYoutube() busca
//      «artista - título» (ytsearch3, 3 candidatos, sin descargar). Regla
//      de aceptación estricta: primer candidato con |durYouTube−durSpotify|
//      ≤15 s Y ≥1 token del artista y ≥1 del título en su título; si
//      ninguno cumple, NO se descarga nada y la cola queda en error con el
//      motivo en español. Reintentar toma el siguiente candidato
//      (intentoBusqueda 0→1→2, guardado en la entrada de cola por el
//      Worker; tras 3 fallidos repite desde el primero). El elegido se baja
//      como un solo-audio normal (bestaudio → mp3 128k); la carátula de
//      Spotify se baja en la VM y se sube como videos/sp:<id>.jpg; /listo
//      lleva soloAudio con el título de Spotify («<título> — <artista>»).
//      Álbum/lista (tope 50 pistas por pegado): el descargador expande la
//      lista en línea — cada pista es su propio ítem sp:<trackId> con su
//      propio /listo — y al terminar borra la entrada contenedora de la
//      cola (cola/<id>.json en R2, mismo mecanismo que los huérfanos): la
//      entrada contenedora no es un video y no puede hacer /listo (no
//      tiene mp3 propio). Más de 50 pistas → error claro en español.
//   4e. MOMENTOS (lote mejoras 2026-12-11, diseño §5d): tras los pendientes
//      y el backfill, UN momento pendiente por tick (el más viejo) si queda
//      presupuesto de los 30 min. procesarMomento({videoId, rango}) baja
//      la(s) parte(s) del video de R2 por HTTP (como backfillUnoAudio),
//      las concatena con el demuxer `concat` (-c copy) si el momento cruza
//      partes, corta con ffmpeg -ss -t -c copy, extrae el audio del clip
//      con extraerAudioMp3 (misma función del lote de audio), sube
//      momentos/<videoId>/<rango>.mp4 + .mp3 a R2 y registra con POST
//      …/momentos/:rango/listo (o /error con el motivo). Los momentos
//      NUNCA retrasan un video en cola: las descargas mandan.
//   4f. SUBTÍTULOS (lote 2026-12-11): tras el backfill de audio, UNA
//      parte por corrida del video listo más viejo sin subtítulos, con
//      faster-whisper base en la VM (CPU int8, idioma detectado
//      automáticamente, nunca forzado) desde el audio.mp3 ya extraído.
//      Solo se guarda el VTT en R2; la transcripción no se conserva
//      (gancho para enlaces en transcribir-subtitulos.py). Si la
//      estimación no cabe en el presupuesto de la corrida, espera a la
//      siguiente (el vigía arranca por subtitulos > 0 en /api/trabajo).
//   4g. GUARDAR VOZ (2026-12-11): tras la cola y ANTES de los backfills,
//      UNA voz pendiente por tick (la más vieja; GET /api/voces/pendientes).
//      Origen video: baja videos/<id>/audio.mp3 por HTTP y corta el tramo
//      exacto (no baja el mp4 ni las partes; vale solo-audio/Spotify).
//      Origen nota: baja el original de GET /api/voces/:id/original.
//      Ambos se limpian con ffmpeg (highpass 80 Hz + afftdn + loudnorm
//      -16 LUFS, mono, mp3 128k), se miden (5–120 s o error con motivo) y
//      se suben a TU-BUCKET-VOCES voces/propias/<id>.mp3; el registro va
//      por POST /api/voces/:id/listo (o /error). Es solo la muestra
//      guardada: no clona ni narra texto nuevo.
//   5. POST {WORKER_URL}/api/videos/:id/listo con título, duración y tamaño
//      (el Worker re-verifica los topes y que el objeto exista en R2).
//   6. Si algo falla de forma transitoria → va al final del bloque con
//      máximo 1 reintento por bloque, sin dormir en su hueco (antes:
//      3 intentos con backoff 30+60 s ocupando el slot); si es
//      determinista o el reintento también falla → POST .../error con
//      'Tras N intentos: …'. Bot-check/timeout de sonda: circuito.
//
// Uso local (pruebas): WORKER_URL=http://localhost:8788 ADMIN_KEY=... \
//   node scripts/descargar-cola.mjs --local --solo aqz-KE-bpKQ
// En local, la subida a R2 usa `wrangler r2 object put --local` contra el
// `wrangler dev --local` que esté corriendo en esta carpeta.
// Los términos de YouTube, Instagram y Facebook solo permiten descargar por sus
// funciones oficiales offline; esto es para uso personal de estudio.
import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { createWriteStream, existsSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';

import { MAX_DURACION_SEG, MAX_BYTES, MAX_PARTE_BYTES, MAX_PARTE_SEG, MIN_SEGMENTO_SEG, normalizarCalidad, formatoYtDlp, formatoAudioYtDlp, fmtDuracion, fmtTamano, estimarBytesPorSeg, planPartes, archivoParte, origenDeId, esErrorLoginFacebook, extraerUrls, normalizarUrl, clasificarCategoria, esUrlIgnorable, ACORTADORES_CONOCIDOS, esDominioConocido, urlCanonica, CATEGORIAS_ENLACES_DEFECTO, extraerVideo } from '../worker/util.js';

// Mata un proceso y todo lo que lanzó. yt-dlp lanza ffmpeg y npx lanza node:
// matando solo al padre, el hijo seguía descargando y llenando el disco en
// paralelo con la siguiente descarga. Se recorre /proc (VM y Actions son
// Linux) en vez de abrir un grupo propio: el watchdog de correr.sh avisa al
// grupo entero y un hijo en otro grupo sobreviviría a él.
function matarArbol(p) {
  const hijos = new Map();
  try {
    for (const n of readdirSync('/proc')) {
      if (!/^\d+$/.test(n)) continue;
      try {
        const s = readFileSync(`/proc/${n}/stat`, 'utf8');
        const padre = Number(s.slice(s.lastIndexOf(')') + 2).split(' ')[1]);
        hijos.set(padre, [...(hijos.get(padre) || []), Number(n)]);
      } catch { /* ya terminó */ }
    }
  } catch { /* sin /proc: solo el padre */ }
  const porMatar = [p.pid];
  for (let i = 0; i < porMatar.length; i++) porMatar.push(...(hijos.get(porMatar[i]) || []));
  for (const pid of porMatar) try { process.kill(pid, 'SIGKILL'); } catch { /* ya terminó */ }
}
export function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], ...opts });
    let out = '', err = '';
    let temporizador = null;
    if (opts.timeoutMs) {
      // Sin timeout, un yt-dlp colgado (p. ej. un en vivo que no termina)
      // bloqueaba la corrida entera y la siguiente del cron. Al agotar, se
      // mata el proceso y se rechaza; el video queda en error y reintenta.
      temporizador = setTimeout(() => {
        if (p.pid) matarArbol(p);
        reject(new Error(`Tiempo agotado (${Math.round(opts.timeoutMs / 1000)} s) ejecutando ${cmd}.`));
      }, opts.timeoutMs);
    }
    // onData(texto, flujo) recibe cada trozo en cuanto llega (streaming, no
    // solo el buffer al final): así el progreso de yt-dlp se reporta mientras
    // descarga. Se llama para stdout y para stderr.
    // Como texto UTF-8: un acento partido entre dos trozos llegaba roto.
    p.stdout.setEncoding('utf8'); p.stderr.setEncoding('utf8');
    p.stdout.on('data', (d) => { out += d; if (opts.onData) opts.onData(d.toString(), 'stdout'); });
    p.stderr.on('data', (d) => { err += d; if (opts.onData) opts.onData(d.toString(), 'stderr'); });
    p.on('error', (e) => { if (temporizador) clearTimeout(temporizador); reject(e); });
    p.on('close', (code) => { if (temporizador) clearTimeout(temporizador); resolve({ code, out, err }); });
  });
}

// Parsea el % de una línea de progreso de yt-dlp (con --newline):
//   [download]  42.5% of  76.20MiB at  1.23MiB/s ETA 00:35  → 42.5
//   [download] 100% of  76.20MiB at  1.23MiB/s ETA 00:00  → 100
// Cualquier otra línea → null. Verificado con una descarga real (2026-12-09,
// Big Buck Bunny): el progreso sale por stdout (68 líneas [download] con %);
// stderr solo trae avisos. Se parsean AMBOS flujos por defensa (otra versión
// de yt-dlp o configuración podría sacarlo por stderr).
export function parsearProgreso(linea) {
  if (typeof linea !== 'string') return null;
  const m = /^\[download\]\s+(\d+(?:\.\d+)?)%/.exec(linea);
  return m ? Number(m[1]) : null;
}
// Línea de progreso sin %: tamaño desconocido, yt-dlp imprime solo lo
// bajado, p. ej. `[download]  10.50MiB at  2.10MiB/s ETA 00:10`.
export function esProgresoSinPorcentaje(linea) {
  return typeof linea === 'string' && /^\[download\]\s+[\d.]+ ?(?:KiB|MiB|GiB)\s+at\s/.test(linea);
}

// Limita los reportes de % al Worker (grueso, 2026-12-14: cada reporte
// reescribe la entrada de cola en R2; con 1 punto/2 s el progreso era un
// cajero que recuentaba): solo si cambió ≥5 puntos Y pasaron ≥5 s desde
// el último reporte. El reporte inicial (0 al empezar, cambio de estado)
// se registra con inicial() sin aplicar el umbral; las partes subidas se
// anotan aparte y directas (reportarProgreso con `partes`), sin pasar
// por este limitador.
export function crearLimitadorProgreso() {
  let ultimoValor = null, ultimoTiempo = 0;
  return {
    inicial(valor, ahora = Date.now()) { ultimoValor = valor; ultimoTiempo = ahora; },
    debe(valor, ahora = Date.now()) {
      if (ultimoValor === null) return true;
      if (Math.abs(valor - ultimoValor) < 5) return false;
      if (ahora - ultimoTiempo < 5000) return false;
      ultimoValor = valor; ultimoTiempo = ahora; return true;
    },
  };
}

// Reporta el % al Worker (POST /api/videos/:id/progreso). Nunca lanza: si el
// Worker no responde, la descarga sigue y el video queda en 'descargando' con
// el último % reportado. Los reportes van en cadena para que no lleguen
// desordenados (un 42 % no puede pisar un 50 %). Con `partes` (lote partes
// 2026-12-10) se anotan además las partes YA SUBIDAS a R2, para que la
// siguiente corrida las reutilice sin re-descargarlas.
// Una cadena POR id (2026-12-14, descargas simultáneas): con una sola
// cadena global, el % de una descarga esperaba al POST de las otras dos.
const cadenasReportes = new Map();
function reportarProgreso(id, porcentaje, partes = null) {
  // El porcentaje se limita a 0–100: la suma de las partes puede superar
  // el tamaño del archivo entero (cada parte lleva su propio moov, ~150 KB
  // por parte) y sin el tope el reporte de las últimas partes daba 101 y
  // el Worker lo rechazaba con 400 — con lo que la anotación de esa parte
  // se perdía (regresión 2026-12-10, vista en el E2E del descargador: dos
  // avisos 400 en las partes 18 y 19 de Big Buck Bunny).
  const pct = porcentaje == null ? null : Math.min(100, Math.max(0, Math.round(porcentaje)));
  const cadena = (cadenasReportes.get(id) || Promise.resolve()).then(async () => {
    try {
      const cuerpo = { porcentaje: pct };
      if (partes) cuerpo.partes = partes;
      const r = await worker(`/api/videos/${id}/progreso`, { method: 'POST', body: cuerpo });
      if (r.status !== 200) console.warn(`Aviso: no se pudo reportar el progreso de ${id} (${r.status}):`, String(r.texto || '').slice(0, 120));
    } catch (e) { console.warn(`Aviso: no se pudo reportar el progreso de ${id}:`, String(e?.message || e).slice(0, 120)); }
  });
  cadenasReportes.set(id, cadena);
  // No acumular cadenas de ids ya terminados (miles de ítems por corrida).
  cadena.finally(() => { if (cadenasReportes.get(id) === cadena) cadenasReportes.delete(id); });
  return cadena;
}

// Una descarga colgada es una entrada en 'descargando' cuyo último reporte
// tiene más de 40 min (la corrida que la llevaba se murió a media descarga).
// Sin actualizado (o con fecha inválida) también se retoma: son restos de
// una corrida anterior al reporte de progreso. Un 'descargando' reciente NO
// se toca: otra corrida lo está descargando ahora mismo.
export const COLGADO_MS = 40 * 60 * 1000;
export function esColgado(entrada, ahora = Date.now()) {
  if (!entrada || entrada.estado !== 'descargando') return false;
  if (!entrada.actualizado) return true;
  const t = new Date(entrada.actualizado).getTime();
  return !Number.isFinite(t) || ahora - t > COLGADO_MS;
}

// Topes de tiempo por paso (ms). Se pueden ajustar por entorno en el workflow;
// por defecto la descarga no supera el intervalo del cron (30 min) para no
// solapar dos corridas.
// Info/búsqueda (2026-12-14): 45 s, no 120 s. Una búsqueda ytsearch8 sana
// responde en segundos; con 120 s y 3 reintentos en el hueco, un ítem en
// timeout ocupaba su slot 450 s. El fallo transitorio ahora va al final
// del bloque (1 reintento), así que el tope corto no pierde el ítem.
const TIMEOUT_INFO_MS = Number(process.env.YTDLP_TIMEOUT_INFO_MS || 45_000);
const TIMEOUT_DESCARGA_MS = Number(process.env.YTDLP_TIMEOUT_MS || 25 * 60 * 1000);
const TIMEOUT_FFPROBE_MS = Number(process.env.FFPROBE_TIMEOUT_MS || 60_000);
const TIMEOUT_SUBIDA_MS = Number(process.env.WRANGLER_TIMEOUT_MS || 15 * 60 * 1000);
// Tope por parte (lote partes 2026-12-10): por defecto el de wrangler
// (300 MiB). VE_MAX_PARTE_BYTES lo baja solo para pruebas locales (p. ej.
// 5 MiB para partir Big Buck Bunny en local y probar el flujo partido de
// punta a punta sin un video real de 1 GB). VE_PARTE_SEG fija la duración
// de cada parte (pruebas locales; en producción la calcula planPartes).
export function maxParteBytes() {
  const v = Number(process.env.VE_MAX_PARTE_BYTES || MAX_PARTE_BYTES);
  return Number.isFinite(v) && v > 0 ? Math.floor(v) : MAX_PARTE_BYTES;
}
export function parteSegForzada() {
  const v = Number(process.env.VE_PARTE_SEG || 0);
  return Number.isFinite(v) && v > 0 ? Math.floor(v) : null;
}

// Reintento del descargador (2026-12-14, bloques): un fallo transitorio
// ya no duerme en su hueco con backoff; va al final del bloque con
// máximo 1 reintento por bloque (ver intentarItem en main).
// Reintento corto solo del POST /listo (el mp4 ya está en R2: no se
// re-descarga): esperas 10 s, 20 s por defecto.
const VE_LISTO_BACKOFF_BASE_MS = Number(process.env.VE_LISTO_BACKOFF_BASE_MS || 10_000);

// Cliente(s) de YouTube para yt-dlp. El defecto de yt-dlp 2026.12
// (tv_samsung, visionos) falló en la corrida #1 de Actions (2026-12-09
// 17:07) con «Sign in to confirm you're not a bot» en los 3 videos: la IP
// del runner está marcada. yt-dlp prueba TODOS los clientes de la lista y
// junta los formatos; que uno falle no para los demás, así que la lista
// amplia da más oportunidades. Orden: 'default' primero (los dos de
// defecto), luego web (formatos completos cuando no está marcado), android
// e ios al final (SABR: solo 360p, pero mejor que nada). 'web' NUNCA va
// primero ni solo: en esta versión de yt-dlp eso rompe con
// UnboundLocalError 'new_player_ytcfg'. Verificado 2026-12-09 con la lista
// exacta en los 2 videos fallidos: 82/42 formatos, mejor 720p (232),
// descarga real de 210 s OK (10,0 MB, miniatura OK).
const YTDLP_PLAYER_CLIENT = process.env.YTDLP_PLAYER_CLIENT || 'default,web,android,ios';

// Cookies de YouTube (opcional, para vencer el bot-check en la IP de
// Actions). El workflow escribe el secreto YOUTUBE_COOKIES a un archivo
// temporal y pasa su ruta en YT_COOKIES_FILE. Solo se usa si el archivo
// existe, es un archivo y no está vacío; en cualquier otro caso se corre
// sin cookies (y se registra así, sin fallar la corrida). El contenido del
// archivo nunca se imprime en logs (ni su ruta, ni su longitud).
export async function argsCookies() {
  const ruta = process.env.YT_COOKIES_FILE;
  if (!ruta) return [];
  try {
    const st = await fs.stat(ruta);
    if (!st.isFile() || st.size === 0) return [];
    return ['--cookies', ruta];
  } catch {
    return [];
  }
}

// Cookies de Instagram (historias, 2026-12-14): SOLO para historias
// (igs:), nunca para reels ni para otras fuentes. Ruta: IG_COOKIES_FILE
// o la convención de la VM ~/workspace/videos-estudio-script/
// instagram-cookies.txt (fuera del repo, chmod 600, la exporta el dueño;
// nunca se imprime su contenido ni su ruta en logs). Sin archivo útil
// devuelve [] y la historia falla claro y determinista (sin gastar
// intentos en masa: no se retoma sola hasta que haya sesión y se
// reintente a mano).
export const MOTIVO_SIN_SESION_IG = 'Falta sesión IG: exporta cookies de Instagram a la VM (instagram-cookies.txt) y reintenta la historia.';
export async function argsCookiesInstagram() {
  const ruta = process.env.IG_COOKIES_FILE || join(homedir(), '.videos-estudio', 'instagram-cookies.txt');
  try {
    const st = await fs.stat(ruta);
    if (!st.isFile() || st.size === 0) return [];
    return ['--cookies', ruta];
  } catch {
    return [];
  }
}

// Reintento de errores entre corridas: el Worker documenta /error como
// «reintento en la siguiente corrida», pero el descargador solo tomaba
// pendientes (los errores quedaban atorados para siempre). Se retoman los
// errores con menos de VE_ERROR_MAX_RUNS corridas fallidas (intentos lo
// cuenta /error, una por corrida fallida); al llegar al tope quedan en
// error hasta que el usuario los borre o los vuelva a añadir (eso reinicia
// intentos a 0). Sin esto, el bot-check de la corrida #1 (3/3 videos) no
// se habría reintentado nunca.
// EXCEPCIÓN determinista (2026-12-10, UXSxWVajMBg): un video de 225 min
// falla el tope de 60 min en CADA corrida; sin esta guarda la VM lo volvía
// a descargar entero hasta 3 veces (intento 1: timeout de 25 min; intento 2:
// descarga completa y ffprobe). El motivo guarda el mensaje («Tras N
// intentos: …»), así que los mismos fragmentos de esDeterminista deciden
// aquí: un error determinista NO se retoma solo; queda en error con su
// motivo hasta que el usuario lo borre o lo reintente a mano (Reintentar /
// re-añadir reinicia intentos a 0). vigia.sh espeja este chequeo (mismos
// fragmentos) para no lanzar correr.sh por un error así.
const VE_ERROR_MAX_RUNS = Math.max(1, Number(process.env.VE_ERROR_MAX_RUNS || 3));
export function esReintentableError(entrada) {
  return Boolean(entrada) && entrada.estado === 'error' && (Number(entrada.intentos) || 0) < VE_ERROR_MAX_RUNS && !esDeterminista(entrada.motivo);
}

function esperar(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// Errores DETERMINISTAS de descargarUno: no se reintentan (reintentarlo no
// cambiaría nada). Todo lo demás es transitorio (fallos de yt-dlp al
// leer/descargar, timeouts, fallos de subida a R2, errores de red) y ante la
// duda un error no listado es transitorio: al final acaba en /error como
// antes, solo más tarde.
const DETERMINISTAS = [
  'Es un video en vivo',        // en vivo en curso
  'y el máximo es',             // 'El video dura … y el máximo es 4:00:00' o
  // 'El video pesa … y el máximo es 4 GB': tope de duración o de tamaño.
  // El fragmento es genérico a propósito (no lleva el número): si el tope
  // vuelve a cambiar, el motivo viejo sigue reconociéndose como
  // determinista (p. ej. el de UXSxWVajMBg, «…el máximo es 60 min»).
  // También cubre 'La parte N pesa … y el máximo es 300 MB por parte'
  // (el 422 de /listo cuando una parte supera el tope).
  'metadatos inválidos',        // 'yt-dlp devolvió metadatos inválidos'
  'no produjo el mp4',          // 'La descarga no produjo el mp4'
  'No se pudo medir la duración',
  'no cabe en una parte',       // una parte que ni con el split más fino
  // (30 s) cabe en 300 MiB: ni reintentarlo ni partirlo más lo arregla.
  // En la práctica no se da (harían falta >80 Mbps sostenidos 30 s).
  // Instagram (lote 2026-12-10): sin login no cambiará en la siguiente
  // corrida. El primero es el error de cuenta privada / solo-seguidores
  // (incluida @vuneit); el segundo, un ítem sin vídeo (imagen de un
  // carrusel /p/ o publicación sin vídeo). vigia.sh espeja ambos.
  'only available for registered users',
  'No video formats found',
  // Facebook (lote 2026-12-10): el video pide inicio de sesión o es
  // privado. El motivo que ve el usuario es el claro en español
  // («Este video de Facebook necesita iniciar sesión…», ver
  // esErrorLoginFacebook); el inglés de yt-dlp se espeja también por si
  // llega sin traducir (p. ej. un /error de una corrida vieja).
  // vigia.sh espeja ambos.
  'necesita iniciar sesión',
  'Login required',
  // Spotify (lote mejoras 2026-12-11): sin emparejamiento en YouTube no
  // hay nada que bajar (reintentarlo a ciegas daría lo mismo); el bot-check
  // de la búsqueda tampoco se arregla solo; una lista de más de 50 no se
  // acorta sola; un enlace que Spotify no encuentra no aparece; y sin
  // credenciales un álbum/lista no se puede expandir. Todos se reintentan
  // a mano (Reintentar / re-añadir reinicia intentos a 0; en Spotify el
  // Reintentar además avanza intentoBusqueda al siguiente candidato).
  // vigia.sh espeja estos también (2026-12-22): sin ellos un Spotify en
  // error lanzaba el corredor cada 5 min para no hacer nada.
  'No encontré',
  'YouTube no dejó buscar ahora mismo',
  'más de 50 canciones',
  'Spotify no encontró',
  'Sin credenciales de Spotify',
  'más de 50 pistas',           // set de SoundCloud demasiado largo
  'caja Cursos',                // H2: un curso nunca se descarga
  'Falta sesión IG',            // historia sin cookies IG en la VM
  'más de 100 historias',       // contenedor/highlight demasiado grande
  'sin audio en streaming',     // Bandcamp sin stream (formats=[]): no se arregla reintentando
];
export function esDeterminista(mensaje) {
  return DETERMINISTAS.some((f) => String(mensaje || '').includes(f));
}

// Circuito timeout/bot-check (2026-12-14): un bot-check NO es un fallo del
// ítem, es del momento (YouTube marcando la IP); convertirlo en /error
// quemaba la cola (motivo determinista = no se retoma solo). Se clasifica
// aparte: el ítem se libera a pendiente sin gastar intentos y cuenta
// para abrir el circuito de la sonda. El timeout de info/búsqueda igual
// cuenta para el circuito, pero tras su reintento de bloque sí va a
// /error como transitorio de siempre (intentos+1, se retoma solo).
export function esBotCheck(mensaje) {
  return /youTube no dejó buscar|sign in to confirm|not a bot|confirm you.?re not a bot/i.test(String(mensaje || ''));
}
export function esTimeoutInfo(mensaje) {
  return /^Tiempo agotado \(\d+ s\) ejecutando yt-dlp\.$/.test(String(mensaje || '').trim());
}
// Disco lleno: tampoco es culpa del ítem. Se trata como el timeout (se
// reintenta al final del bloque y cuenta para el circuito): si le pasa a
// todos, la cola se libera sin gastar intentos en vez de quemarse entera.
export function esSinEspacio(mensaje) {
  return /no space left on device|ENOSPC/i.test(String(mensaje || ''));
}
// ¿La sonda dice que el momento está mal? Dominan = al menos 4 fallos
// timeout/bot-check y ningún éxito todavía. Con un solo éxito la corrida
// sigue (el fallo suelto va al final del bloque).
export function circuitoAbierto({ exitos, fallosCircuito, sonda = 9 }) {
  const umbral = Math.max(4, Math.ceil(Math.min(9, Math.max(1, sonda)) * 0.75));
  return exitos === 0 && fallosCircuito >= umbral;
}

// Tope por petición: sin él, un Worker que no contesta dejaba la corrida
// colgada hasta que el watchdog la mataba con todo a medias.
const TIMEOUT_WORKER_MS = Number(process.env.VE_WORKER_TIMEOUT_MS || 120_000);
async function worker(path, { method = 'GET', body = null } = {}) {
  const r = await fetch(process.env.WORKER_URL.replace(/\/$/, '') + path, {
    method,
    headers: { 'content-type': 'application/json', 'x-admin-key': process.env.ADMIN_KEY || '' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(TIMEOUT_WORKER_MS),
  });
  const texto = await r.text();
  let datos = null;
  try { datos = JSON.parse(texto); } catch { /* texto plano */ }
  return { status: r.status, datos, texto };
}

// Cola paginada (2026-12-13): /api/cola devuelve de 1000 en 1000
// {cola,total,limite,desde,siguiente}; los pendientes nuevos quedan en
// la página 2+. Seguir `siguiente` con ?desde= hasta null y juntar todo.
// Worker viejo sin paginación: una sola página, igual que antes.
async function leerColaCompleta() {
  let desde = 0;
  const todas = [];
  for (;;) {
    const r = await worker(desde ? `/api/cola?desde=${desde}` : '/api/cola');
    if (r.status !== 200) return r;
    todas.push(...(r.datos?.cola || []));
    const sig = r.datos?.siguiente;
    if (sig == null || !(sig > desde)) {
      return { ...r, datos: { ...(r.datos || {}), cola: todas } };
    }
    desde = sig;
  }
}

// Mide un archivo de audio o video local con ffprobe: duración en
// segundos (redondeada). Vale para mp4 y para mp3.
async function medirDuracion(archivo) {
  const probe = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', archivo], { timeoutMs: TIMEOUT_FFPROBE_MS });
  const duracionSeg = Math.round(Number(probe.out.trim()));
  if (!Number.isFinite(duracionSeg) || duracionSeg <= 0) throw new Error('No se pudo medir la duración del archivo.');
  return duracionSeg;
}

// Faststart (streaming 2026-12-15): moov al principio del mp4 para
// que el reproductor pinte el primer frame con los primeros bytes,
// sin pedir el final del archivo por Range. Sin esto, las partes
// cortadas con -c copy llevaban el moov al final (mdat primero) y el
// arranque pagaba un viaje extra al EOF. Va en todo corte/partido y
// en el remux del archivo de una sola parte.
export const MOVFLAGS_FASTSTART = ['-movflags', '+faststart'];
export async function aplicarFaststart(archivo) {
  const temporal = archivo.replace(/\.mp4$/i, '') + '.faststart.mp4';
  const r = await run('ffmpeg', ['-y', '-v', 'error', '-i', archivo, '-c', 'copy', '-map', '0', ...MOVFLAGS_FASTSTART, temporal], { timeoutMs: TIMEOUT_DESCARGA_MS });
  if (r.code !== 0) {
    await fs.rm(temporal, { force: true });
    throw new Error('ffmpeg no pudo aplicar faststart: ' + r.err.trim().split('\n').slice(-1)[0]);
  }
  const st = await fs.stat(temporal).catch(() => null);
  if (!st || st.size === 0) {
    await fs.rm(temporal, { force: true });
    throw new Error('El remux faststart no produjo el mp4.');
  }
  await fs.rename(temporal, archivo);
  return st.size;
}

// ¿El stderr de ffmpeg dice que no hay pista de audio? Con -vn y sin
// pista, ffmpeg no produce salida: 'Output file #0 does not contain any
// stream' (o 'matches no streams' con -map). Cualquier otro fallo de
// ffmpeg es un error (no «sin audio»).
export function esSinAudio(mensaje) {
  const m = String(mensaje || '');
  return /does not contain any stream/i.test(m) || /matches no streams/i.test(m);
}

// Extrae el audio de un archivo de video a mp3 (libmp3lame 128k). Devuelve
// {tamano, duracionSeg} medidos del mp3 real, o {sinAudio: true} si el
// video no tiene pista de audio. Cualquier otro fallo de ffmpeg lanza
// (el llamador decide: en la descarga es aviso + backfill después).
export async function extraerAudioMp3({ entrada, salida }) {
  const r = await run('ffmpeg', ['-y', '-v', 'error', '-i', entrada, '-vn', '-c:a', 'libmp3lame', '-b:a', '128k', salida], { timeoutMs: TIMEOUT_DESCARGA_MS });
  if (r.code !== 0) {
    // El «sin audio» se busca en el stderr COMPLETO: en ffmpeg 8 el
    // motivo («Output file does not contain any stream») sale 3 líneas
    // antes del final y las 2 últimas solo dicen «Invalid argument».
    if (esSinAudio(r.err)) return { sinAudio: true };
    throw new Error('ffmpeg no pudo extraer el audio: ' + r.err.trim().split('\n').slice(-2).join(' '));
  }
  const st = await fs.stat(salida).catch(() => null);
  if (!st || st.size === 0) {
    // ffmpeg salió 0 pero no dejó nada: sin pista (un mp3 real nunca
    // pesa 0 bytes).
    return { sinAudio: true };
  }
  const duracionSeg = await medirDuracion(salida);
  return { tamano: st.size, duracionSeg };
}

// Wrangler directo (2026-12-14): `npx --yes wrangler@3.114.0` por archivo
// pagaba la resolución de npx en cada subida (2–3 por ítem). Se resuelve
// UNA vez por proceso: VE_WRANGLER_BIN si existe; si no, el wrangler
// 3.114.0 ya cacheado por npx en ~/.npm/_npx (bin/wrangler.js, misma
// versión fijada); si no aparece, npx como siempre. Nunca otra versión
// a ciegas: la del caché se verifica en su package.json.
let wranglerCmdCache = null;
async function comandoWrangler() {
  if (wranglerCmdCache) return wranglerCmdCache;
  const candidatos = [];
  if (process.env.VE_WRANGLER_BIN) candidatos.push(process.env.VE_WRANGLER_BIN);
  try {
    const base = join(homedir(), '.npm', '_npx');
    for (const d of await fs.readdir(base).catch(() => [])) {
      const pkg = join(base, d, 'node_modules', 'wrangler', 'package.json');
      try {
        const version = JSON.parse(await fs.readFile(pkg, 'utf8'))?.version;
        if (version === '3.114.0') candidatos.push(join(base, d, 'node_modules', 'wrangler', 'bin', 'wrangler.js'));
      } catch { /* no es ese */ }
    }
  } catch { /* sin caché: npx */ }
  for (const c of candidatos) {
    if (existsSync(c)) { wranglerCmdCache = { cmd: process.execPath, pre: [c] }; return wranglerCmdCache; }
  }
  wranglerCmdCache = { cmd: 'npx', pre: ['--yes', 'wrangler@3.114.0'] };
  return wranglerCmdCache;
}
async function correrWrangler(args) {
  const { cmd, pre } = await comandoWrangler();
  return run(cmd, [...pre, ...args], { cwd: process.cwd(), timeoutMs: TIMEOUT_SUBIDA_MS });
}

// Sube un archivo a R2 con wrangler (en Actions, al bucket real; en local,
// --local). Lanza si wrangler falla.
// Lo subido en esta corrida, por si el video se borra a media descarga.
const subidas = new Set();
async function borrarSubidasDe(id, local) {
  for (const clave of [...subidas].filter((k) => k.startsWith(`videos/${id}/`) || k.startsWith(`videos/${id}.`))) {
    await borrarR2(clave, local);
    subidas.delete(clave);
  }
}
async function subirAR2(clave, archivo, tipo, local, bucket = 'videos-estudio-media') {
  const putArgs = ['r2', 'object', 'put', `${bucket}/${clave}`, '--file', archivo, '--content-type', tipo, ...(local ? ['--local'] : [])];
  const put = await correrWrangler(putArgs);
  if (put.code !== 0) throw new Error('No se pudo subir a R2: ' + put.err.trim().split('\n').slice(-2).join(' '));
  subidas.add(clave);
  return put;
}

// Descarga UNA invocación de yt-dlp (el video entero, con el descargador
// nativo) a `salidaBase` (sin extensión: yt-dlp añade .mp4 con la plantilla
// .%(ext)s). Con `miniatura` pide también la miniatura jpg junto al video.
// onProgreso(pct) recibe el % de ESTA invocación (0–100, o null si no se
// conoce el tamaño). Los trozos llegan por streaming y pueden partir una
// línea por la mitad: se acumula el resto.
function crearProgresoYtDlp(onProgreso) {
  const limitador = crearLimitadorProgreso();
  limitador.inicial(0);
  let restoLinea = '';
  let ultimoEnviado = 0;
  onProgreso(0);
  return (texto) => {
    restoLinea += texto;
    const partes = restoLinea.split('\n');
    restoLinea = partes.pop();
    for (const linea of partes) {
      const p = parsearProgreso(linea);
      if (p !== null) {
        const entero = Math.round(p);
        if (limitador.debe(entero)) { ultimoEnviado = entero; onProgreso(entero); }
      } else if (esProgresoSinPorcentaje(linea) && ultimoEnviado !== null) {
        // Tamaño desconocido: se está descargando pero no hay % que mostrar.
        ultimoEnviado = null; onProgreso(null);
      }
    }
  };
}

// Descarga el video entero con yt-dlp. `preArgs` trae los argumentos
// propios del origen (lote IG 2026-12-10): YouTube lleva --no-playlist y
// --extractor-args youtube:player_client; Instagram no lleva ninguno de los
// dos y un carrusel /p/ lleva --playlist-items con el ítem de vídeo elegido
// en el paso de metadatos. --max-filesize es la guarda de tamaño (para IG
// el tamaño no viene en el JSON, así que sin esto solo lo sabríamos tras
// bajarlo); la medición del archivo real tras la descarga sigue siendo la
// que decide.
async function descargarArchivo({ url, salidaBase, formato, cookies, miniatura, onProgreso, preArgs = [], origen = null }) {
  const args = [
    ...preArgs,
    '--js-runtimes', 'node', '--remote-components', 'ejs:github',
    ...cookies,
    '--newline',
    '-f', formato,
    '--merge-output-format', 'mp4',
    // Guarda de tamaño: si el archivo supera el tope, yt-dlp corta antes
    // de bajarlo entero (para IG el tamaño no viene en el JSON, así que
    // sin esto solo lo sabríamos tras bajarlo). La medición del archivo
    // real tras la descarga sigue siendo la que decide (ver abajo).
    '--max-filesize', String(MAX_BYTES),
  ];
  if (miniatura) args.push('--write-thumbnail', '--convert-thumbnails', 'jpg');
  // Sin --write-info-json (2026-12-14): nadie leía ese JSON; era escritura
  // y extracción redundantes por ítem. Fragmentos en paralelo solo en
  // video (en solo-audio no hay fragmentos que paralelizar).
  args.push('--concurrent-fragments', '4', '-o', salidaBase + '.%(ext)s', '--', url);
  const alRecibirDatos = crearProgresoYtDlp(onProgreso);
  const dl = await run('yt-dlp', args, { timeoutMs: TIMEOUT_DESCARGA_MS, onData: alRecibirDatos });
  if (dl.code !== 0) {
    // El corte por --max-filesize es determinista (el tope no va a
    // cambiar en la siguiente corrida): mismo mensaje que la medición
    // post-descarga para que esDeterminista lo reconozca.
    if (/max-filesize/i.test(dl.err)) throw new Error(`El video pesa más de ${fmtTamano(MAX_BYTES)} y el máximo es ${fmtTamano(MAX_BYTES)}.`);
    // Facebook (lote 2026-12-10): pide inicio de sesión o es privado —
    // mismo mensaje claro que al leer los metadatos (ver descargarUno).
    if (origen === 'facebook' && esErrorLoginFacebook(dl.err)) throw new Error('Este video de Facebook necesita iniciar sesión o es privado y no se puede descargar.');
    if (origen && origen !== 'youtube' && /login required|log in|logged-in|sign in|private|registered users/i.test(dl.err))
      throw new Error(`Este contenido de ${origen} necesita iniciar sesión o es privado y no se puede descargar.`);
    throw new Error('yt-dlp no pudo descargar el video: ' + dl.err.trim().split('\n').slice(-2).join(' '));
  }
  const archivo = salidaBase + '.mp4';
  const st = await fs.stat(archivo).catch(() => null);
  if (!st) throw new Error('La descarga no produjo el mp4.');
  return { st, archivo };
}

// Parte un mp4 LOCAL con ffmpeg -c copy (sin re-codificar): el corte cae en
// keyframes, así que la duración medida de cada parte puede desviarse unos
// segundos del segmento pedido (la tolerancia de /listo lo cubre). Devuelve
// las partes medidas [{inicioSeg, duracionSeg, tamano, archivo}]. Si una
// parte sigue sin caber se vuelve a partir más fino (mismo criterio que el
// plan: hasta MIN_SEGMENTO_SEG).
async function partirArchivoLocal(archivo, segmentos, dir, id, topeParte) {
  const partes = [];
  async function procesar(inicioSeg, duracionSeg) {
    const salida = join(dir, `${id}.local-${inicioSeg}.mp4`);
    const corte = await run('ffmpeg', ['-y', '-v', 'error', '-ss', String(inicioSeg), '-i', archivo, '-t', String(duracionSeg), '-c', 'copy', '-map', '0', ...MOVFLAGS_FASTSTART, salida], { timeoutMs: TIMEOUT_DESCARGA_MS });
    if (corte.code !== 0) throw new Error('ffmpeg no pudo partir el video: ' + corte.err.trim().split('\n').slice(-1)[0]);
    const st = await fs.stat(salida).catch(() => null);
    if (!st) throw new Error('La descarga no produjo el mp4.');
    if (st.size > topeParte && duracionSeg > MIN_SEGMENTO_SEG) {
      await fs.rm(salida, { force: true });
      const mitad = Math.max(MIN_SEGMENTO_SEG, Math.floor(duracionSeg / 2));
      await procesar(inicioSeg, mitad);
      await procesar(inicioSeg + mitad, duracionSeg - mitad);
      return;
    }
    if (st.size > topeParte) throw new Error(`La parte (${duracionSeg} s) no cabe en una parte: pesa ${fmtTamano(st.size)} y el máximo es ${fmtTamano(topeParte)}.`);
    const dur = await medirDuracion(salida);
    partes.push({ inicioSeg, duracionSeg: dur, tamano: st.size, archivo: salida });
  }
  for (const s of segmentos) await procesar(s.inicioSeg, s.duracionSeg);
  return partes;
}

// H2 (2026-12-12): un curso NUNCA se descarga (corrección el dueño:
// guardar/ver en Cursos). El Worker no lo encola, pero el descargador
// es la última puerta: si una entrada cu:/origen curso (o fuente-curso
// nativa ka:/co:/ex:/pl:, o curso:true) apareciera en la cola —bug,
// siembra manual, Worker viejo— se rechaza aquí sin tocar yt-dlp.
export function esEntradaCurso(entrada) {
  if (!entrada || typeof entrada !== 'object') return false;
  const id = String(entrada.id || '');
  const origen = entrada.origen || origenDeId(id);
  return entrada.curso === true || id.startsWith('cu:') || /^(ka|co|ex|pl):/.test(id)
    || origen === 'curso' || origen === 'khan' || origen === 'coursera' || origen === 'edx';
}
export const MOTIVO_CURSO_NO_DESCARGA = 'Es un curso de la caja Cursos: se guarda y se ve en la app, no se descarga.';

export async function descargarUno({ id, url, dir, local, cookiesArgs = null, calidad = '720p', origen = null, partesPrevias = null, soloAudio = false, metaConocida = null, caratulaArchivo = null }) {
  if (esEntradaCurso({ id, origen })) throw new Error(MOTIVO_CURSO_NO_DESCARGA);
  const org = origen || origenDeId(id);
  // Las cookies son de YouTube (secreto YOUTUBE_COOKIES): para Instagram
  // y Facebook no se pasan — ambos lotes corren sin login y sin cookies.
  // EXCEPCIÓN historias IG (igs:, 2026-12-14): necesitan sesión; se usan
  // las cookies IG de la VM si existen y si no se falla claro ANTES de
  // llamar a yt-dlp (determinista, sin gastar intentos en masa).
  const esHistoria = String(id || '').startsWith('igs:');
  let cookies = [];
  if (org === 'youtube') cookies = cookiesArgs ?? await argsCookies();
  else if (esHistoria) {
    cookies = await argsCookiesInstagram();
    if (!cookies.length) throw new Error(MOTIVO_SIN_SESION_IG);
  }
  // --extractor-args youtube:player_client solo tiene sentido para
  // YouTube; para Instagram no se pasa nada propio del extractor.
  const argsExtractor = org === 'youtube' ? ['--extractor-args', `youtube:player_client=${YTDLP_PLAYER_CLIENT}`] : [];
  // Impersonación (lote fuentes 2026-12-12): Dailymotion la exige
  // (curl_cffi en el venv del corredor) y desde que el CA del proxy de
  // la VM rotó (2026-12-12 17:29 UTC) yt-dlp con certifi rechaza el
  // certificado MITM en TODAS las fuentes (YouTube incluido: la cola
  // Spotify empezó a fallar con CERTIFICATE_VERIFY_FAILED); con
  // --impersonate chrome, curl_cffi usa el CA del sistema y pasa.
  // Verificado 2026-12-12: YouTube, IG, TED, TikTok y Archive.org OK
  // impersonados. Va en todas las invocaciones de yt-dlp del script.
  const argsImpersonate = ['--impersonate', 'chrome'];
  // SoundCloud y Bandcamp son solo-audio forzado (como Spotify).
  if (org === 'soundcloud' || org === 'bandcamp') soloAudio = true;
  // Calidad elegida al encolar (campo `calidad` de la cola): el selector
  // -f de yt-dlp varía con ella y con el origen; ausente o inválida → 720p.
  const formato = formatoYtDlp(calidad, org);
  const base = join(dir, id);
  const topeParte = maxParteBytes();
  // Sin --no-playlist para Instagram: un /p/ carrusel es una lista y con
  // --no-playlist yt-dlp solo mira el primer ítem (si es una imagen, falla
  // con «No video formats found» aunque haya 5 vídeos). Sin él,
  // --print-json emite un JSON por ítem de vídeo y se toma el primero.
  // Para YouTube se conserva --no-playlist (un vídeo de una lista se baja solo).
  // Una sola extracción (2026-12-14): en solo-audio de YouTube con
  // metaConocida (Spotify: buscarEnYoutube ya devolvió id/título/duración
  // del candidato que pasó la regla estricta) NO se corre el --print-json
  // previo: era una segunda extracción completa antes de la descarga,
  // que extrae otra vez. La duración se verifica igual del mp3 real y el
  // tope de duración se aplica sobre la conocida. Sin meta conocida
  // (video, o solo-audio directo sin duración) el flujo es el de siempre.
  const saltarInfo = soloAudio && org === 'youtube' && metaConocida
    && Number.isFinite(Number(metaConocida.duracionSeg)) && Number(metaConocida.duracionSeg) > 0;
  const info = saltarInfo
    ? { code: 0, out: JSON.stringify({ title: metaConocida.titulo || ('Video ' + id), duration: Number(metaConocida.duracionSeg) }), err: '' }
    : await run('yt-dlp', ['--print-json', ...(org === 'youtube' ? ['--no-playlist'] : []), '--skip-download', '--js-runtimes', 'node', '--remote-components', 'ejs:github', ...argsExtractor, ...argsImpersonate, ...cookies, '--', url], { timeoutMs: TIMEOUT_INFO_MS });
  // El JSON puede venir en varias líneas (carrusel IG: una por ítem de
  // vídeo; las imágenes no emiten JSON, solo error por stderr). Se toma
  // el primer objeto válido; si hay más de uno, se guarda su
  // playlist_index para acotar la descarga a ese ítem. OJO: con un
  // carrusel yt-dlp sale con código != 0 (los ítems de imagen fallan)
  // AUNQUE el stdout traiga los JSONs de los vídeos: el código solo
  // decide si no se parseó ningún JSON; si hay al menos uno, se sigue.
  let meta = null;
  let entradasJson = 0;
  let indiceLista = null;
  for (const linea of info.out.split('\n')) {
    const recortada = linea.trim();
    if (!recortada.startsWith('{')) continue;
    let c = null;
    try { c = JSON.parse(recortada); } catch { continue; }
    if (!c || typeof c !== 'object' || !(c.id || c.title)) continue;
    entradasJson++;
    if (!meta) {
      meta = c;
      if (Number.isInteger(c.playlist_index)) indiceLista = c.playlist_index;
    }
  }
  if (!meta) {
    // Facebook (lote 2026-12-10): un video que pide inicio de sesión o es
    // privado falla aquí; el motivo en español es el que ve el usuario en
    // la tarjeta (y es determinista: no se reintenta solo).
    if (org === 'facebook' && esErrorLoginFacebook(info.err)) throw new Error('Este video de Facebook necesita iniciar sesión o es privado y no se puede descargar.');
    if (esHistoria && /login required|log in|logged-in|sign in|private|registered users/i.test(info.err))
      throw new Error(MOTIVO_SIN_SESION_IG);
    if (org !== 'youtube' && /login required|log in|logged-in|sign in|private|registered users/i.test(info.err))
      throw new Error(`Este contenido de ${org} necesita iniciar sesión o es privado y no se puede descargar.`);
    if (info.code !== 0) throw new Error('yt-dlp no pudo leer el video: ' + info.err.trim().split('\n').pop());
    throw new Error('yt-dlp devolvió metadatos inválidos.');
  }
  // Bandcamp sin streaming (2026-12-14): la pista existe pero yt-dlp
  // devuelve formats=[] (solo compra / sin stream público). Error
  // determinista en español; en un álbum se salta sin abortar el resto.
  if (org === 'bandcamp' && Array.isArray(meta.formats) && meta.formats.length === 0)
    throw new Error('Esta pista de Bandcamp está sin audio en streaming (solo compra o sin stream público) y no se puede descargar.');
  // Instagram: meta.title es genérico («Video by <usuario>»); el título
  // útil es la caption (description): primera línea no vacía. Si no hay
  // caption, vale el título genérico; si no hay nada, 'Video <id>'.
  let titulo;
  if (['instagram', 'tiktok', 'x', 'reddit'].includes(org)) {
    const primera = String(meta.description || '').split('\n').map((l) => l.trim()).find(Boolean);
    titulo = String(primera || meta.title || ('Video ' + id)).slice(0, 200);
  } else {
    titulo = String(meta.title || ('Video ' + id)).slice(0, 200);
  }
  // Un en vivo en curso no termina nunca: yt-dlp lo descargaría sin fin y
  // colgaría la corrida. Se rechaza con motivo claro; se puede añadir de
  // nuevo cuando haya terminado. Solo aplica a YouTube y Facebook
  // (Instagram no tiene en vivos descargables por aquí).
  if (meta.is_live) throw new Error('Es un video en vivo: no se puede descargar hasta que termine. Añádelo de nuevo cuando haya terminado.');
  // Duración del metadato (lote partes + lote IG + lote FB): en Instagram
  // NO viene (null) y se mide del archivo real tras descargar, como el
  // tamaño; en Facebook SÍ viene (9,6 s el reel de prueba) pero no se
  // exige: si faltara se mide igual del archivo real. Solo YouTube exige
  // aquí una duración válida. Sin duración ni estimación, la decisión de
  // partida es «una sola parte» y la verificación del tamaño real tras
  // descargar decide el re-partido en cualquier caso.
  const duracionMeta = Number.isFinite(Number(meta.duration)) ? Math.round(Number(meta.duration)) : null;
  if (org === 'youtube' && (duracionMeta === null || duracionMeta <= 0)) throw new Error('No se pudo medir la duración del video.');
  if (duracionMeta !== null && duracionMeta > MAX_DURACION_SEG) throw new Error(`El video dura ${fmtDuracion(duracionMeta)} y el máximo es ${fmtDuracion(MAX_DURACION_SEG)}.`);
  // Decisión de partida (lote partes 2026-12-10): el tope es por TAMAÑO,
  // no por duración. Se estima el tamaño total con los filesize del
  // metadato; si cabe en una sola subida (≤300 MiB) va el flujo de siempre;
  // si no, se parte en bloques de hasta 1 h. Sin estimación (metadato sin
  // filesize) se parte si dura más de 1 h: la verificación del tamaño real
  // tras descargar decide el re-partido en cualquier caso.
  const bytesPorSeg = estimarBytesPorSeg(meta, calidad);
  const estimadoTotal = bytesPorSeg && duracionMeta ? bytesPorSeg * duracionMeta : null;
  const unaSolaParte = estimadoTotal !== null ? estimadoTotal <= topeParte : (duracionMeta !== null ? duracionMeta <= MAX_PARTE_SEG : true);
  // Progreso: al empezar se reporta 0 (la lista pasa de «Pendiente» a
  // «Descargando 0 %») y luego cada línea [download] N% de yt-dlp, limitada
  // a cambio ≥1 punto y ≥2 s desde el último reporte. En un video partido
  // el % es GLOBAL: la descarga pesa 0–60 %, el partido 60–70 % y la subida
  // de las partes 70–100 %. En uno de una sola parte la descarga es 0–100 %
  // como siempre (la subida posterior es rápida).
  const limitadorGlobal = crearLimitadorProgreso();
  limitadorGlobal.inicial(0);
  await reportarProgreso(id, 0);
  const reportarAbs = (fraccion) => {
    const pct = Math.min(100, Math.max(0, Math.round(fraccion * 100)));
    if (limitadorGlobal.debe(pct)) reportarProgreso(id, pct);
  };
  const pesoDescarga = unaSolaParte ? 1 : 0.6;
  if (soloAudio) {
    // Solo audio (lote audio 2026-12-10): solo la pista de audio
    // (bestaudio) convertida a mp3 por yt-dlp; sin video, sin partes,
    // sin split. La miniatura se pide igual (es la portada del ítem).
    // El progreso es 0–100 % directo (no hay peso de descarga/split).
    const formatoAudio = formatoAudioYtDlp(org);
    const audioArgs = [
      ...(org === 'youtube' ? ['--no-playlist'] : []), ...argsExtractor, ...argsImpersonate,
      ...(entradasJson > 1 && indiceLista !== null ? ['--playlist-items', String(indiceLista)] : []),
      '--js-runtimes', 'node', '--remote-components', 'ejs:github',
      ...cookies, '--newline',
      '-f', formatoAudio,
      '--extract-audio', '--audio-format', 'mp3', '--audio-quality', '128k',
      '--max-filesize', String(MAX_BYTES),
      // Con carátula de Spotify ya bajada no se pide la miniatura de
      // YouTube: antes se subía y la carátula la sobrescribía (una subida
      // wrangler tirada por pista).
      ...(caratulaArchivo ? [] : ['--write-thumbnail', '--convert-thumbnails', 'jpg']),
      '-o', base + '.%(ext)s', '--', url,
    ];
    const alRecibirDatos = crearProgresoYtDlp((p) => { if (p !== null) reportarAbs(p / 100); else reportarProgreso(id, null); });
    const dl = await run('yt-dlp', audioArgs, { timeoutMs: TIMEOUT_DESCARGA_MS, onData: alRecibirDatos });
    if (dl.code !== 0) {
      if (/max-filesize/i.test(dl.err)) throw new Error(`El audio pesa más de ${fmtTamano(MAX_BYTES)} y el máximo es ${fmtTamano(MAX_BYTES)}.`);
      throw new Error('yt-dlp no pudo descargar el audio: ' + dl.err.trim().split('\n').slice(-2).join(' '));
    }
    const mp3 = base + '.mp3';
    const stAudio = await fs.stat(mp3).catch(() => null);
    if (!stAudio) throw new Error('La descarga no produjo el mp3.');
    const duracionAudio = await medirDuracion(mp3);
    if (duracionAudio > MAX_DURACION_SEG) throw new Error(`El audio dura ${fmtDuracion(duracionAudio)} y el máximo es ${fmtDuracion(MAX_DURACION_SEG)}.`);
    if (stAudio.size > MAX_BYTES) throw new Error(`El audio pesa ${fmtTamano(stAudio.size)} y el máximo es ${fmtTamano(MAX_BYTES)}.`);
    // Audio + imagen en paralelo (2026-12-14): dos wrangler a la vez en
    // vez de en serie. La imagen es best-effort (subirThumb no lanza); el
    // audio sí manda: si su subida falla, el ítem falla como antes.
    const [tieneThumb] = await Promise.all([
      caratulaArchivo
        ? subirThumb({ id, dir, local, thumb: caratulaArchivo })
        : subirThumb({ id, dir, local, thumb: base + '.jpg' }),
      subirAR2(`videos/${id}/audio.mp3`, mp3, 'audio/mpeg', local),
    ]);
    reportarAbs(1);
    return { id, titulo, duracionSeg: duracionAudio, tamano: stAudio.size, tieneThumb, soloAudio: true, tamanoAudio: stAudio.size, duracionAudioSeg: duracionAudio, partes: [], ...(meta.uploader ? { autor: String(meta.uploader).slice(0, 80) } : {}), ...(meta.uploader_id ? { autorUsuario: String(meta.uploader_id).slice(0, 64) } : {}), ...(esHistoria ? { historia: true } : {}) };
  }
  // Descarga ENTERA con el descargador nativo de yt-dlp (fragmentos en
  // paralelo, ~1,4 MB/s desde la VM). Si el archivo ya está en el dir de
  // un intento anterior de esta misma corrida y su duración coincide con
  // el metadato, se reutiliza sin bajarlo de nuevo.
  let st, archivo;
  const yaDescargado = await fs.stat(base + '.mp4').catch(() => null);
  if (yaDescargado) {
    try {
      const durYa = await medirDuracion(base + '.mp4');
      if (duracionMeta !== null && Math.abs(durYa - duracionMeta) <= 2) {
        console.log(`  el archivo entero ya está descargado (${fmtTamano(yaDescargado.size)}): se reutiliza.`);
        st = yaDescargado; archivo = base + '.mp4';
        reportarAbs(pesoDescarga);
      }
    } catch { /* no se puede medir: se descarga de nuevo */ }
  }
  if (!st) {
    ({ st, archivo } = await descargarArchivo({
      url, salidaBase: base, formato, cookies, miniatura: true, origen: org,
      // Carrusel IG: bajar solo el ítem de vídeo elegido en el paso de
      // metadatos (su playlist_index); sin esto se bajarían todos los
      // ítems de vídeo del carrusel sobre el mismo nombre de salida.
      // Sin índice (no es lista) no se pasa.
      preArgs: [...(org === 'youtube' ? ['--no-playlist'] : []), ...argsExtractor, ...argsImpersonate, ...(entradasJson > 1 && indiceLista !== null ? ['--playlist-items', String(indiceLista)] : [])],
      onProgreso: (p) => { if (p !== null) reportarAbs((p / 100) * pesoDescarga); else reportarProgreso(id, null); },
    }));
  }
  const duracionSeg = await medirDuracion(archivo);
  if (duracionSeg > MAX_DURACION_SEG) throw new Error(`El video dura ${fmtDuracion(duracionSeg)} y el máximo es ${fmtDuracion(MAX_DURACION_SEG)}.`);
  if (st.size > MAX_BYTES) throw new Error(`El video pesa ${fmtTamano(st.size)} y el máximo es ${fmtTamano(MAX_BYTES)}.`);
  const thumb = base + '.jpg';
  // Audio (lote 2026-12-10): se extrae del mp4 ya bajado — antes del
  // split, porque aquí el archivo entero está en local — y se sube a R2
  // como videos/<id>/audio.mp3. Best-effort: si no hay pista, sinAudio
  // (el backfill no lo reintenta); si ffmpeg falla por otra cosa, aviso
  // y el video queda listo sin audio (el backfill lo genera después).
  let audio = null;
  try {
    const mp3 = base + '.audio.mp3';
    const rAudio = await extraerAudioMp3({ entrada: archivo, salida: mp3 });
    if (rAudio.sinAudio) {
      audio = { sinAudio: true };
    } else {
      await subirAR2(`videos/${id}/audio.mp3`, mp3, 'audio/mpeg', local);
      audio = { tamanoAudio: rAudio.tamano, duracionAudioSeg: rAudio.duracionSeg };
      console.log(`  audio: mp3 listo (${rAudio.duracionSeg} s, ${fmtTamano(rAudio.tamano)}).`);
    }
  } catch (e) {
    console.warn('Aviso: no se pudo extraer el audio (el backfill lo intentará):', String(e?.message || e).slice(0, 120));
  }
  await fs.rm(base + '.audio.mp3', { force: true });
  if (st.size <= topeParte) {
    // --- Una sola parte: remux faststart antes de subir (moov al
    // principio; el merge de yt-dlp lo deja pesado y no siempre al
    // frente). Best-effort: si ffmpeg falla, sube el original. ---
    try {
      const tamanoFaststart = await aplicarFaststart(archivo);
      st = { ...st, size: tamanoFaststart };
    } catch (e) {
      console.warn('Aviso: faststart no aplicado, sube el original:', String(e?.message || e).slice(0, 120));
    }
    const [tieneThumb] = await Promise.all([
      subirThumb({ id, dir, local, thumb }),
      subirAR2(`videos/${id}.mp4`, archivo, 'video/mp4', local),
    ]);
    reportarAbs(1);
    return { id, titulo, duracionSeg, tamano: st.size, tieneThumb, partes: [{ n: 1, archivo: `videos/${id}.mp4`, duracionSeg, tamano: st.size, inicioSeg: 0 }], ...(audio || {}), ...(meta.uploader ? { autor: String(meta.uploader).slice(0, 80) } : {}), ...(meta.uploader_id ? { autorUsuario: String(meta.uploader_id).slice(0, 64) } : {}), ...(esHistoria ? { historia: true } : {}) };
  }
  // --- Partido: el archivo ya está descargado; se parte EN LOCAL con
  // ffmpeg -c copy y se sube parte por parte (ver subirPartidoLocal). ---
  console.log(`  el video pesa ${fmtTamano(st.size)} (más de ${fmtTamano(topeParte)} por parte): lo parto en local.`);
  const rPartido = await subirPartidoLocal({ id, dir, local, titulo, archivoEntero: archivo, duracionSeg, tamano: st.size, topeParte, partesPrevias, reportarAbs, thumb });
  return { ...rPartido, ...(audio || {}), ...(meta.uploader ? { autor: String(meta.uploader).slice(0, 80) } : {}), ...(meta.uploader_id ? { autorUsuario: String(meta.uploader_id).slice(0, 64) } : {}), ...(esHistoria ? { historia: true } : {}) };
}

// Sube la miniatura si existe (best-effort: si falla, aviso y se sigue).
async function subirThumb({ id, dir, local, thumb }) {
  const tieneThumb = await fs.stat(thumb).then(() => true).catch(() => false);
  if (!tieneThumb) return false;
  try {
    await subirAR2(`videos/${id}.jpg`, thumb, 'image/jpeg', local);
    return true;
  } catch (e) {
    console.warn('Aviso: no se pudo subir la miniatura:', String(e?.message || e).slice(0, 120));
    return false;
  }
}

// ¿El plan de partes cambió desde el intento anterior? La primera parte
// registrada debe empezar en 0 y durar (medida, con tolerancia de 15 s por
// el corte en keyframes) lo que dura el primer segmento del plan actual.
// Si no encaja, las partes viejas son de otro plan y hay que borrarlas.
export function planObsoleto(previas, primerSegmentoDuracion) {
  if (!Array.isArray(previas) || !previas.length) return false;
  const primera = previas.find((p) => p && Number(p.inicioSeg) === 0);
  return !primera || Math.abs(Number(primera.duracionSeg) - primerSegmentoDuracion) > 15;
}
// ¿Hay una parte ya subida que cubre este segmento? Debe coincidir inicio
// y duración (medida, ±2 s: el mismo archivo partido da el mismo corte),
// llevar el número que toca y la clave que le corresponde, y pesar menos
// del tope. Sin eso se vuelve a subir (nunca se reutiliza a ciegas).
export function partePreviaValida(previas, { inicioSeg, duracionSeg, n, id, topeParte }) {
  if (!Array.isArray(previas)) return null;
  return previas.find((p) => p && Number(p.n) === n && Number(p.inicioSeg) === inicioSeg
    && Math.abs(Number(p.duracionSeg) - duracionSeg) <= 2 && p.archivo === archivoParte(id, n)
    && Number(p.tamano) > 0 && Number(p.tamano) <= topeParte) || null;
}

// Parte el mp4 entero en local y sube cada parte a R2 (lote partes
// 2026-12-10). Cada parte subida se anota en la cola (POST /progreso con
// `partes`) ANTES de pasar a la siguiente: si la corrida muere, la
// siguiente reutiliza las partes ya subidas sin re-subirlas (la descarga
// del archivo entero se repite por la vía rápida nativa, ~11 min para
// 1,09 GB, porque el split es local y el dir temporal no sobrevive entre
// corridas; dentro de la misma corrida el archivo se reutiliza, ver
// descargarUno). Si una parte ya estaba subida en un intento anterior
// (partesPrevias, con mismo inicio y duración y el número que toca), se
// reutiliza sin subirla. La confianza es el registro: solo se anota una
// parte tras un `put` con código 0 (la subida a R2 es atómica: un put
// fallido no deja un objeto parcial).
// Devuelve lo mismo que el flujo de una parte, con `partes` completo.
async function subirPartidoLocal({ id, dir, local, titulo, archivoEntero, duracionSeg, tamano, topeParte, partesPrevias, reportarAbs, thumb }) {
  const bytesPorSeg = tamano / duracionSeg;
  const duracionParteSeg = parteSegForzada();
  const segmentos = duracionParteSeg
    ? (() => { const out = []; let ini = 0; while (ini < duracionSeg) { const d = Math.min(duracionParteSeg, duracionSeg - ini); out.push({ inicioSeg: ini, duracionSeg: d }); ini += d; } return out; })()
    : planPartes(duracionSeg, bytesPorSeg, topeParte);
  const previas = Array.isArray(partesPrevias) ? partesPrevias : [];
  // El split local es ANTES del chequeo de plan: la primera parte REAL
  // (tras re-partir por mitades) puede durar menos que el primer segmento
  // del plan (p. ej. segmento de 60 s re-partido en dos de 30 s porque cada
  // uno pesa más del tope). Comparar contra el segmento (60 s) borraría
  // las partes ya subidas en cada reintento; contra la parte local (30 s)
  // solo se borran si el plan de verdad cambió.
  const locales = await partirArchivoLocal(archivoEntero, segmentos, dir, id, topeParte);
  // Si el plan cambió desde el intento anterior (otra estimación), las
  // partes viejas ya no encajan: se borran de R2 y se empieza de cero, para
  // no dejar huérfanos con números que ya no corresponden.
  if (planObsoleto(previas, locales[0].duracionSeg)) {
    console.log('  el plan de partes cambió desde el intento anterior: borro las partes viejas y empiezo de cero.');
    for (const p of previas) await borrarR2(p.archivo, local);
    previas.length = 0;
  }
  reportarAbs(0.7);
  const partes = [];
  let subidosBytes = 0;
  for (let i = 0; i < locales.length; i++) {
    const L = locales[i];
    const n = i + 1;
    const clave = archivoParte(id, n);
    const previa = partePreviaValida(previas, { inicioSeg: L.inicioSeg, duracionSeg: L.duracionSeg, n, id, topeParte });
    if (previa) {
      console.log(`  parte ${n} ya subida (${fmtTamano(previa.tamano)}): se reutiliza.`);
      partes.push({ n, archivo: clave, duracionSeg: Math.round(Number(previa.duracionSeg)), tamano: Math.round(Number(previa.tamano)), inicioSeg: L.inicioSeg });
    } else {
      await subirAR2(clave, L.archivo, 'video/mp4', local);
      const parte = { n, archivo: clave, duracionSeg: L.duracionSeg, tamano: L.tamano, inicioSeg: L.inicioSeg };
      partes.push(parte);
      // Anotar la parte subida ANTES de seguir: si la corrida muere aquí,
      // la siguiente la reutiliza (reanudación por partes).
      await reportarProgreso(id, Math.round((0.7 + 0.3 * ((subidosBytes + L.tamano) / tamano)) * 100), partes);
      console.log(`  parte ${n}: subida (${L.duracionSeg} s, ${fmtTamano(L.tamano)}).`);
    }
    subidosBytes += L.tamano;
    reportarAbs(0.7 + 0.3 * (subidosBytes / tamano));
    await fs.rm(L.archivo, { force: true });
  }
  const duracionTotal = partes.reduce((a, p) => a + p.duracionSeg, 0);
  const tamanoTotal = partes.reduce((a, p) => a + p.tamano, 0);
  if (duracionTotal > MAX_DURACION_SEG) throw new Error(`El video dura ${fmtDuracion(duracionTotal)} y el máximo es ${fmtDuracion(MAX_DURACION_SEG)}.`);
  if (tamanoTotal > MAX_BYTES) throw new Error(`El video pesa ${fmtTamano(tamanoTotal)} y el máximo es ${fmtTamano(MAX_BYTES)}.`);
  const tieneThumb = await subirThumb({ id, dir, local, thumb });
  reportarAbs(1);
  return { id, titulo, duracionSeg: duracionTotal, tamano: tamanoTotal, tieneThumb, partes };
}

// Borra un objeto de R2 (limpieza de huérfanos cuando /listo rechaza).
async function borrarR2(clave, local, bucket = 'videos-estudio-media') {
  const r = await correrWrangler(['r2', 'object', 'delete', `${bucket}/${clave}`, ...(local ? ['--local'] : [])]);
  if (r.code !== 0) console.warn('Aviso: no se pudo borrar el huérfano en R2:', clave, r.err.trim().split('\n').slice(-1)[0]);
}

// POST /listo con su propio reintento corto (P1-4): el mp4 ya está en R2,
// así que solo se reintenta el POST, nunca la descarga. Reintenta hasta 3
// veces si falla por 5xx o por error de red (fetch que lanza), con esperas
// 10 s, 20 s. 410 (lápida), 400 y 422 son deterministas: sin reintento.
async function postListo(id, r) {
  // Audio (lote 2026-12-10): el cuerpo lleva los campos de audio cuando
  // los hay — tamanoAudio/duracionAudioSeg del mp3 (video normal) o
  // soloAudio con las medidas del mp3 (el ítem ES el audio, sin partes);
  // sinAudio cuando el video no tiene pista. Sin ninguno, /listo no toca
  // el audio (el backfill lo genera después).
  const cuerpo = { titulo: r.titulo, duracionSeg: r.duracionSeg, tamano: r.tamano };
  // Ítems expandidos sin cola propia (pistas de un set de SoundCloud):
  // carpeta/origen/url/calidad del contenedor viajan en el cuerpo.
  if (r.carpeta) cuerpo.carpeta = r.carpeta;
  if (r.origen) cuerpo.origen = r.origen;
  if (r.url) cuerpo.url = r.url;
  if (r.calidad) cuerpo.calidad = r.calidad;
  if (r.autor) cuerpo.autor = r.autor;
  if (r.autorUsuario) cuerpo.autorUsuario = r.autorUsuario;
  if (r.historia) cuerpo.historia = true;
  if (r.soloAudio) {
    cuerpo.soloAudio = true; cuerpo.tamanoAudio = r.tamanoAudio; cuerpo.duracionAudioSeg = r.duracionAudioSeg;
  } else {
    if (Array.isArray(r.partes)) cuerpo.partes = r.partes;
    if (r.tamanoAudio) { cuerpo.tamanoAudio = r.tamanoAudio; cuerpo.duracionAudioSeg = r.duracionAudioSeg; }
    if (r.sinAudio) cuerpo.sinAudio = true;
  }
  let ultimo = null;
  for (let k = 1; k <= 3; k++) {
    try {
      const listo = await worker(`/api/videos/${id}/listo`, { method: 'POST', body: cuerpo });
      if (listo.status === 200) return listo;
      if (listo.status === 410 || listo.status === 400 || listo.status === 422) return listo;
      ultimo = listo;
    } catch (e) {
      ultimo = { status: 0, datos: null, texto: e.message };
    }
    if (k < 3) await esperar(VE_LISTO_BACKOFF_BASE_MS * 2 ** (k - 1));
  }
  return ultimo;
}

// /listo no dio 200. Solo un rechazo definitivo (4xx) deja archivos sin dueño
// que borrar. Con un 5xx o la red caída el Worker pudo haber guardado el video
// y perderse la respuesta: borrar ahí dejaba un video en la lista sin archivo.
function esRechazoDefinitivo(status) {
  return status >= 400 && status < 500 && ![401, 408, 429].includes(status);
}
async function limpiarRechazado(id, r, listo, local) {
  if (!esRechazoDefinitivo(listo.status)) return false;
  for (const p of r.partes || []) await borrarR2(p.archivo, local);
  if (r.tamanoAudio || r.soloAudio) await borrarR2(`videos/${id}/audio.mp3`, local);
  if (r.tieneThumb) await borrarR2(`videos/${id}.jpg`, local);
  return true;
}
// Los % van en cadena y sin esperar: uno en camino que llegue DESPUÉS de
// /error o de liberar devolvía el ítem a «Descargando» durante 40 min.
async function esperarReportes(id) { await cadenasReportes.get(id); }

// ¿Existe ya el mp3 en R2? GET con Range 0-0: 206 sí, 404 no. (No hay
// HEAD en el Worker: un HEAD caería en 404 por la ruta, que solo acepta GET.)
async function audioExisteEnR2(id) {
  try {
    const r = await fetch(process.env.WORKER_URL.replace(/\/$/, '') + `/video/${id}/audio`, { headers: { Range: 'bytes=0-0' } });
    return r.status === 206;
  } catch { return false; }
}

// Descarga un archivo del Worker a disco por streaming (sin cargarlo
// entero en memoria: un mp4 puede pesar 4 GB).
async function descargarArchivoHttp(ruta, destino, cabeceras = {}) {
  const r = await fetch(process.env.WORKER_URL.replace(/\/$/, '') + ruta, { headers: cabeceras });
  if (!r.ok || !r.body) throw new Error(`No se pudo bajar ${ruta} (${r.status}).`);
  await pipeline(r.body, createWriteStream(destino));
}

// Marca un video como sin pista de audio (best-effort: si el POST falla,
// la siguiente corrida lo vuelve a intentar).
async function marcarSinAudio(id) {
  try {
    const r = await worker(`/api/videos/${id}/audio/listo`, { method: 'POST', body: { sinAudio: true } });
    if (r.status === 200) console.log(`  audio ${id}: sin pista de audio (no se reintentará).`);
    else console.warn(`Aviso: no se pudo marcar sin-audio ${id} (${r.status}).`);
  } catch (e) { console.warn(`Aviso: no se pudo marcar sin-audio ${id}:`, String(e?.message || e).slice(0, 120)); }
}

// Backfill de audio de UN video ya listo (lote 2026-12-10): si el mp3 ya
// está en R2 se baja y se mide; si no, se baja el mp4 (una parte o todas)
// y se extrae el audio con ffmpeg. El registro va por POST /audio/listo;
// el estado del video no se toca (sigue listo) y el video nunca se
// re-encola. Un video partido concatena el audio de sus partes con
// re-encode (el corte por keyframes deja duraciones levemente distintas;
// el concat con re-encode no deja huecos).
async function backfillUnoAudio({ id, partes, dir, local }) {
  const mp3 = join(dir, `${id}.mp3`);
  let tamanoAudio, duracionAudioSeg;
  if (await audioExisteEnR2(id)) {
    console.log(`  audio ${id}: el mp3 ya está en R2, solo se registra.`);
    await descargarArchivoHttp(`/video/${id}/audio`, mp3);
    tamanoAudio = (await fs.stat(mp3)).size;
    duracionAudioSeg = await medirDuracion(mp3);
  } else {
    const listaPartes = Array.isArray(partes) && partes.length > 1 ? partes : null;
    if (!listaPartes) {
      const mp4 = join(dir, `${id}.mp4`);
      await descargarArchivoHttp(`/video/${id}`, mp4);
      const rAudio = await extraerAudioMp3({ entrada: mp4, salida: mp3 });
      if (rAudio.sinAudio) { await marcarSinAudio(id); return; }
      await subirAR2(`videos/${id}/audio.mp3`, mp3, 'audio/mpeg', local);
      tamanoAudio = rAudio.tamano; duracionAudioSeg = rAudio.duracionSeg;
    } else {
      const mp3s = [];
      for (let i = 0; i < listaPartes.length; i++) {
        const pMp4 = join(dir, `${id}.parte${i + 1}.mp4`);
        await descargarArchivoHttp(`/video/${id}/parte/${i + 1}`, pMp4);
        const pMp3 = join(dir, `${id}.parte${i + 1}.mp3`);
        const rAudio = await extraerAudioMp3({ entrada: pMp4, salida: pMp3 });
        if (rAudio.sinAudio) { await marcarSinAudio(id); return; }
        mp3s.push(pMp3);
      }
      const cc = await run('ffmpeg', ['-y', '-v', 'error', ...mp3s.flatMap((f) => ['-i', f]), '-filter_complex', `concat=n=${mp3s.length}:v=0:a=1`, '-c:a', 'libmp3lame', '-b:a', '128k', mp3], { timeoutMs: TIMEOUT_DESCARGA_MS });
      if (cc.code !== 0) throw new Error('ffmpeg no pudo unir el audio de las partes: ' + cc.err.trim().split('\n').slice(-1)[0]);
      await subirAR2(`videos/${id}/audio.mp3`, mp3, 'audio/mpeg', local);
      tamanoAudio = (await fs.stat(mp3)).size;
      duracionAudioSeg = await medirDuracion(mp3);
    }
  }
  const r = await worker(`/api/videos/${id}/audio/listo`, { method: 'POST', body: { tamanoAudio, duracionAudioSeg } });
  if (r.status !== 200) throw new Error(`audio/listo rechazado (${r.status}): ${String(r.texto || '').slice(0, 120)}`);
  console.log(`  audio ${id}: listo (${duracionAudioSeg} s, ${fmtTamano(tamanoAudio)}).`);
}

// Backfill de audio (lote 2026-12-10): tras los pendientes, completa el
// audio de los videos YA listos que no lo tienen (ni sinAudio). No toca
// ningún video en curso: solo entran los listos.
// A los 3 intentos deja de reintentarse (como subtítulos y enlaces): un mp4
// roto se volvía a bajar entero en cada tick de 5 min, para siempre.
export const AUDIO_MAX_INTENTOS = 3;
export async function backfillAudio({ local, listaPrevia = null, inicioCorrida = Date.now() }) {
  const lista = listaPrevia || await worker('/api/lista');
  if (lista.status !== 200) { console.warn(`Aviso: no se pudo leer la lista para el backfill de audio (${lista.status}).`); return { pendientes: 0, hechos: 0 }; }
  const candidatos = (lista.datos?.videos || []).filter((v) => v.estado === 'listo' && !v.soloAudio && !v.tieneAudio && !v.audioSinAudio && (Number(v.audioIntentos) || 0) < AUDIO_MAX_INTENTOS);
  if (!candidatos.length) { console.log('Backfill de audio: nada pendiente.'); return { pendientes: 0, hechos: 0 }; }
  console.log(`Backfill de audio: ${candidatos.length} video(s) listo(s) sin audio.`);
  const dir = await fs.mkdtemp(join(tmpdir(), 'videos-estudio-audio-'));
  let hechos = 0;
  try {
    for (const v of candidatos) {
      if (Date.now() - inicioCorrida > 40 * 60 * 1000) { console.log('Backfill de audio: sin tiempo para más; sigue en la próxima corrida.'); break; }
      // Carpeta propia que se vacía al terminar cada uno: juntos, los mp4 de
      // todos los candidatos llenaban el disco.
      const dirUno = join(dir, 'uno');
      try {
        await fs.mkdir(dirUno, { recursive: true });
        await backfillUnoAudio({ id: v.id, partes: v.partes, dir: dirUno, local }); hechos++;
      } catch (e) {
        const motivo = String(e?.message || e).slice(0, 200);
        console.warn(`  audio ${v.id}: falló el backfill:`, motivo.slice(0, 120));
        // El disco lleno no es culpa del video: no gasta intento.
        if (!esSinEspacio(motivo)) try {
          const err = await worker(`/api/videos/${v.id}/audio/error`, { method: 'POST', body: { motivo } });
          if (err.status !== 200) console.warn(`Aviso: no se pudo registrar el error de audio (${err.status}).`);
        } catch (ee) { console.warn('Aviso: no se pudo registrar el error de audio:', String(ee?.message || ee).slice(0, 120)); }
      }
      await fs.rm(dirUno, { recursive: true, force: true }).catch(() => {});
    }
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
  console.log(`Backfill de audio: ${hechos}/${candidatos.length} listos.`);
  return { pendientes: candidatos.length, hechos };
}


// ---------------------------------------------------------------------------
// SUBTÍTULOS (lote 2026-12-11): tras el backfill de audio, UNA parte por
// corrida del video listo más viejo sin subtítulos. La transcripción corre
// en la VM con faster-whisper base (CPU int8, idioma detectado
// automáticamente — NUNCA forzado: hay títulos en español con audio en
// inglés) vía scripts/transcribir-subtitulos.py, desde el audio.mp3 ya
// extraído (no se vuelve a bajar el video). Solo se guarda el VTT en R2
// (videos/<id>/subtitulos.vtt; en un video partido además
// subtitulos-parte-NN.vtt por parte, con tiempos relativos, y el completo
// es la unión con tiempos absolutos). La transcripción NO se conserva
// (decisión 2026-12-10); la misma pasada es el gancho para la
// extracción de enlaces promocionados (extraer_enlaces en el .py, hoy []).
// Costo medido: ~32–40 s por minuto de audio en base; una parte de 1 h
// ≈ 32–40 min, así que solo arranca si la estimación cabe en el
// presupuesto de la corrida (watchdog 50 min; tope aquí 45 min desde el
// inicio). Si no cabe, espera a una corrida con la cola vacía (el vigía
// arranca por subtitulos > 0 en /api/trabajo). Un fallo nunca hace fallar
// la corrida: se registra por POST …/subtitulos/error y a los 3 intentos
// el Worker deja de contarlo como pendiente. Un solo-audio (Spotify) y un
// video sin pista de audio no llevan subtítulos.

export const SUBTITULOS_MAX_INTENTOS = 3;
// Estimación pesimista para el presupuesto: 45 s por minuto de audio
// (medido 32 con la VM libre, 40 con la VM cargada) + 2 min de margen
// (bajar el mp3, cortar la parte, subir el VTT, cargar el modelo).
export function estimarSegundosSubtitulos(duracionSeg) {
  return Math.ceil((Number(duracionSeg) || 0) * 0.75) + 120;
}

// Elige el trabajo de subtítulos de esta corrida: el video listo más
// viejo (la lista viene fecha-desc, se recorre al revés) con audio y sin
// VTT completo, y su primera parte sin transcribir. null si no hay.
export function elegirParteSubtitulos(videos) {
  const lista = Array.isArray(videos) ? videos : [];
  for (let i = lista.length - 1; i >= 0; i--) {
    const v = lista[i];
    if (!v || v.estado !== 'listo' || v.soloAudio || v.audioSinAudio || !v.tieneAudio) continue;
    // sinVoz es por parte: una parte sin voz ya está en
    // subtitulosPartes y no bloquea la transcripción de las demás.
    if (v.tieneSubtitulos) continue;
    if ((Number(v.subtitulosIntentos) || 0) >= SUBTITULOS_MAX_INTENTOS) continue;
    const partes = Array.isArray(v.partes) && v.partes.length
      ? v.partes
      : [{ n: 1, duracionSeg: v.duracionSeg, inicioSeg: 0 }];
    const hechas = new Set(Array.isArray(v.subtitulosPartes) ? v.subtitulosPartes : []);
    const parte = partes.find((p) => !hechas.has(p.n));
    if (parte) return { video: v, parte, totalPartes: partes.length, partes };
  }
  return null;
}

// Python con faster-whisper: VE_WHISPER_PYTHON manda; si no, el venv del
// lote (scripts/vm-corredor/requirements-subtitulos.txt, pin av==12.3.0),
// el venv de la sonda de enlaces, o python3 del sistema.
export function pythonWhisper(existe = existsSync, env = process.env, home = homedir()) {
  if (env.VE_WHISPER_PYTHON) return env.VE_WHISPER_PYTHON;
  const candidatos = [
    join(home, '.venvs', 'videos-estudio-subtitulos', 'bin', 'python'),
    
    join(home, '.venvs', 'enlaces-probe', 'bin', 'python'),
    
  ];
  for (const c of candidatos) if (existe(c)) return c;
  return 'python3';
}

function fmtTiempoVtt(seg) {
  const ms = Math.max(0, Math.round(seg * 1000));
  const h = Math.floor(ms / 3600000), m = Math.floor(ms % 3600000 / 60000);
  const s = Math.floor(ms % 60000 / 1000), r = ms % 1000;
  const dos = (n) => String(n).padStart(2, '0');
  return `${dos(h)}:${dos(m)}:${dos(s)}.${String(r).padStart(3, '0')}`;
}
function parseTiempoVtt(t) {
  const m = /^(\d+):(\d{2}):(\d{2})\.(\d{3})$/.exec(String(t || '').trim());
  if (!m) return null;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000;
}
// Cues de un VTT como [{inicio, fin, texto}] (texto con sus líneas).
export function parsearVtt(texto) {
  const cues = [];
  const bloques = String(texto || '').replace(/\r\n/g, '\n').split(/\n\n+/);
  for (const bloque of bloques) {
    const lineas = bloque.split('\n').filter((l) => l.length);
    const i = lineas.findIndex((l) => l.includes('-->'));
    if (i < 0) continue;
    const [a, b] = lineas[i].split('-->').map((x) => x.trim().split(/\s+/)[0]);
    const inicio = parseTiempoVtt(a), fin = parseTiempoVtt(b);
    const cuerpo = lineas.slice(i + 1).join('\n').trim();
    if (inicio === null || fin === null || !cuerpo) continue;
    cues.push({ inicio, fin, texto: cuerpo });
  }
  return cues;
}
// Unión de los VTT por parte en el VTT completo (tiempos absolutos):
// cada parte aporta sus cues desplazados por su inicioSeg.
export function fusionarVtt(partesVtt) {
  const cues = [];
  for (const { inicioSeg, texto } of partesVtt || []) {
    for (const c of parsearVtt(texto)) {
      cues.push({ inicio: c.inicio + (Number(inicioSeg) || 0), fin: c.fin + (Number(inicioSeg) || 0), texto: c.texto });
    }
  }
  cues.sort((a, b) => a.inicio - b.inicio);
  const lineas = ['WEBVTT', ''];
  for (const c of cues) {
    lineas.push(`${fmtTiempoVtt(c.inicio)} --> ${fmtTiempoVtt(Math.max(c.fin, c.inicio + 0.1))}`);
    lineas.push(c.texto, '');
  }
  return lineas.join('\n');
}

function claveSubtitulosDescargador(id, parte, totalPartes) {
  if (!totalPartes || totalPartes <= 1) return `videos/${id}/subtitulos.vtt`;
  return `videos/${id}/subtitulos-parte-${String(parte).padStart(2, '0')}.vtt`;
}
function rutaSubtitulos(id, parte, totalPartes) {
  return totalPartes > 1 ? `/video/${id}/parte/${parte}/subtitulos` : `/video/${id}/subtitulos`;
}
async function vttExisteEnR2(id, parte, totalPartes) {
  try {
    const r = await fetch(process.env.WORKER_URL.replace(/\/$/, '') + rutaSubtitulos(id, parte, totalPartes), { headers: { Range: 'bytes=0-0' } });
    return r.status === 206 || r.status === 200;
  } catch { return false; }
}

// Transcribe UNA parte y la registra. Si el VTT de la parte ya está en
// R2 (una corrida anterior lo subió y murió antes de registrar), no se
// re-transcribe: solo se fusiona (si completa el video) y se registra.
async function backfillUnoSubtitulos({ video, parte, totalPartes, partes, dir, local }) {
  const id = video.id;
  const clave = claveSubtitulosDescargador(id, parte.n, totalPartes);
  let idioma = video.subtitulosIdioma || null;
  let sinVoz = false;
  if (await vttExisteEnR2(id, parte.n, totalPartes)) {
    console.log(`  subtítulos ${id} parte ${parte.n}/${totalPartes}: el VTT ya está en R2, solo se registra.`);
  } else {
    const mp3 = join(dir, `${id}.mp3`);
    await descargarArchivoHttp(`/video/${id}/audio`, mp3);
    // Corte de la parte a WAV 16 kHz mono (lo que Whisper quiere): el
    // mp3 es del video completo y cada parte se transcribe por separado.
    const wav = join(dir, `${id}.parte${parte.n}.wav`);
    const inicioSeg = Number(parte.inicioSeg) || 0;
    const duracionParte = Number(parte.duracionSeg) || Number(video.duracionSeg) || 0;
    const corte = await run('ffmpeg', ['-y', '-v', 'error', '-ss', String(inicioSeg), ...(duracionParte > 0 ? ['-t', String(duracionParte)] : []), '-i', mp3, '-vn', '-ar', '16000', '-ac', '1', wav], { timeoutMs: TIMEOUT_DESCARGA_MS });
    if (corte.code !== 0) throw new Error('ffmpeg no pudo cortar el audio de la parte: ' + corte.err.trim().split('\n').slice(-2).join(' '));
    const vtt = join(dir, `${id}.parte${parte.n}.vtt`);
    const script = new URL('./transcribir-subtitulos.py', import.meta.url).pathname;
    const python = pythonWhisper();
    const timeoutMs = Math.min(45 * 60 * 1000, (estimarSegundosSubtitulos(duracionParte) + 600) * 1000);
    console.log(`  subtítulos ${id} parte ${parte.n}/${totalPartes}: transcribiendo ${duracionParte} s de audio con Whisper base (idioma automático)…`);
    const r = await run(python, [script, '--audio', wav, '--salida', vtt], { timeoutMs });
    if (r.code !== 0) throw new Error('La transcripción falló: ' + (r.err || r.out).trim().split('\n').slice(-2).join(' ').slice(0, 160));
    let datos = null;
    try { datos = JSON.parse(r.out.trim().split('\n').slice(-1)[0]); } catch { /* sin JSON: se registra igual */ }
    idioma = datos?.idioma || idioma;
    sinVoz = datos?.sinVoz === true;
    // Enlaces (lote 2026-12-11): la MISMA pasada alimenta la extracción
    // de voz. El transcriptor devuelve solo los segmentos candidatos;
    // aquí se extraen los sitios con util.js y el texto se descarta
    // (nunca se guarda la transcripción). Best-effort: un fallo aquí no
    // rompe los subtítulos; el backfill de enlaces re-transcribe solo
    // para enlaces si falta esta parte.
    try {
      const aps = await resolverAcortadores(aparicionesDeCandidatosVoz(datos?.enlaces || [], inicioSeg, video));
      const rEnl = await worker(`/api/videos/${id}/enlaces/apariciones`, { method: 'POST', body: { fuente: 'voz', parte: parte.n, apariciones: aps } });
      if (rEnl.status === 200) console.log(`  enlaces ${id} parte ${parte.n}: ${aps.length} aparición(es) de voz.`);
      else console.warn(`Aviso: enlaces de voz ${id} parte ${parte.n} rechazados (${rEnl.status}).`);
    } catch (e) { console.warn(`Aviso: enlaces de voz ${id} parte ${parte.n}:`, String(e?.message || e).slice(0, 120)); }
    console.log(`  subtítulos ${id} parte ${parte.n}/${totalPartes}: idioma ${idioma || '?'} (${datos?.idiomaProbabilidad ?? '?'}), ${datos?.cues ?? '?'} cues en ${datos?.segundosProceso ?? '?'} s.`);
    await subirAR2(clave, vtt, 'text/vtt;charset=utf-8', local);
  }
  // Si esta parte completa un video partido, se sube también el VTT
  // completo (unión con tiempos absolutos) antes de registrar.
  const hechas = new Set(Array.isArray(video.subtitulosPartes) ? video.subtitulosPartes : []);
  hechas.add(parte.n);
  if (totalPartes > 1 && hechas.size >= totalPartes) {
    const textos = [];
    for (const p of partes) {
      const r = await fetch(process.env.WORKER_URL.replace(/\/$/, '') + rutaSubtitulos(id, p.n, totalPartes));
      if (!r.ok) throw new Error(`No se pudo bajar el VTT de la parte ${p.n} para fusionar (${r.status}).`);
      textos.push({ inicioSeg: Number(p.inicioSeg) || 0, texto: await r.text() });
    }
    const completo = join(dir, `${id}.subtitulos.vtt`);
    await fs.writeFile(completo, fusionarVtt(textos), 'utf8');
    await subirAR2(`videos/${id}/subtitulos.vtt`, completo, 'text/vtt;charset=utf-8', local);
    console.log(`  subtítulos ${id}: VTT completo fusionado (${totalPartes} partes).`);
  }
  const r = await worker(`/api/videos/${id}/subtitulos/listo`, { method: 'POST', body: { parte: parte.n, ...(idioma ? { idioma } : {}), ...(sinVoz ? { sinVoz: true } : {}) } });
  if (r.status !== 200) throw new Error(`subtitulos/listo rechazado (${r.status}): ${String(r.texto || '').slice(0, 120)}`);
  console.log(`  subtítulos ${id} parte ${parte.n}/${totalPartes}: listo${r.datos?.tieneSubtitulos ? ' (video completo)' : ''}.`);
  return r.datos;
}

// Backfill de subtítulos: UNA parte por corrida, tras el de audio, si la
// estimación cabe en el presupuesto (45 min desde el inicio de la
// corrida; el watchdog de correr.sh es de 50 min).
export async function backfillSubtitulos({ local, inicioCorrida = Date.now(), listaPrevia = null }) {
  const lista = listaPrevia || await worker('/api/lista');
  if (lista.status !== 200) { console.warn(`Aviso: no se pudo leer la lista para el backfill de subtítulos (${lista.status}).`); return { pendientes: 0, hechos: 0 }; }
  const videos = lista.datos?.videos || [];
  const trabajo = elegirParteSubtitulos(videos);
  if (!trabajo) { console.log('Backfill de subtítulos: nada pendiente.'); return { pendientes: 0, hechos: 0 }; }
  const pendientes = videos.filter((v) => elegirParteSubtitulos([v])).length;
  const duracionParte = Number(trabajo.parte.duracionSeg) || Number(trabajo.video.duracionSeg) || 0;
  const estimadoSeg = estimarSegundosSubtitulos(duracionParte);
  const transcurridoSeg = (Date.now() - inicioCorrida) / 1000;
  if (transcurridoSeg + estimadoSeg > 45 * 60) {
    console.log(`Backfill de subtítulos: la parte ${trabajo.parte.n}/${trabajo.totalPartes} de ${trabajo.video.id} (${duracionParte} s, ~${Math.round(estimadoSeg / 60)} min estimados) no cabe en el presupuesto de esta corrida; espera a la siguiente.`);
    return { pendientes, hechos: 0, saltado: true };
  }
  console.log(`Backfill de subtítulos: ${pendientes} video(s) sin subtítulos; esta corrida hace la parte ${trabajo.parte.n}/${trabajo.totalPartes} de ${trabajo.video.id}.`);
  const dir = await fs.mkdtemp(join(tmpdir(), 'videos-estudio-subtitulos-'));
  try {
    await backfillUnoSubtitulos({ ...trabajo, dir, local });
    return { pendientes, hechos: 1 };
  } catch (e) {
    const motivo = String(e?.message || e).slice(0, 200);
    console.warn(`  subtítulos ${trabajo.video.id}: falló el backfill:`, motivo);
    try {
      const err = await worker(`/api/videos/${trabajo.video.id}/subtitulos/error`, { method: 'POST', body: { motivo } });
      if (err.status !== 200) console.warn(`Aviso: no se pudo registrar el error de subtítulos (${err.status}).`);
    } catch (ee) { console.warn('Aviso: no se pudo registrar el error de subtítulos:', String(ee?.message || ee).slice(0, 120)); }
    return { pendientes, hechos: 0 };
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
}


// ---------------------------------------------------------------------------
// ENLACES PROMOCIONADOS (lote 2026-12-11): el video completo se revisa y
// de ahí salen los sitios web que promociona, con su minuto, deduplicados
// y por categoría (editables). Fuentes: voz (la misma pasada Whisper
// base de los subtítulos, idioma automático; la transcripción es
// transitoria y NO se guarda — decisión 2026-12-10), pantalla
// (OCR RapidOCR 1 fotograma/15 s, scripts/ocr-pantalla.py) y descripción
// (yt-dlp -j bajo demanda; el texto no se guarda ni se muestra, solo se
// extraen sus sitios). Este backfill corre tras el de subtítulos, UN
// video por corrida si la estimación cabe en el presupuesto: cierra
// pantalla + descripción y, si la voz no vino de la pasada de
// subtítulos (video subtitulado antes de este lote, solo-audio o
// subtítulos en error), transcribe solo para enlaces sin tocar el VTT.
// La categoría manual y los bloqueados viven en el Worker y sobreviven
// a la re-extracción. Un fallo se registra (/enlaces/error) y a los 3
// intentos deja de reintentar solo; nunca hace fallar la corrida.

export const ENLACES_MAX_INTENTOS = 3;

// Apariciones de voz desde los segmentos candidatos del transcriptor:
// extracción con dictado («ejemplo punto com»). Confianza alta solo si
// salió literal Y el dominio es conocido; dictada o dominio desconocido
// = media («¿?» en la UI; la confirmación cruzada la sube a alta).
// minutoSeg absoluto (inicio de la parte +).
export function aparicionesDeCandidatosVoz(candidatos, inicioParteSeg, video, categorias = CATEGORIAS_ENLACES_DEFECTO) {
  const out = [];
  for (const c of candidatos || []) {
    for (const u of extraerUrls(c.texto, { dictado: true })) {
      if (esUrlIgnorable(u.url, { idPropio: video?.id })) continue;
      out.push({ url: u.url, dominio: u.dominio, categoria: clasificarCategoria(u.dominio, u.contexto, categorias), confianza: (!u.dictada && esDominioConocido(u.dominio)) ? 'alta' : 'media', fuente: 'voz', minutoSeg: Math.round((Number(inicioParteSeg) || 0) + (Number(c.inicioSeg) || 0)) });
    }
  }
  return out;
}
// Apariciones de pantalla desde las líneas OCR candidatas: confianza
// OCR ≥0,8 alta, 0,6–0,8 media, <0,6 se descarta (diseño §1.2).
export function aparicionesDeLineasOcr(lineas, video, categorias = CATEGORIAS_ENLACES_DEFECTO) {
  const out = [];
  for (const l of lineas || []) {
    const conf = Number(l.confianza);
    if (!Number.isFinite(conf) || conf < 0.6) continue;
    for (const u of extraerUrls(l.texto)) {
      if (esUrlIgnorable(u.url, { idPropio: video?.id })) continue;
      out.push({ url: u.url, dominio: u.dominio, categoria: clasificarCategoria(u.dominio, u.contexto, categorias), confianza: conf >= 0.8 ? 'alta' : 'media', fuente: 'pantalla', minutoSeg: Math.round(Number(l.minutoSeg) || 0) });
    }
  }
  return out;
}
// Apariciones de descripción: texto explícito = confianza alta, sin
// minuto. Se ignoran el propio video/canal (`propias` de metadatos).
export function aparicionesDeDescripcion(descripcion, video, propias = [], categorias = CATEGORIAS_ENLACES_DEFECTO) {
  const out = [];
  for (const u of extraerUrls(descripcion || '')) {
    if (esUrlIgnorable(u.url, { idPropio: video?.id, propias })) continue;
    out.push({ url: u.url, dominio: u.dominio, categoria: clasificarCategoria(u.dominio, u.contexto, categorias), confianza: 'alta', fuente: 'descripcion', minutoSeg: null });
  }
  return out;
}
// Acortadores conocidos: HEAD siguiendo redirecciones (5 s); se guarda
// la URL final y el acortador como alias. Si no resuelve, queda tal
// cual con sinResolver. fetch inyectable para las suites.
export async function resolverAcortadores(apariciones, fetchFn = fetch) {
  const out = [];
  for (const a of apariciones || []) {
    if (!ACORTADORES_CONOCIDOS.has(a.dominio)) { out.push(a); continue; }
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 5000);
      const r = await fetchFn(a.url, { method: 'HEAD', redirect: 'follow', signal: ctrl.signal });
      clearTimeout(t);
      const final = normalizarUrl(r.url || '');
      if (final && final.url !== a.url) out.push({ ...a, url: final.url, dominio: final.dominio, alias: a.url });
      else out.push({ ...a, sinResolver: true });
    } catch { out.push({ ...a, sinResolver: true }); }
  }
  return out;
}
// Elige el video de enlaces de esta corrida: el listo más viejo sin
// enlaces terminados cuya voz ya puede cerrarse (subtítulos completos,
// solo-audio, sin pista o subtítulos en error definitivo). Espeja
// enlacesPendientesDe del Worker.
export function elegirVideoEnlaces(videos) {
  const lista = Array.isArray(videos) ? videos : [];
  for (let i = lista.length - 1; i >= 0; i--) {
    const v = lista[i];
    if (!v || v.estado !== 'listo') continue;
    if (v.enlacesEstado === 'listo' || v.enlacesEstado === 'sin-enlaces') continue;
    if ((Number(v.enlacesIntentos) || 0) >= ENLACES_MAX_INTENTOS) continue;
    if (v.soloAudio || v.audioSinAudio) { if (v.tieneAudio || v.audioSinAudio) return v; continue; }
    if (!v.tieneAudio) continue;
    if (v.tieneSubtitulos || (Number(v.subtitulosIntentos) || 0) >= SUBTITULOS_MAX_INTENTOS) return v;
  }
  return null;
}
// Estimación pesimista: OCR ~6 s/fotograma (1/15 s → 24 s/min; medido
// 2–4 s con la VM libre y 6,6 s con la VM cargada en la extracción real
// 2026-12-11) + descripción 1 min; la voz solo si falta (estimación de
// subtítulos).
export function estimarSegundosEnlaces(video, vozFalta) {
  const dur = Number(video?.duracionSeg) || 0;
  return Math.ceil(dur * (video?.soloAudio ? 0 : 24 / 60)) + 60 + (vozFalta ? estimarSegundosSubtitulos(dur) : 0);
}
// Python con RapidOCR: VE_OCR_PYTHON manda; si no, el venv de subtítulos
// (si se le instaló rapidocr), el de la sonda de enlaces o python3.
export function pythonOcr(existe = existsSync, env = process.env, home = homedir()) {
  if (env.VE_OCR_PYTHON) return env.VE_OCR_PYTHON;
  const candidatos = [
    join(home, '.venvs', 'videos-estudio-subtitulos', 'bin', 'python'),
    
    join(home, '.venvs', 'enlaces-probe', 'bin', 'python'),
    
  ];
  for (const c of candidatos) if (existe(c)) return c;
  return 'python3';
}

async function transcribirParteParaEnlaces({ video, parte, dir, categorias }) {
  const mp3 = join(dir, `${video.id}.mp3`);
  if (!existsSync(mp3)) await descargarArchivoHttp(`/video/${video.id}/audio`, mp3);
  const wav = join(dir, `${video.id}.enlaces-parte${parte.n}.wav`);
  const inicioSeg = Number(parte.inicioSeg) || 0;
  const duracionParte = Number(parte.duracionSeg) || Number(video.duracionSeg) || 0;
  const corte = await run('ffmpeg', ['-y', '-v', 'error', '-ss', String(inicioSeg), ...(duracionParte > 0 ? ['-t', String(duracionParte)] : []), '-i', mp3, '-vn', '-ar', '16000', '-ac', '1', wav], { timeoutMs: TIMEOUT_DESCARGA_MS });
  if (corte.code !== 0) throw new Error('ffmpeg no pudo cortar el audio para enlaces: ' + corte.err.trim().split('\n').slice(-2).join(' '));
  const vtt = join(dir, `${video.id}.enlaces-parte${parte.n}.vtt`);
  const script = new URL('./transcribir-subtitulos.py', import.meta.url).pathname;
  const timeoutMs = Math.min(45 * 60 * 1000, (estimarSegundosSubtitulos(duracionParte) + 600) * 1000);
  const r = await run(pythonWhisper(), [script, '--audio', wav, '--salida', vtt], { timeoutMs });
  if (r.code !== 0) throw new Error('La transcripción para enlaces falló: ' + (r.err || r.out).trim().split('\n').slice(-2).join(' ').slice(0, 160));
  let datos = null;
  try { datos = JSON.parse(r.out.trim().split('\n').slice(-1)[0]); } catch { /* sin JSON: sin candidatos */ }
  return aparicionesDeCandidatosVoz(datos?.enlaces || [], inicioSeg, video, categorias);
}

async function backfillUnoEnlaces({ video, dir, local }) {
  const id = video.id;
  const estado = await worker(`/api/videos/${id}/enlaces`);
  const categorias = estado.datos?.categorias?.length ? estado.datos.categorias : CATEGORIAS_ENLACES_DEFECTO;
  const vozPartesHechas = new Set(estado.datos?.vozPartes || []);
  const partes = Array.isArray(video.partes) && video.partes.length ? video.partes : [{ n: 1, duracionSeg: video.duracionSeg, inicioSeg: 0 }];
  const fuentesHechas = [];
  const post = async (fuente, parte, apariciones) => {
    const aps = await resolverAcortadores(apariciones);
    const r = await worker(`/api/videos/${id}/enlaces/apariciones`, { method: 'POST', body: { fuente, ...(parte ? { parte } : {}), apariciones: aps } });
    if (r.status !== 200) throw new Error(`enlaces/apariciones (${fuente}) rechazado (${r.status}): ${String(r.texto || '').slice(0, 120)}`);
    console.log(`  enlaces ${id} ${fuente}${parte ? ' parte ' + parte : ''}: ${aps.length} aparición(es).`);
  };
  // Voz: si no vino de la pasada de subtítulos, transcribir solo para
  // enlaces (sin pista de audio: voz cerrada sin apariciones).
  if (video.audioSinAudio) {
    await post('voz', 1, []);
  } else {
    for (const parte of partes) {
      if (vozPartesHechas.has(parte.n)) continue;
      console.log(`  enlaces ${id}: transcribiendo la parte ${parte.n}/${partes.length} solo para enlaces (voz no venía de subtítulos)…`);
      await post('voz', parte.n, await transcribirParteParaEnlaces({ video, parte, dir, categorias }));
    }
  }
  fuentesHechas.push('voz');
  // Pantalla: OCR cada 15 s sobre cada parte (solo-audio no tiene).
  if (!video.soloAudio) {
    const aps = [];
    for (const parte of partes) {
      const mp4 = join(dir, `${id}.enlaces-parte${parte.n}.mp4`);
      await descargarArchivoHttp(partes.length > 1 ? `/video/${id}/parte/${parte.n}` : `/video/${id}`, mp4);
      const script = new URL('./ocr-pantalla.py', import.meta.url).pathname;
      const durParte = Number(parte.duracionSeg) || Number(video.duracionSeg) || 0;
      const timeoutMs = Math.min(45 * 60 * 1000, (Math.ceil(durParte * 24 / 60) + 600) * 1000);
      console.log(`  enlaces ${id}: OCR de pantalla parte ${parte.n}/${partes.length} (1 fotograma/15 s)…`);
      const r = await run(pythonOcr(), [script, '--video', mp4, '--cada', '15', '--inicio-seg', String(Number(parte.inicioSeg) || 0)], { timeoutMs });
      if (r.code !== 0) throw new Error('El OCR de pantalla falló: ' + (r.err || r.out).trim().split('\n').slice(-2).join(' ').slice(0, 160));
      let datos = null;
      try { datos = JSON.parse(r.out.trim().split('\n').slice(-1)[0]); } catch { /* sin JSON: sin líneas */ }
      console.log(`  enlaces ${id} pantalla parte ${parte.n}: ${datos?.fotogramas ?? '?'} fotogramas, ${(datos?.lineas || []).length} línea(s) candidatas en ${datos?.segundosProceso ?? '?'} s.`);
      aps.push(...aparicionesDeLineasOcr(datos?.lineas || [], video, categorias));
      await fs.rm(mp4, { force: true });
    }
    await post('pantalla', null, aps);
    fuentesHechas.push('pantalla');
  }
  // Descripción (tercera fuente): yt-dlp -j bajo demanda. Spotify no
  // tiene descripción por esta vía; un fallo (login, borrado) cierra la
  // fuente sin apariciones y no bloquea el listo.
  if (origenDeId(id) !== 'spotify') {
    let aps = [];
    try {
      const url = video.url || urlCanonica(origenDeId(id), id);
      const r = await run('yt-dlp', ['-j', '--no-playlist', '--no-warnings', '--impersonate', 'chrome', '--', url], { timeoutMs: TIMEOUT_INFO_MS });
      if (r.code !== 0) throw new Error('yt-dlp -j salió con código ' + r.code);
      const meta = JSON.parse(r.out.trim().split('\n').slice(-1)[0]);
      const propias = [meta.webpage_url, meta.uploader_url, meta.channel_url].filter(Boolean);
      aps = aparicionesDeDescripcion(meta.description || '', video, propias, categorias);
    } catch (e) {
      console.warn(`  enlaces ${id} descripción: no se pudo leer (${String(e?.message || e).slice(0, 100)}); se cierra sin apariciones.`);
    }
    await post('descripcion', null, aps);
    fuentesHechas.push('descripcion');
  }
  const r = await worker(`/api/videos/${id}/enlaces/listo`, { method: 'POST', body: { fuentesHechas } });
  if (r.status !== 200) throw new Error(`enlaces/listo rechazado (${r.status}): ${String(r.texto || '').slice(0, 120)}`);
  console.log(`  enlaces ${id}: ${r.datos?.estado} (${r.datos?.enlacesTotal ?? '?'} sitio(s) en el video, ${r.datos?.globalTotal ?? '?'} en la lista global).`);
  return r.datos;
}

// Backfill de enlaces: UN video por corrida, tras el de subtítulos, si
// la estimación cabe en el presupuesto (45 min desde el inicio).
export async function backfillEnlaces({ local, inicioCorrida = Date.now(), listaPrevia = null }) {
  const lista = listaPrevia || await worker('/api/lista');
  if (lista.status !== 200) { console.warn(`Aviso: no se pudo leer la lista para el backfill de enlaces (${lista.status}).`); return { pendientes: 0, hechos: 0 }; }
  const videos = lista.datos?.videos || [];
  const video = elegirVideoEnlaces(videos);
  if (!video) { console.log('Backfill de enlaces: nada pendiente.'); return { pendientes: 0, hechos: 0 }; }
  const pendientes = videos.filter((v) => elegirVideoEnlaces([v])).length;
  // ¿Falta la voz? Si los subtítulos ya están y el video es posterior a
  // este lote, vino de esa pasada; la estimación pesimista asume que
  // falta salvo que el estado diga lo contrario (se consulta al elegir).
  let vozFalta = !video.audioSinAudio;
  try {
    const estado = await worker(`/api/videos/${video.id}/enlaces`);
    const partes = Array.isArray(video.partes) && video.partes.length ? video.partes.length : 1;
    if ((estado.datos?.vozPartes || []).length >= partes) vozFalta = false;
  } catch { /* estimación pesimista */ }
  const estimadoSeg = estimarSegundosEnlaces(video, vozFalta);
  const transcurridoSeg = (Date.now() - inicioCorrida) / 1000;
  if (transcurridoSeg + estimadoSeg > 45 * 60) {
    console.log(`Backfill de enlaces: ${video.id} (${video.duracionSeg} s, ~${Math.round(estimadoSeg / 60)} min estimados) no cabe en el presupuesto de esta corrida; espera a la siguiente.`);
    return { pendientes, hechos: 0, saltado: true };
  }
  console.log(`Backfill de enlaces: ${pendientes} video(s) sin enlaces; esta corrida hace ${video.id}.`);
  const dir = await fs.mkdtemp(join(tmpdir(), 'videos-estudio-enlaces-'));
  try {
    await backfillUnoEnlaces({ video, dir, local });
    return { pendientes, hechos: 1 };
  } catch (e) {
    const motivo = String(e?.message || e).slice(0, 200);
    console.warn(`  enlaces ${video.id}: falló el backfill:`, motivo);
    try {
      const err = await worker(`/api/videos/${video.id}/enlaces/error`, { method: 'POST', body: { motivo } });
      if (err.status !== 200) console.warn(`Aviso: no se pudo registrar el error de enlaces (${err.status}).`);
    } catch (ee) { console.warn('Aviso: no se pudo registrar el error de enlaces:', String(ee?.message || ee).slice(0, 120)); }
    return { pendientes, hechos: 0 };
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
}

// ---------------------------------------------------------------------------
// SPOTIFY (lote mejoras 2026-12-11, diseño §5c).
//
// Un enlace de Spotify es SIEMPRE solo-audio: Spotify no entrega audio
// directo y nunca se pide el login del usuario. El camino es: metadatos
// de Spotify → buscar ese audio en YouTube → bajarlo con yt-dlp como
// solo-audio. Las credenciales de cliente (SPOTIFY_CLIENT_ID /
// SPOTIFY_CLIENT_SECRET) viven SOLO en el entorno de la VM (las pasa
// correr.sh); su VALOR nunca se escribe en archivos ni se imprime en
// logs: aquí solo se comprueba si existen (hayCredencialesSpotify) y se
// usan en memoria para el token. Sin ellas, la vía de reserva es el
// oEmbed público (solo título, sin artista ni duración: emparejamiento
// más débil, solo por título).

export const SPOTIFY_MAX_PISTAS = 50;
const SPOTIFY_TOLERANCIA_SEG = 15;
const SPOTIFY_MAX_CANDIDATOS = 8;
// Tope absoluto de un candidato Spotify→YouTube (2026-12-12, «Night»
// emparejada a un audiolibro de 12,280 s por título solo): ningún
// candidato de más de 4 h se acepta, y sin duración de Spotify conocida
// tampoco se acepta nada de más de 15 min (una canción no dura eso; un
// episodio con duración conocida sí puede pasar de 15 min, pero nunca
// de 4 h). La duración cercana es obligatoria, no opcional.
const SPOTIFY_CANDIDATO_MAX_SEG = 4 * 3600;
const SPOTIFY_SIN_DURACION_MAX_SEG = 15 * 60;

// Normalización para comparar títulos (local, no depende de util.js: el
// Worker trae su propia normalizarTextoBusqueda y este archivo no debe
// romperse si aquella cambia): minúsculas, sin acentos, sin puntuación.
export function normalizarTextoBusqueda(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
}
// Tokens de un texto: palabras de ≥3 letras (sin artículos ni
// preposiciones cortas); si no queda ninguna, todas las palabras.
export function tokensTexto(s) {
  const palabras = normalizarTextoBusqueda(s).split(' ').filter(Boolean);
  const largos = palabras.filter((p) => p.length >= 3);
  return largos.length ? largos : palabras;
}
export function tituloContieneTokens(tituloCandidato, tokens) {
  const palabras = new Set(normalizarTextoBusqueda(tituloCandidato).split(' ').filter(Boolean));
  return (tokens || []).some((t) => palabras.has(t));
}

// Regla de aceptación ESTRICTA (§5c, endurecida 2026-12-12): primer
// candidato con duración de YouTube conocida, ≤4 h, |durYouTube −
// durSpotify| ≤ 15 s Y título con ≥1 token del artista y ≥1 del título.
// Sin duración de Spotify (reserva oEmbed si el embed falla) el
// candidato además debe durar ≤15 min: nunca más emparejar solo por
// título contra un audiolibro/podcast largo («Night», 12,280 s).
export function candidatoAceptable(cand, meta) {
  if (!cand || !meta || !meta.titulo) return false;
  const durCand = Number(cand.duracionSeg);
  if (!Number.isFinite(durCand) || durCand <= 0) return false;
  if (durCand > SPOTIFY_CANDIDATO_MAX_SEG) return false;
  if (meta.duracionSeg != null) {
    if (Math.abs(durCand - meta.duracionSeg) > SPOTIFY_TOLERANCIA_SEG) return false;
  } else if (durCand > SPOTIFY_SIN_DURACION_MAX_SEG) return false;
  const tokensTitulo = tokensTexto(meta.titulo);
  if (tokensTitulo.length && !tituloContieneTokens(cand.titulo, tokensTitulo)) return false;
  if (meta.artista) {
    const tokensArtista = tokensTexto(meta.artista);
    if (tokensArtista.length && !tituloContieneTokens(cand.titulo, tokensArtista)) return false;
  }
  return true;
}

export function hayCredencialesSpotify() {
  return Boolean(process.env.SPOTIFY_CLIENT_ID && process.env.SPOTIFY_CLIENT_SECRET);
}

let tokenSpotifyCache = null; // {token, expiraMs} — solo en memoria
let avisoSpotifySinCredenciales = false;

// Token de cliente (client-credentials, sin login de usuario): POST a
// accounts.spotify.com/api/token con grant_type=client_credentials. El
// secreto viaja solo en la cabecera Authorization de esta llamada y
// nunca se registra (ni su valor ni su longitud).
async function obtenerTokenSpotify() {
  if (!hayCredencialesSpotify()) return null;
  const ahora = Date.now();
  if (tokenSpotifyCache && tokenSpotifyCache.expiraMs > ahora + 60_000) return tokenSpotifyCache.token;
  const basico = Buffer.from(`${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`).toString('base64');
  const r = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { Authorization: `Basic ${basico}`, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials' }),
  });
  if (!r.ok) throw new Error(`Spotify no dio el token de cliente (${r.status}).`);
  const datos = await r.json().catch(() => null);
  if (!datos || !datos.access_token) throw new Error('Spotify no dio el token de cliente.');
  tokenSpotifyCache = { token: datos.access_token, expiraMs: ahora + Number(datos.expires_in || 3600) * 1000 };
  return tokenSpotifyCache.token;
}

// GET a la Web API. 404 → {__noExiste: true} (el llamador prueba el
// siguiente tipo); 401 → un reintento con token fresco; otro error → lanza.
async function spotifyApi(ruta) {
  const token = await obtenerTokenSpotify();
  if (!token) return null;
  let r = await fetch(`https://api.spotify.com/v1${ruta}`, { headers: { Authorization: `Bearer ${token}` } });
  if (r.status === 401) {
    tokenSpotifyCache = null;
    const token2 = await obtenerTokenSpotify();
    if (!token2) return null;
    r = await fetch(`https://api.spotify.com/v1${ruta}`, { headers: { Authorization: `Bearer ${token2}` } });
  }
  if (r.status === 404) return { __noExiste: true };
  if (!r.ok) throw new Error(`Spotify respondió ${r.status} en ${ruta.split('?')[0]}.`);
  return r.json();
}

function pistaDesdeTrack(t) {
  return { kind: 'pista', tipo: 'track', titulo: String(t.name || ''), artista: (t.artists || []).map((a) => a.name).filter(Boolean).join(', '), duracionSeg: Number.isFinite(Number(t.duration_ms)) ? Math.round(Number(t.duration_ms) / 1000) : null, caratulaUrl: t.album?.images?.[0]?.url || null, via: 'api' };
}
function pistaDesdeEpisode(e) {
  return { kind: 'pista', tipo: 'episode', titulo: String(e.name || ''), artista: String(e.show?.name || ''), duracionSeg: Number.isFinite(Number(e.duration_ms)) ? Math.round(Number(e.duration_ms) / 1000) : null, caratulaUrl: e.images?.[0]?.url || null, via: 'api' };
}

// Pistas de un álbum o una lista, paginado (límite 50 por llamada). Si el
// total pasa de 50, no hace falta traerlas todas: devuelve la lista con
// total > 50 y pistas vacías y el llamador da el error de tope. null si
// el id no es de ese tipo (404).
async function pistasDeLista(tipo, id) {
  const base = tipo === 'album' ? `/albums/${encodeURIComponent(id)}/tracks` : `/playlists/${encodeURIComponent(id)}/tracks`;
  let pistas = [], total = null, offset = 0;
  let caratulaLista = null;
  for (;;) {
    const pagina = await spotifyApi(`${base}?limit=50&offset=${offset}`);
    if (!pagina || pagina.__noExiste) return null;
    total = Number(pagina.total);
    if (total > SPOTIFY_MAX_PISTAS) return { kind: 'lista', tipo, pistas: [], total, via: 'api' };
    const items = pagina.items || [];
    for (const it of items) {
      const tr = tipo === 'album' ? it : it?.track;
      if (!tr || !tr.id) continue;
      pistas.push({
        id: String(tr.id),
        titulo: String(tr.name || ''),
        artista: (tr.artists || []).map((a) => a.name).filter(Boolean).join(', '),
        duracionSeg: Number.isFinite(Number(tr.duration_ms)) ? Math.round(Number(tr.duration_ms) / 1000) : null,
        // En listas, cada pista trae su álbum (y su carátula); en álbumes
        // la carátula es la del álbum (se trae aparte, abajo).
        caratulaUrl: tipo === 'playlist' ? (tr.album?.images?.[0]?.url || null) : null,
      });
    }
    if (items.length < 50 || (total !== null && offset + items.length >= total)) break;
    offset += items.length;
    if (offset >= SPOTIFY_MAX_PISTAS) break;
  }
  if (tipo === 'album') {
    // Una sola llamada más: la carátula del álbum vale para todas sus pistas.
    try {
      const album = await spotifyApi(`/albums/${encodeURIComponent(id)}`);
      caratulaLista = album && !album.__noExiste ? (album.images?.[0]?.url || null) : null;
    } catch { /* sin carátula queda la miniatura de YouTube */ }
    for (const p of pistas) p.caratulaUrl = caratulaLista;
  }
  return { kind: 'lista', tipo, pistas, total: total ?? pistas.length, via: 'api' };
}

// Resolución por la Web API. Sin tipo, se prueba en orden: canción,
// episodio, álbum, lista (cada 404 pasa al siguiente).
async function resolverSpotifyApi(id, tipo) {
  if (!tipo || tipo === 'track') {
    const track = await spotifyApi(`/tracks/${encodeURIComponent(id)}`);
    if (track && !track.__noExiste) return pistaDesdeTrack(track);
    if (tipo === 'track') throw new Error('Spotify no encontró esa canción.');
  }
  if (!tipo || tipo === 'episode') {
    const ep = await spotifyApi(`/episodes/${encodeURIComponent(id)}`);
    if (ep && !ep.__noExiste) return pistaDesdeEpisode(ep);
    if (tipo === 'episode') throw new Error('Spotify no encontró ese episodio.');
  }
  if (!tipo || tipo === 'album') {
    const lista = await pistasDeLista('album', id);
    if (lista) return lista;
    if (tipo === 'album') throw new Error('Spotify no encontró ese álbum.');
  }
  if (!tipo || tipo === 'playlist') {
    const lista = await pistasDeLista('playlist', id);
    if (lista) return lista;
    if (tipo === 'playlist') throw new Error('Spotify no encontró esa lista.');
  }
  throw new Error('Spotify no encontró ese enlace.');
}

// Vía sin credenciales preferida (2026-12-12): la página embed pública
// (open.spotify.com/embed/track/<id>) trae __NEXT_DATA__ con la entidad:
// name, duration (ms) y artists[].name. Con eso el emparejamiento es
// artista+título+duración cercana igual que por API, sin credenciales.
// Verificado en vivo con «Night» (Ouse, 150 s). Si el embed no responde
// o no trae la entidad, se cae al oEmbed de abajo (solo título, pero
// candidatoAceptable ya rechaza candidatos largos sin duración).
async function resolverSpotifyEmbed(id, tipo) {
  const tipoUrl = tipo === 'episode' ? 'episode' : 'track';
  const r = await fetch(`https://open.spotify.com/embed/${tipoUrl}/${encodeURIComponent(id)}`, {
    headers: { 'user-agent': 'Mozilla/5.0' },
  });
  if (!r.ok) return null;
  const html = await r.text();
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return null;
  let entidad = null;
  try {
    entidad = JSON.parse(m[1])?.props?.pageProps?.state?.data?.entity || null;
  } catch { return null; }
  if (!entidad || !entidad.name) return null;
  const artista = (entidad.artists || []).map((a) => a && a.name).filter(Boolean).join(', ') || null;
  const duracionSeg = Number.isFinite(Number(entidad.duration)) && Number(entidad.duration) > 0
    ? Math.round(Number(entidad.duration) / 1000) : null;
  return {
    kind: 'pista', tipo: tipoUrl, titulo: String(entidad.name), artista,
    duracionSeg, caratulaUrl: entidad.coverArt?.sources?.[0]?.url || null, via: 'embed',
  };
}

// Vía de reserva (sin credenciales): oEmbed público. Verificado en vivo
// 2026-12-10: responde 200 con {title, provider_name, thumbnail_url}.
// NO trae artista ni duración: el emparejamiento es solo por título,
// acotado por candidatoAceptable (≤15 min sin duración conocida).
// Álbumes y listas NO se pueden expandir por aquí (el oEmbed no trae
// las pistas): error claro y determinista.
async function resolverSpotifyOembed(id, tipo, urlPegada) {
  if (tipo === 'album' || tipo === 'playlist') {
    throw new Error('Sin credenciales de Spotify, los álbumes y las listas no se pueden expandir: pega una canción suelta.');
  }
  const tipoUrl = tipo === 'episode' ? 'episode' : 'track';
  const url = urlPegada && String(urlPegada).includes('open.spotify.com') ? String(urlPegada) : `https://open.spotify.com/${tipoUrl}/${id}`;
  const r = await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`);
  if (!r.ok) throw new Error(`Spotify no respondió al enlace (${r.status}).`);
  const datos = await r.json().catch(() => null);
  if (!datos || !datos.title) throw new Error('Spotify no dio el título del enlace.');
  return { kind: 'pista', tipo: tipoUrl, titulo: String(datos.title), artista: null, duracionSeg: null, caratulaUrl: datos.thumbnail_url || null, via: 'oembed' };
}

// Resuelve un id de Spotify (sin el prefijo 'sp:') a sus metadatos:
// {kind:'pista', titulo, artista, duracionSeg, caratulaUrl, via} o
// {kind:'lista', tipo, pistas:[{id, titulo, artista, duracionSeg,
// caratulaUrl}], total, via}. `tipo` es el de la entrada de cola
// ('track'|'album'|'playlist'|'episode') o null (se prueba en orden).
export async function resolverSpotify(idSpotify, tipo = null, urlPegada = null) {
  const id = String(idSpotify || '').replace(/^sp:/, '');
  if (!id) throw new Error('Falta el id de Spotify.');
  if (hayCredencialesSpotify()) return resolverSpotifyApi(id, tipo);
  if (tipo !== 'album' && tipo !== 'playlist') {
    try {
      const porEmbed = await resolverSpotifyEmbed(id, tipo);
      if (porEmbed) return porEmbed;
    } catch { /* se cae al oEmbed */ }
  }
  if (!avisoSpotifySinCredenciales) {
    avisoSpotifySinCredenciales = true;
    console.log('Spotify sin credenciales ni embed: emparejamiento solo por título acotado (vía oEmbed).');
  }
  return resolverSpotifyOembed(id, tipo, urlPegada);
}

// Semáforo simple (2026-12-14): con 5 huecos solo-audio, la búsqueda en
// YouTube se limita a 3 a la vez (es lo que dispara el bot-check; la
// descarga/subida sí va a 5). Exportado para pruebas.
export function crearSemaforo(limite) {
  let enUso = 0;
  const cola = [];
  return async function conSemaforo(fn) {
    if (enUso >= limite) await new Promise((r) => cola.push(r));
    enUso++;
    try { return await fn(); }
    finally {
      enUso--;
      const siguiente = cola.shift();
      if (siguiente) siguiente();
    }
  };
}
const conLimiteBusqueda = crearSemaforo(3);

// Búsqueda en YouTube (yt-dlp, sin descargar): ytsearch3, 3 candidatos
// [{id, titulo, duracionSeg}]. Bot-check → error determinista en español
// («YouTube no dejó buscar ahora mismo.»), reintentable a mano.
export async function buscarEnYoutube(busqueda) {
  const cookies = await argsCookies(); // solo YouTube; vacío si no hay archivo
  // --flat-playlist (2026-12-14): la búsqueda solo necesita
  // id/título/duración de cada candidato y el flat los trae sin extraer
  // los 8 videos completos. Medido en vivo: 3,7 s flat contra 33,8 s
  // extrayendo (con 3 búsquedas a la vez eso pasaba el timeout de 45 s y
  // abría el circuito). La regla estricta de emparejamiento no cambia:
  // mismos campos, mismo candidatoAceptable.
  const args = ['--flat-playlist', '--no-playlist', '--extractor-args', `youtube:player_client=${YTDLP_PLAYER_CLIENT}`, '--impersonate', 'chrome', ...cookies, '--js-runtimes', 'node', '--remote-components', 'ejs:github', '--skip-download', '--print', '%(id)s\t%(title)s\t%(duration)s', `ytsearch${SPOTIFY_MAX_CANDIDATOS}:${busqueda}`];
  const r = await conLimiteBusqueda(() => run('yt-dlp', args, { timeoutMs: TIMEOUT_INFO_MS }));
  const candidatos = [];
  for (const linea of r.out.split('\n')) {
    const partes = linea.split('\t');
    if (partes.length < 3 || !partes[0].trim()) continue;
    const dur = Number(partes[2]);
    candidatos.push({ id: partes[0].trim(), titulo: partes[1].trim(), duracionSeg: Number.isFinite(dur) ? Math.round(dur) : null });
    if (candidatos.length >= SPOTIFY_MAX_CANDIDATOS) break;
  }
  if (candidatos.length) return candidatos;
  const texto = `${r.out}\n${r.err}`;
  if (/sign in to confirm|not a bot|confirm you.?re not a bot/i.test(texto)) throw new Error('YouTube no dejó buscar ahora mismo.');
  if (r.code !== 0) throw new Error('La búsqueda en YouTube falló: ' + (r.err.trim().split('\n').slice(-1)[0] || 'sin detalle'));
  return [];
}

// Baja UNA pista de Spotify como solo-audio y devuelve el payload de
// /listo (titulo = el de Spotify, «<título> — <artista>»; duracionSeg y
// tamano son los del mp3 real, como todo solo-audio). `intentoBusqueda`
// rota el orden de los candidatos: el intento 0 prueba 0,1,2; el 1
// prueba 1,2,0; el 2 prueba 2,0,1 (tras 3 fallidos, repite desde el
// primero). Si ningún candidato cumple la regla estricta, NO se descarga
// nada y lanza el error en español (determinista).
export async function descargarPistaSpotify({ id, titulo, artista, duracionSeg, caratulaUrl, dir, local, intentoBusqueda = 0 }) {
  const busqueda = artista ? `${artista} - ${titulo}` : titulo;
  const candidatos = await buscarEnYoutube(busqueda);
  const inicio = candidatos.length ? (Number(intentoBusqueda) || 0) % candidatos.length : 0;
  const orden = candidatos.slice(inicio).concat(candidatos.slice(0, inicio));
  const elegido = orden.find((c) => candidatoAceptable(c, { titulo, artista, duracionSeg })) || null;
  if (!elegido) {
    throw new Error(artista
      ? `No encontré «${titulo}» de ${artista} en YouTube para bajar solo el audio.`
      : `No encontré «${titulo}» en YouTube para bajar solo el audio.`);
  }
  console.log(`  spotify: «${titulo}» → YouTube ${elegido.id} («${elegido.titulo}», ${elegido.duracionSeg ?? '?'} s).`);
  const urlYoutube = `https://www.youtube.com/watch?v=${elegido.id}`;
  // Carátula ANTES de descargar (2026-12-14): si baja bien, descargarUno
  // no pide ni sube la miniatura de YouTube y la carátula sube en
  // paralelo con el audio. Si la carátula falla, queda la de YouTube
  // como antes (best-effort).
  let caratulaArchivo = null;
  if (caratulaUrl) {
    try {
      const img = await fetch(caratulaUrl);
      if (!img.ok || !img.body) throw new Error(`carátula ${img.status}`);
      caratulaArchivo = join(dir, `${id.replace(/[^A-Za-z0-9_-]/g, '_')}.caratula.jpg`);
      await pipeline(img.body, createWriteStream(caratulaArchivo));
    } catch (e) {
      caratulaArchivo = null;
      console.warn('Aviso: no se pudo bajar la carátula de Spotify (queda la de YouTube):', String(e?.message || e).slice(0, 120));
    }
  }
  const r = await descargarUno({
    id, url: urlYoutube, origen: 'youtube', dir, local, soloAudio: true,
    metaConocida: { titulo: elegido.titulo, duracionSeg: elegido.duracionSeg },
    caratulaArchivo,
  });
  // El título del índice es el de Spotify, no el de YouTube.
  r.titulo = artista ? `${titulo} — ${artista}` : titulo;
  return r;
}

// Procesa UNA entrada de cola de Spotify (origen 'spotify' o id 'sp:…').
// Devuelve el payload de /listo (una pista) o el centinela
// {listaExpandida: true, …} (un álbum/lista: main() no le hace /listo
// ni /error — la entrada contenedora ya se borró de la cola). Lanza en
// error (main() lo convierte en /error con el motivo).
export async function procesarSpotify(entry, { dir, local }) {
  if (esEntradaCurso(entry)) throw new Error(MOTIVO_CURSO_NO_DESCARGA);
  const id = entry.id;
  const rawId = String(id).replace(/^sp:/, '');
  const meta = await resolverSpotify(rawId, entry.spotifyTipo || null, entry.spotifyUrl || entry.url || null);
  if (meta.kind === 'lista') {
    if (meta.total > SPOTIFY_MAX_PISTAS) {
      throw new Error('La lista tiene más de 50 canciones. Pega el enlace de una canción o de una lista más corta.');
    }
    // Expansión en línea: cada pista es su propio ítem solo-audio
    // (sp:<trackId>) con su propio /listo. La entrada contenedora no es
    // un video: no tiene mp3 propio y no puede hacer /listo; al terminar
    // se borra de la cola (cola/<id>.json en R2, mismo mecanismo que los
    // huérfanos). Una pista sin emparejamiento se salta con aviso (el
    // usuario puede pegarla suelta después); cualquier otro fallo aborta
    // la expansión y la siguiente corrida retoma desde las pistas que
    // faltan (las listas ya se saltan por /api/lista).
    const lista = await worker('/api/lista');
    if (lista.status !== 200) throw new Error(`No se pudo leer la lista para expandir la lista de Spotify (${lista.status}).`);
    const listos = new Set((lista.datos?.videos || []).filter((v) => v.estado === 'listo').map((v) => v.id));
    let hechas = 0, saltadas = 0, terminadas = 0;
    const total = meta.pistas.length;
    // Pool acotado (2026-12-14): antes 50 pistas en serie dentro de UN
    // hueco. Ahora 3 a la vez (la búsqueda ya va limitada a 3 por
    // semáforo); el dedupe es el mismo set leído una vez al abrir la
    // lista. Un fallo que aborta deja de arrancar pistas nuevas; las en
    // vuelo terminan y las hechas quedan listas (la re-expansión las
    // salta por el mismo set).
    let aborto = null;
    await procesarEnParalelo(meta.pistas, 3, async (p) => {
      const idPista = `sp:${p.id}`;
      try {
        if (aborto) return;
        if (listos.has(idPista)) { saltadas++; return; }
        const r = await descargarPistaSpotify({ id: idPista, titulo: p.titulo, artista: p.artista, duracionSeg: p.duracionSeg, caratulaUrl: p.caratulaUrl, dir, local, intentoBusqueda: 0 });
        const listo = await postListo(idPista, r);
        if (listo.status !== 200) {
          console.warn(`  spotify lista: /listo rechazado para ${idPista} (${listo.status}).`);
          // Sin respuesta clara, la expansión se aborta y se retoma: antes el
          // contenedor se borraba igual y esa pista no volvía a intentarse.
          if (!(await limpiarRechazado(idPista, r, listo, local))) throw new Error(`El Worker no confirmó la pista (${listo.status}).`);
        } else { hechas++; }
      } catch (e) {
        if (String(e?.message || '').includes('No encontré')) {
          console.warn(`  spotify lista: se salta «${p.titulo}» (${String(e.message).slice(0, 120)})`);
          saltadas++;
        } else if (!aborto) {
          aborto = e; // transitorio o bot-check: aborta, se retoma después
        }
      } finally {
        terminadas++;
        reportarProgreso(id, Math.round((terminadas / Math.max(1, total)) * 100));
      }
    });
    if (aborto) throw aborto;
    console.log(`  spotify lista: ${hechas} pista(s) lista(s), ${saltadas} saltada(s) de ${total}.`);
    await borrarR2(`cola/${id}.json`, local);
    console.log(`  spotify lista: entrada contenedora ${id} borrada de la cola (las pistas ya son ítems propios).`);
    return { listaExpandida: true, total, hechas, saltadas };
  }
  // Una pista (o un episodio): un solo ítem solo-audio.
  return descargarPistaSpotify({ id, titulo: meta.titulo, artista: meta.artista, duracionSeg: meta.duracionSeg, caratulaUrl: meta.caratulaUrl, dir, local, intentoBusqueda: Number(entry.intentoBusqueda) || 0 });
}


// Set de SoundCloud (lote fuentes 2026-12-12): se expande como un
// álbum de Spotify — cada pista es su propio ítem solo-audio (sc:<hash>)
// con su /listo y la carpeta del contenedor; la entrada del set se
// borra de la cola al terminar. Tope 50 pistas por pegado. Una pista
// con error determinista se salta con aviso; uno transitorio aborta y
// la siguiente corrida retoma (las listas ya se saltan por /api/lista).
// Las series de CURSO no se expanden (corrección el dueño: se ven en
// el origen); esto es solo SoundCloud.
export const SOUNDCLOUD_MAX_PISTAS = 50;
export async function procesarSerieSoundcloud(entry, { dir, local }) {
  if (esEntradaCurso(entry)) throw new Error(MOTIVO_CURSO_NO_DESCARGA);
  const id = entry.id;
  // H3: tope explícito de pistas del set — yt-dlp solo lista
  // MAX+1 (la pista 51 basta para rechazar) y la salida queda acotada.
  const info = await run('yt-dlp', ['--flat-playlist', '--print-json', '--no-warnings', '--impersonate', 'chrome', '--js-runtimes', 'node', '--remote-components', 'ejs:github', '--playlist-end', String(SOUNDCLOUD_MAX_PISTAS + 1), '--', entry.url], { timeoutMs: TIMEOUT_INFO_MS });
  const pistas = [];
  for (const linea of info.out.split('\n')) {
    const recortada = linea.trim();
    if (!recortada.startsWith('{')) continue;
    let c = null;
    try { c = JSON.parse(recortada); } catch { continue; }
    const urlPista = c.webpage_url || c.url;
    const v = urlPista ? extraerVideo(urlPista) : null;
    if (v && v.origen === 'soundcloud' && !v.serie) pistas.push(v);
  }
  if (!pistas.length) {
    if (info.code !== 0) throw new Error('yt-dlp no pudo leer el set de SoundCloud: ' + info.err.trim().split('\n').pop());
    // Sin pistas listables: se intenta como pista suelta.
    return descargarUno({ id, url: entry.url, origen: 'soundcloud', dir, local, calidad: entry.calidad, soloAudio: true });
  }
  if (pistas.length > SOUNDCLOUD_MAX_PISTAS) throw new Error(`El set tiene más de ${SOUNDCLOUD_MAX_PISTAS} pistas. Pega una pista suelta o un set más corto.`);
  const lista = await worker('/api/lista');
  if (lista.status !== 200) throw new Error(`No se pudo leer la lista para expandir el set de SoundCloud (${lista.status}).`);
  const listos = new Set((lista.datos?.videos || []).filter((v) => v.estado === 'listo').map((v) => v.id));
  let hechas = 0, saltadas = 0, terminadas = 0;
  let aborto = null;
  await procesarEnParalelo(pistas, 3, async (pista) => {
    try {
      if (aborto) return;
      if (listos.has(pista.id)) { saltadas++; return; }
      const r = await descargarUno({ id: pista.id, url: pista.url, origen: 'soundcloud', dir, local, calidad: entry.calidad, soloAudio: true });
      const listo = await postListo(pista.id, { ...r, carpeta: entry.carpeta || 'SoundCloud', origen: 'soundcloud', url: pista.url, calidad: entry.calidad });
      if (listo.status !== 200) {
        console.warn(`  soundcloud set: /listo rechazado para ${pista.id} (${listo.status}).`);
        if (!(await limpiarRechazado(pista.id, r, listo, local))) throw new Error(`El Worker no confirmó la pista (${listo.status}).`);
        saltadas++;
      } else { hechas++; }
    } catch (e) {
      if (esDeterminista(e.message)) {
        console.warn(`  soundcloud set: se salta una pista (${String(e.message).slice(0, 120)})`);
        saltadas++;
      } else if (!aborto) aborto = e;
    } finally {
      terminadas++;
      reportarProgreso(id, Math.round((terminadas / pistas.length) * 100));
    }
  });
  if (aborto) throw aborto;
  console.log(`  soundcloud set: ${hechas} pista(s) lista(s), ${saltadas} saltada(s) de ${pistas.length}.`);
  await borrarR2(`cola/${id}.json`, local);
  return { listaExpandida: true, total: pistas.length, hechas, saltadas };
}


// Álbum de Bandcamp e historias de Instagram (2026-12-14): contenedores
// que se expanden como el set de SoundCloud — cada pista/historia es su
// propio ítem con su /listo y la carpeta del contenedor; la entrada del
// contenedor se borra de la cola al terminar (re-pegar el contenedor
// otro día vuelve a traer lo vigente). Topes: álbum Bandcamp 50 pistas
// (como Spotify/SoundCloud), historias/highlight 100. Las historias
// exigen cookies IG de la VM: sin ellas, error claro determinista antes
// de tocar yt-dlp. Una historia FOTO no tiene formato de vídeo
// (gallery-dl no está en la VM): se salta con aviso y las de vídeo sí
// bajan; queda documentado en el README.
export const BANDCAMP_MAX_PISTAS = 50;
export const HISTORIAS_MAX = 100;
async function procesarSerieExpandible(entry, { dir, local }, { origen, max, etiqueta, soloAudioHijos, cookies }) {
  if (esEntradaCurso(entry)) throw new Error(MOTIVO_CURSO_NO_DESCARGA);
  const id = entry.id;
  const info = await run('yt-dlp', ['--flat-playlist', '--print-json', '--no-warnings', '--impersonate', 'chrome', '--js-runtimes', 'node', '--remote-components', 'ejs:github', '--playlist-end', String(max + 1), ...cookies, '--', entry.url], { timeoutMs: TIMEOUT_INFO_MS });
  const hijos = [];
  const vistos = new Set();
  for (const linea of info.out.split('\n')) {
    const recortada = linea.trim();
    if (!recortada.startsWith('{')) continue;
    let c = null;
    try { c = JSON.parse(recortada); } catch { continue; }
    let urlHijo = c.webpage_url || c.url;
    // Historia sin webpage_url: se reconstruye con el usuario del
    // contenedor y el id de medio de la entrada flat.
    if ((!urlHijo || !extraerVideo(urlHijo)) && origen === 'instagram' && entry.autorUsuario && /^\d{5,25}$/.test(String(c.id || '')))
      urlHijo = `https://www.instagram.com/stories/${entry.autorUsuario}/${c.id}/`;
    const v = urlHijo ? extraerVideo(urlHijo) : null;
    if (v && v.origen === origen && !v.serie && !vistos.has(v.id)) { vistos.add(v.id); hijos.push(v); }
  }
  if (!hijos.length) {
    if (origen === 'instagram' && /login required|log in|logged-in|sign in|private|registered users/i.test(info.err))
      throw new Error(MOTIVO_SIN_SESION_IG);
    if (info.code !== 0) throw new Error(`yt-dlp no pudo leer ${etiqueta}: ` + info.err.trim().split('\n').pop());
    // Sin hijos listables: se intenta el contenedor como ítem suelto.
    return descargarUno({ id, url: entry.url, origen, dir, local, calidad: entry.calidad, soloAudio: soloAudioHijos || entry.soloAudio === true });
  }
  if (hijos.length > max)
    throw new Error(origen === 'instagram'
      ? `Hay más de ${max} historias: pega una historia suelta o un highlight más corto.`
      : `El álbum tiene más de ${max} pistas. Pega una pista suelta o un álbum más corto.`);
  const lista = await worker('/api/lista');
  if (lista.status !== 200) throw new Error(`No se pudo leer la lista para expandir ${etiqueta} (${lista.status}).`);
  const listos = new Set((lista.datos?.videos || []).filter((v) => v.estado === 'listo').map((v) => v.id));
  let hechas = 0, saltadas = 0, terminadas = 0;
  let aborto = null;
  await procesarEnParalelo(hijos, 3, async (hijo) => {
    try {
      if (aborto) return;
      if (listos.has(hijo.id)) { saltadas++; return; }
      const dirHijo = join(dir, hijo.id.replace(/[^A-Za-z0-9_-]/g, '_'));
      await fs.mkdir(dirHijo, { recursive: true });
      const r = await descargarUno({ id: hijo.id, url: hijo.url, origen, dir: dirHijo, local, calidad: entry.calidad, soloAudio: soloAudioHijos || entry.soloAudio === true });
      const listo = await postListo(hijo.id, { ...r, carpeta: entry.carpeta || (origen === 'bandcamp' ? 'Bandcamp' : 'Historias'), origen, url: hijo.url, calidad: entry.calidad, ...(hijo.historia ? { historia: true } : {}), ...(hijo.usuario && !r.autorUsuario ? { autorUsuario: hijo.usuario } : {}) });
      if (listo.status !== 200) {
        console.warn(`  ${etiqueta}: /listo rechazado para ${hijo.id} (${listo.status}).`);
        if (!(await limpiarRechazado(hijo.id, r, listo, local))) throw new Error(`El Worker no confirmó el ítem (${listo.status}).`);
        saltadas++;
      } else { hechas++; }
    } catch (e) {
      if (esDeterminista(e.message)) {
        // P. ej. historia foto sin vídeo: se salta, las demás siguen.
        console.warn(`  ${etiqueta}: se salta un ítem (${String(e.message).slice(0, 120)})`);
        saltadas++;
      } else if (!aborto) aborto = e;
    } finally {
      terminadas++;
      reportarProgreso(id, Math.round((terminadas / hijos.length) * 100));
    }
  });
  if (aborto) throw aborto;
  console.log(`  ${etiqueta}: ${hechas} ítem(s) listo(s), ${saltadas} saltado(s) de ${hijos.length}.`);
  await borrarR2(`cola/${id}.json`, local);
  return { listaExpandida: true, total: hijos.length, hechas, saltadas };
}
export async function procesarAlbumBandcamp(entry, { dir, local }) {
  return procesarSerieExpandible(entry, { dir, local }, { origen: 'bandcamp', max: BANDCAMP_MAX_PISTAS, etiqueta: 'el álbum de Bandcamp', soloAudioHijos: true, cookies: [] });
}
export async function procesarHistoriasInstagram(entry, { dir, local }) {
  const cookies = await argsCookiesInstagram();
  if (!cookies.length) throw new Error(MOTIVO_SIN_SESION_IG);
  return procesarSerieExpandible(entry, { dir, local }, { origen: 'instagram', max: HISTORIAS_MAX, etiqueta: 'las historias de Instagram', soloAudioHijos: false, cookies });
}

// ---------------------------------------------------------------------------
// MOMENTOS (lote mejoras 2026-12-11, diseño §5d).
//
// Un momento es un fragmento (inicio–fin) de un video YA LISTO, guardado
// como recurso propio: clip de video + su audio. El corte cae en
// keyframes (-c copy), así que el inicio real puede desviarse ±2 s; la UI
// lo dice. Duración 5 s–10 min y <100 momentos por video (lo valida el
// Worker al crear el momento; aquí solo se procesa lo pendiente).

export function parsearRango(rango) {
  const m = /^(\d+)-(\d+)$/.exec(String(rango || '').trim());
  if (!m) throw new Error(`El rango del momento no es válido: ${rango}.`);
  const inicioSeg = Number(m[1]), finSeg = Number(m[2]);
  if (!(finSeg > inicioSeg)) throw new Error(`El rango del momento no es válido: ${rango}.`);
  return { inicioSeg, finSeg };
}

// Procesa UN momento: baja la(s) parte(s) del video de R2 por HTTP (como
// hace backfillUnoAudio), concatena con el demuxer `concat` (-c copy) si
// cruza partes, corta con ffmpeg -ss -t -c copy, extrae el audio del clip
// con extraerAudioMp3 (misma función del lote de audio), sube mp4+mp3 a
// R2 y registra con POST …/momentos/:rango/listo. Lanza en error (el
// llamador lo convierte en /error del momento con el motivo).
export async function procesarMomento({ videoId, rango, dir, local }) {
  const { inicioSeg, finSeg } = parsearRango(rango);
  const duracionMomento = finSeg - inicioSeg;
  const lista = await worker('/api/lista');
  if (lista.status !== 200) throw new Error(`No se pudo leer la lista para el momento (${lista.status}).`);
  const video = (lista.datos?.videos || []).find((v) => v.id === videoId);
  if (!video || video.estado !== 'listo') throw new Error('El video del momento ya no está en la lista.');
  const partes = Array.isArray(video.partes) && video.partes.length
    ? video.partes
    : [{ n: 1, archivo: `videos/${videoId}.mp4`, duracionSeg: video.duracionSeg, tamano: video.tamano, inicioSeg: 0 }];
  const necesarias = partes.filter((p) => Number(p.inicioSeg) < finSeg && Number(p.inicioSeg) + Number(p.duracionSeg) > inicioSeg);
  if (!necesarias.length) throw new Error('El momento no cae dentro del video.');
  const archivos = [];
  for (const p of necesarias) {
    const destino = join(dir, `${videoId}.momento-parte${p.n}.mp4`);
    // Un video de una sola parte se baja por /video/<id>; uno partido,
    // por /video/<id>/parte/<n> (aunque el momento caiga en una sola).
    const ruta = partes.length <= 1 ? `/video/${videoId}` : `/video/${videoId}/parte/${p.n}`;
    await descargarArchivoHttp(ruta, destino);
    archivos.push(destino);
  }
  let entrada = archivos[0];
  const inicioRelativo = inicioSeg - Number(necesarias[0].inicioSeg);
  if (archivos.length > 1) {
    const listaConcat = join(dir, `${videoId}.momento-concat.txt`);
    await fs.writeFile(listaConcat, archivos.map((a) => `file '${a.replace(/'/g, "'\\''")}'`).join('\n') + '\n');
    const unido = join(dir, `${videoId}.momento-unido.mp4`);
    const cc = await run('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', listaConcat, '-c', 'copy', ...MOVFLAGS_FASTSTART, unido], { timeoutMs: TIMEOUT_DESCARGA_MS });
    if (cc.code !== 0) throw new Error('ffmpeg no pudo unir las partes del momento: ' + cc.err.trim().split('\n').slice(-1)[0]);
    entrada = unido;
  }
  const clip = join(dir, `${videoId}.momento-${rango}.mp4`);
  const corte = await run('ffmpeg', ['-y', '-v', 'error', '-ss', String(inicioRelativo), '-i', entrada, '-t', String(duracionMomento), '-c', 'copy', ...MOVFLAGS_FASTSTART, clip], { timeoutMs: TIMEOUT_DESCARGA_MS });
  if (corte.code !== 0) throw new Error('ffmpeg no pudo cortar el momento: ' + corte.err.trim().split('\n').slice(-1)[0]);
  const stClip = await fs.stat(clip).catch(() => null);
  if (!stClip) throw new Error('El corte del momento no produjo el mp4.');
  if (stClip.size > MAX_PARTE_BYTES) throw new Error(`El momento pesa ${fmtTamano(stClip.size)} y el máximo es ${fmtTamano(MAX_PARTE_BYTES)} por subida.`);
  const duracionClip = await medirDuracion(clip);
  await subirAR2(`momentos/${videoId}/${rango}.mp4`, clip, 'video/mp4', local);
  // Audio del clip (misma extracción del lote de audio). Best-effort
  // como en la descarga de video: si no hay pista, el momento queda
  // listo solo con video; si ffmpeg falla por otra cosa, aviso y se
  // sigue sin audio (el momento no se pierde por el audio).
  let tamanoAudio = null, duracionAudioSeg = null;
  try {
    const mp3 = join(dir, `${videoId}.momento-${rango}.mp3`);
    const rAudio = await extraerAudioMp3({ entrada: clip, salida: mp3 });
    if (!rAudio.sinAudio) {
      await subirAR2(`momentos/${videoId}/${rango}.mp3`, mp3, 'audio/mpeg', local);
      tamanoAudio = rAudio.tamano; duracionAudioSeg = rAudio.duracionSeg;
    } else {
      console.log(`  momento ${videoId}/${rango}: sin pista de audio (solo video).`);
    }
  } catch (e) {
    console.warn('Aviso: no se pudo extraer el audio del momento (queda solo el video):', String(e?.message || e).slice(0, 120));
  }
  const cuerpo = { tamano: stClip.size, duracionSeg: duracionClip };
  if (tamanoAudio !== null) { cuerpo.tamanoAudio = tamanoAudio; cuerpo.duracionAudioSeg = duracionAudioSeg; }
  const listo = await worker(`/api/videos/${videoId}/momentos/${rango}/listo`, { method: 'POST', body: cuerpo });
  if (listo.status !== 200) {
    if (esRechazoDefinitivo(listo.status)) {
      await borrarR2(`momentos/${videoId}/${rango}.mp4`, local);
      if (tamanoAudio !== null) await borrarR2(`momentos/${videoId}/${rango}.mp3`, local);
    }
    throw new Error(`momento/listo rechazado (${listo.status}): ${String(listo.texto || '').slice(0, 120)}`);
  }
  console.log(`  momento ${videoId}/${rango}: listo (${duracionClip} s, ${fmtTamano(stClip.size)}${tamanoAudio ? ', con audio' : ', sin audio'}).`);
  return { videoId, rango, duracionSeg: duracionClip, tamano: stClip.size, tamanoAudio, duracionAudioSeg };
}

// --- Guardar voz (2026-12-11) --------------------------------------------
// Limpia una muestra de voz con ffmpeg: corte exacto si viene de un video
// (inicioSeg/duracionSeg) y siempre highpass + reducción de ruido +
// loudnorm, mono mp3 128k. Devuelve {tamano, duracionSeg} medidos del mp3
// real; lanza con motivo claro si la entrada no se puede leer (nota
// corrupta) o la duración sale de 5–120 s.
export async function limpiarVoz({ entrada, salida, inicioSeg = null, duracionSeg = null }) {
  const args = ['-y', '-v', 'error'];
  if (inicioSeg !== null) args.push('-ss', String(inicioSeg));
  args.push('-i', entrada);
  if (duracionSeg !== null) args.push('-t', String(duracionSeg));
  args.push('-vn', '-af', 'highpass=f=80,afftdn=nf=-25,loudnorm=I=-16:TP=-1.5:LRA=11',
    '-ac', '1', '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '128k', salida);
  const r = await run('ffmpeg', args, { timeoutMs: TIMEOUT_DESCARGA_MS });
  if (r.code !== 0)
    throw new Error('No se pudo leer el audio de la voz (archivo dañado o formato no válido): ' + r.err.trim().split('\n').slice(-2).join(' '));
  const st = await fs.stat(salida).catch(() => null);
  if (!st || st.size === 0) throw new Error('La limpieza de la voz no produjo audio.');
  const probe = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', salida], { timeoutMs: TIMEOUT_FFPROBE_MS });
  const exacta = Number(probe.out.trim());
  if (!Number.isFinite(exacta) || exacta <= 0) throw new Error('No se pudo medir la duración de la voz.');
  // Medio segundo de margen por el relleno del mp3: una nota de 4 s o de
  // 121 s sigue cayendo fuera; el tramo de video ya venía validado.
  if (exacta < 4.5) throw new Error('La voz debe durar al menos 5 segundos.');
  if (exacta > 120.5) throw new Error('La voz puede durar como máximo 2 minutos.');
  return { tamano: st.size, duracionSeg: Math.round(exacta) };
}

// Procesa UNA voz pendiente: baja su audio (el mp3 del video o el
// original de la nota), lo limpia, lo sube a TU-BUCKET-VOCES
// voces/propias/<id>.mp3 y lo registra con POST /api/voces/:id/listo.
// `subir` es inyectable para el E2E (sin wrangler); en producción es
// subirAR2 con el bucket de tu biblioteca.
export async function procesarVoz({ voz, dir, local, subir = subirAR2 }) {
  const salida = join(dir, `${voz.id}.voz.mp3`);
  let r;
  if (voz.origen?.tipo === 'video') {
    const entrada = join(dir, `${voz.id}.audio.mp3`);
    await descargarArchivoHttp(`/video/${voz.origen.videoId}/audio`, entrada);
    r = await limpiarVoz({ entrada, salida, inicioSeg: voz.origen.inicioSeg, duracionSeg: voz.origen.finSeg - voz.origen.inicioSeg });
  } else if (voz.origen?.tipo === 'nota') {
    const entrada = join(dir, `${voz.id}.original.bin`);
    await descargarArchivoHttp(`/api/voces/${voz.id}/original`, entrada, { 'x-admin-key': process.env.ADMIN_KEY || '' });
    r = await limpiarVoz({ entrada, salida });
  } else {
    throw new Error('La voz no trae un origen válido.');
  }
  await subir(`voces/propias/${voz.id}.mp3`, salida, 'audio/mpeg', local, 'TU-BUCKET-VOCES');
  const listo = await worker(`/api/voces/${voz.id}/listo`, { method: 'POST', body: { duracionSeg: r.duracionSeg, tamano: r.tamano } });
  if (listo.status !== 200) {
    if (esRechazoDefinitivo(listo.status)) await borrarR2(`voces/propias/${voz.id}.mp3`, local, 'TU-BUCKET-VOCES').catch(() => {});
    throw new Error(`voz/listo rechazado (${listo.status}): ${String(listo.texto || '').slice(0, 120)}`);
  }
  console.log(`  voz ${voz.id}: lista (${r.duracionSeg} s, ${fmtTamano(r.tamano)}).`);
  return { id: voz.id, duracionSeg: r.duracionSeg, tamano: r.tamano };
}

// UNA voz pendiente por tick (la más vieja). Lo usa main() tras la cola y
// antes de los backfills/enlaces/momentos: la voz que el dueño acaba de
// guardar no espera a que se transcriba un video entero. Si el Worker
// todavía no trae /api/voces/pendientes (404), no es un fallo.
export async function procesarUnaVoz({ local, subir = subirAR2 }) {
  const r = await worker('/api/voces/pendientes');
  if (r.status === 404) { console.log('Voces: el Worker no trae /api/voces/pendientes todavía.'); return { pendientes: 0, hechas: 0 }; }
  if (r.status !== 200) { console.warn(`Aviso: no se pudo leer las voces pendientes (${r.status}).`); return { pendientes: 0, hechas: 0 }; }
  const pendientes = r.datos?.voces || r.datos?.pendientes || [];
  if (!pendientes.length) { console.log('Voces: nada pendiente.'); return { pendientes: 0, hechas: 0 }; }
  const voz = pendientes[0];
  console.log(`Voz pendiente: ${voz.id} («${voz.nombre || ''}», la más vieja).`);
  const dir = await fs.mkdtemp(join(tmpdir(), 'videos-estudio-voz-'));
  try {
    await procesarVoz({ voz, dir, local, subir });
    return { pendientes: pendientes.length, hechas: 1 };
  } catch (e) {
    const motivo = String(e?.message || e).slice(0, 200);
    console.error('  voz falló:', motivo);
    try {
      const err = await worker(`/api/voces/${voz.id}/error`, { method: 'POST', body: { motivo } });
      if (err.status !== 200) console.warn(`Aviso: no se pudo marcar la voz en error (${err.status}).`);
    } catch (ee) { console.warn('Aviso: no se pudo marcar la voz en error:', String(ee?.message || ee).slice(0, 120)); }
    return { pendientes: pendientes.length, hechas: 0 };
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
}

// Python con Chatterbox (Clonación 2026-12-11): VE_CLONACION_PYTHON
// manda; si no, el venv del lote (vm-corredor/requirements-clonacion.txt).
export function pythonClonacion(existe = existsSync, env = process.env, home = homedir()) {
  if (env.VE_CLONACION_PYTHON) return env.VE_CLONACION_PYTHON;
  const candidatos = [
    join(home, '.venvs', 'clonacion-voz', 'bin', 'python'),
    
  ];
  for (const c of candidatos) if (existe(c)) return c;
  return null;
}

// UNA narración pendiente por tick (la más vieja): baja la muestra de la
// voz, genera el texto nuevo con Chatterbox en CPU (scripts/
// narrar-voz-clonada.py), lo pasa a mp3, lo sube a TU-BUCKET-VOCES
// voces/narraciones/<voz>/<job>.mp3 y lo registra; el Worker marca la voz
// tts clonada al primer éxito. Generar es lento en CPU (RTF medido en el
// informe del lote): 1 por tick y tras la voz pendiente, antes de los
// backfills, para que el dueño no espere a un video entero. Si el Worker
// aún no trae /api/narraciones/pendientes (404), no es un fallo.
export async function procesarUnaNarracion({ local, subir = subirAR2 }) {
  const r = await worker('/api/narraciones/pendientes');
  if (r.status === 404) { console.log('Narraciones: el Worker no trae /api/narraciones/pendientes todavía.'); return { pendientes: 0, hechas: 0 }; }
  if (r.status !== 200) { console.warn(`Aviso: no se pudo leer las narraciones pendientes (${r.status}).`); return { pendientes: 0, hechas: 0 }; }
  const pendientes = r.datos?.narraciones || [];
  if (!pendientes.length) { console.log('Narraciones: nada pendiente.'); return { pendientes: 0, hechas: 0 }; }
  const n = pendientes[0];
  console.log(`Narración pendiente: ${n.id} (voz ${n.vozId}, ${String(n.texto || '').length} caracteres).`);
  const dir = await fs.mkdtemp(join(tmpdir(), 'videos-estudio-narracion-'));
  try {
    const python = pythonClonacion();
    if (!python) throw new Error('Falta el venv de clonación (~/.venvs/clonacion-voz) en la VM.');
    const muestra = join(dir, 'muestra.mp3');
    await descargarArchivoHttp(`/api/voces/${n.vozId}/muestra`, muestra, { 'x-admin-key': process.env.ADMIN_KEY || '' });
    const textoFile = join(dir, 'texto.txt');
    await fs.writeFile(textoFile, String(n.texto || ''), 'utf8');
    const wav = join(dir, 'narracion.wav');
    const script = new URL('./narrar-voz-clonada.py', import.meta.url).pathname;
    console.log('  generando con Chatterbox Multilingual en CPU…');
    const gen = await run(python, [script, '--referencia', muestra, '--texto-file', textoFile, '--salida', wav],
      { timeoutMs: 40 * 60 * 1000 });
    if (gen.code !== 0)
      throw new Error('La clonación falló: ' + (gen.err || gen.out).trim().split('\n').slice(-2).join(' ').slice(0, 160));
    const mp3 = join(dir, 'narracion.mp3');
    const conv = await run('ffmpeg', ['-y', '-v', 'error', '-i', wav, '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11',
      '-ac', '1', '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '128k', mp3], { timeoutMs: TIMEOUT_DESCARGA_MS });
    if (conv.code !== 0) throw new Error('ffmpeg no pudo pasar la narración a mp3.');
    const st = await fs.stat(mp3);
    const probe = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', mp3],
      { timeoutMs: TIMEOUT_FFPROBE_MS });
    const duracionSeg = Math.round(Number(probe.out.trim()));
    if (!Number.isFinite(duracionSeg) || duracionSeg <= 0) throw new Error('No se pudo medir la duración de la narración.');
    const clave = `voces/narraciones/${n.vozId}/${n.id}.mp3`;
    await subir(clave, mp3, 'audio/mpeg', local, 'TU-BUCKET-VOCES');
    const listo = await worker(`/api/narraciones/${n.id}/listo`, { method: 'POST', body: { duracionSeg, tamano: st.size } });
    if (listo.status !== 200) {
      if (esRechazoDefinitivo(listo.status)) await borrarR2(clave, local, 'TU-BUCKET-VOCES').catch(() => {});
      throw new Error(`narracion/listo rechazado (${listo.status}): ${String(listo.texto || '').slice(0, 120)}`);
    }
    console.log(`  narración ${n.id}: lista (${duracionSeg} s, ${fmtTamano(st.size)}).`);
    return { pendientes: pendientes.length, hechas: 1 };
  } catch (e) {
    const motivo = String(e?.message || e).slice(0, 200);
    console.error('  narración falló:', motivo);
    try {
      const err = await worker(`/api/narraciones/${n.id}/error`, { method: 'POST', body: { motivo } });
      if (err.status !== 200) console.warn(`Aviso: no se pudo marcar la narración en error (${err.status}).`);
    } catch (ee) { console.warn('Aviso: no se pudo marcar la narración en error:', String(ee?.message || ee).slice(0, 120)); }
    return { pendientes: pendientes.length, hechas: 0 };
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
}

// UN momento pendiente por tick (el más viejo). Lo usa main() tras los
// pendientes y el backfill. Si el Worker todavía no trae
// /api/momentos/pendientes (404), no es un fallo: se registra y se sigue
// (el despliegue del Worker y el del descargador no aterrizan a la vez).
async function procesarUnMomento({ local }) {
  const r = await worker('/api/momentos/pendientes');
  if (r.status === 404) { console.log('Momentos: el Worker no trae /api/momentos/pendientes todavía.'); return { pendientes: 0, hechos: 0 }; }
  if (r.status !== 200) { console.warn(`Aviso: no se pudo leer los momentos pendientes (${r.status}).`); return { pendientes: 0, hechos: 0 }; }
  const pendientes = r.datos?.momentos || r.datos?.pendientes || [];
  if (!pendientes.length) { console.log('Momentos: nada pendiente.'); return { pendientes: 0, hechos: 0 }; }
  const m = pendientes[0];
  console.log(`Momento pendiente: ${m.videoId}/${m.rango} (el más viejo).`);
  const dir = await fs.mkdtemp(join(tmpdir(), 'videos-estudio-momento-'));
  try {
    await procesarMomento({ videoId: m.videoId, rango: m.rango, dir, local });
    return { pendientes: pendientes.length, hechos: 1 };
  } catch (e) {
    const motivo = String(e?.message || e).slice(0, 200);
    console.error('  momento falló:', motivo);
    try {
      const err = await worker(`/api/videos/${m.videoId}/momentos/${m.rango}/error`, { method: 'POST', body: { motivo } });
      if (err.status !== 200) console.warn(`Aviso: no se pudo marcar el momento en error (${err.status}).`);
    } catch (ee) { console.warn('Aviso: no se pudo marcar el momento en error:', String(ee?.message || ee).slice(0, 120)); }
    return { pendientes: pendientes.length, hechos: 0 };
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
}

// Descargas simultáneas (2026-12-14): VE_PARALELO ítems en vuelo a la
// vez (defecto 3, tope 5). Bloques de solo-audio (Spotify/YouTube audio):
// 5 huecos con la búsqueda limitada a 3 por semáforo y el circuito de
// sonda protegiendo del bot-check; bloque con video: 3, como antes.
// VE_PARALELO explícito manda siempre. Los ítems arrancan en orden.
export function paraleloDescargas() {
  const v = Math.floor(Number(process.env.VE_PARALELO || 3));
  return Number.isFinite(v) && v >= 1 ? Math.min(v, 5) : 3;
}
export function esSoloAudioItem(item) {
  return Boolean(item) && (item.soloAudio === true || item.origen === 'spotify'
    || item.origen === 'soundcloud' || item.origen === 'bandcamp'
    || String(item.id || '').startsWith('sp:')
    || String(item.id || '').startsWith('sc:') || String(item.id || '').startsWith('bc:'));
}
export function paraleloParaBloque(items) {
  if (process.env.VE_PARALELO) return paraleloDescargas();
  return items.length && items.every(esSoloAudioItem) ? 5 : 3;
}
// Bloque (2026-12-14): 30–36 en producción (defecto 33); el entorno puede
// bajarlo solo para pruebas. El recuento/dedupe va al cierre del bloque.
export function tamanoBloque() {
  const v = Math.floor(Number(process.env.VE_BLOQUE || 33));
  return Number.isFinite(v) && v >= 1 ? Math.min(v, 36) : 33;
}
// Presupuesto del watchdog (50 min en correr.sh): no se arranca un ítem
// que no quepa con su reserva típica (solo-audio 4 min, video 12 min)
// antes de los 47 min; queda pendiente para la siguiente corrida, sin
// error. VE_PRESUPUESTO_MS lo ajusta (pruebas).
export function cabeEnPresupuesto(item, transcurridoMs) {
  const tope = Number(process.env.VE_PRESUPUESTO_MS || 47 * 60 * 1000);
  const reserva = esSoloAudioItem(item) ? 4 * 60 * 1000 : 12 * 60 * 1000;
  return transcurridoMs + reserva <= tope;
}
export async function procesarEnParalelo(items, limite, fn, puedeArrancar = null) {
  let siguiente = 0;
  const trabajadores = Array.from({ length: Math.max(1, Math.min(limite, items.length || 1)) }, async () => {
    for (;;) {
      const i = siguiente++;
      if (i >= items.length) return;
      if (puedeArrancar && !puedeArrancar(items[i], i)) continue;
      await fn(items[i], i);
    }
  });
  await Promise.all(trabajadores);
}

export async function main(argv = process.argv.slice(2)) {
  const local = argv.includes('--local');
  const solo = (argv.find((a) => a.startsWith('--solo=')) || '').slice(7) || null;
  // Cola estricta: solo corredores conocidos descargan. correr.sh fija
  // VE_RUNNER=vm; el workflow de Actions fija VE_RUNNER=actions (orden
  // 2026-12-17). Cualquier otro valor sale SIN descargar
  // (código 0, no-op) antes de pedir WORKER_URL/ADMIN_KEY. Ojo: la IP
  // de Actions puede dar bot-check de YouTube (verificado 2026-12-10);
  // el circuito libera esos ítems sin gastar intentos.
  if (process.env.VE_RUNNER !== 'vm' && process.env.VE_RUNNER !== 'actions') {
    console.log(`VE_RUNNER no es «vm» ni «actions» (vale ${JSON.stringify(process.env.VE_RUNNER || '')}): salgo sin descargar.`);
    return 0;
  }
  if (!process.env.WORKER_URL || !process.env.ADMIN_KEY) {
    console.error('Faltan WORKER_URL y ADMIN_KEY.');
    return 2;
  }
  const inicioCorrida = Date.now();
  const cola = await leerColaCompleta();
  if (cola.status !== 200) { console.error('No se pudo leer la cola:', cola.status, cola.texto.slice(0, 200)); return 1; }
  // P1-1 (cableado): limpieza de lápidas viejas (POST /api/limpieza, la crea
  // el Worker). Best-effort: si falla (no-200 o red), aviso y se sigue con
  // las descargas; nunca hace fallar la corrida.
  try {
    const limp = await worker('/api/limpieza', { method: 'POST' });
    if (limp.status === 200) {
      const d = limp.datos || {};
      console.log(`Limpieza de lápidas: revisadas=${d.revisadas ?? '?'} borradas=${d.borradas ?? '?'} sinFecha=${d.sinFecha ?? '?'} ttlDias=${d.ttlDias ?? '?'}`);
    } else {
      console.warn(`Aviso: la limpieza de lápidas falló (${limp.status}), se sigue con las descargas.`);
    }
  } catch (e) {
    console.warn('Aviso: la limpieza de lápidas falló (red), se sigue con las descargas:', e.message);
  }
  const ahora = Date.now();
  // Cookies de YouTube: se calculan una vez por corrida y se pasan a cada
  // descarga. Si no hay archivo (secreto ausente o vacío), se corre sin
  // cookies y se registra así, sin fallar la corrida.
  const cookies = await argsCookies();
  console.log(cookies.length ? 'Cookies de YouTube: en uso.' : 'Cookies de YouTube: ausentes o vacías; se descarga sin cookies.');
  // Además de los pendientes, se retoman los colgados (ver esColgado) y los
  // errores con menos de VE_ERROR_MAX_RUNS corridas fallidas (ver
  // esReintentableError): sin esto, un video en error no se descargaba nunca.
  const enCola = cola.datos.cola || [];
  // H2: los cursos no se descargan ni se marcan en error; si uno
  // apareciera en la cola se salta con aviso (queda como está).
  const cursosEnCola = enCola.filter((c) => esEntradaCurso(c));
  if (cursosEnCola.length) console.warn(`Aviso: ${cursosEnCola.length} curso(s) en la cola se saltan sin descargar: ${cursosEnCola.map((c) => c.id).join(', ')}`);
  // Prioridad alta primero (historias IG: caducan en 24 h); el resto
  // conserva el orden de la cola (pendiente más antiguo primero).
  const porPrioridad = (a, b) => (b.prioridad === 'alta') - (a.prioridad === 'alta');
  const pendientes = enCola.filter((c) => !esEntradaCurso(c) && (c.estado === 'pendiente' || esColgado(c, ahora) || esReintentableError(c)) && (!solo || c.id === solo))
    .sort(porPrioridad);
  const colgados = pendientes.filter((c) => c.estado === 'descargando').length;
  const reintentos = pendientes.filter((c) => c.estado === 'error').length;
  console.log(`Pendientes: ${pendientes.length}${colgados ? ` (${colgados} colgados retomados)` : ''}${reintentos ? ` (${reintentos} errores reintentados)` : ''}${solo ? ` (solo ${solo})` : ''}`);
  const dir = await fs.mkdtemp(join(tmpdir(), 'videos-estudio-'));
  let fallos = 0;
  // --- Bloques con circuito (2026-12-14) ---
  // procesadosIds: dedupe de la corrida (un ítem intentado no se vuelve
  // a tomar en el siguiente bloque aunque siga pendiente liberado).
  const procesadosIds = new Set();
  const circuito = { exitos: 0, fallosCircuito: 0, abierto: false, sonda: Math.min(9, pendientes.length) };
  let contadorDir = 0;
  // Un ítem lo baja un solo corredor. La VM y Actions leen la cola cada uno
  // por su lado: sin apartar el ítem al empezar, los dos bajaban lo mismo.
  // El Worker lo decide de forma atómica: 409 si lo tiene otra corrida viva;
  // 404/410 si se borró mientras esperaba su turno. Con un Worker viejo o sin
  // respuesta se sigue como antes.
  const corrida = `${process.env.VE_RUNNER}-${Date.now().toString(36)}-${process.pid}`;
  const apartar = async (item) => {
    try {
      const r = await worker(`/api/videos/${item.id}/progreso`, { method: 'POST', body: { porcentaje: 0, tomar: corrida } });
      if (![404, 409, 410].includes(r.status)) return true;
      console.log(`  se salta ${item.id}: ${r.datos?.error || r.status}`);
      if (r.status === 410) await borrarSubidasDe(item.id, local); // lo que subió su primer intento
      return false;
    } catch (e) { console.warn(`Aviso: no se pudo apartar ${item.id}:`, String(e?.message || e).slice(0, 120)); return true; }
  };
  let colaRestante = pendientes.length;
  const liberarItem = async (item, motivo) => {
    // Vuelve a pendiente SIN gastar intentos (POST /progreso {liberar}).
    await esperarReportes(item.id);
    try {
      const r = await worker(`/api/videos/${item.id}/progreso`, { method: 'POST', body: { liberar: true } });
      if (r.status === 410) await borrarSubidasDe(item.id, local);
      if (r.status !== 200) console.warn(`Aviso: no se pudo liberar ${item.id} (${r.status}); queda como estaba.`);
    } catch (e) { console.warn(`Aviso: no se pudo liberar ${item.id}:`, String(e?.message || e).slice(0, 120)); }
    console.log(`  liberado sin gastar intentos (${motivo}): ${item.id}`);
  };
  const marcarError = async (item, error, intentos) => {
    fallos++;
    const motivo = `Tras ${intentos} intento${intentos === 1 ? '' : 's'}: ${error.message}`.slice(0, 200);
    console.error('  error:', motivo);
    await esperarReportes(item.id);
    // Un fallo de red aquí tumbaba la corrida entera, con las otras descargas
    // en vuelo. El ítem se queda como estaba y se retoma a los 40 min.
    try {
      const r = await worker(`/api/videos/${item.id}/error`, { method: 'POST', body: { motivo } });
      // Borrado a media descarga: lo que ya se había subido no tiene dueño.
      if (r.status === 410) await borrarSubidasDe(item.id, local);
      else if (r.status !== 200) console.warn(`Aviso: no se pudo marcar ${item.id} en error (${r.status}).`);
    } catch (e) { console.warn(`Aviso: no se pudo marcar ${item.id} en error:`, String(e?.message || e).slice(0, 120)); }
  };
  // Un intento de un ítem. Devuelve 'listo' | 'diferir' | 'final' |
  // 'liberado'. El reintento de bloque (esReintento) es el último: su
  // fallo transitorio sí va a /error, como antes (intentos+1 por
  // corrida fallida; la semántica de intentos no cambia).
  const intentarItem = async (item, esReintento) => {
    if (!(await apartar(item))) return 'ajeno';
    const dirItem = join(dir, `item-${contadorDir++}`);
    try {
      await fs.mkdir(dirItem, { recursive: true });
      console.log(`— ${item.id} [${item.origen || origenDeId(item.id)}] ${item.url} [${normalizarCalidad(item.calidad)}]${esReintento ? ' (reintento de bloque)' : ''}`);
      const esSpotify = item.origen === 'spotify' || String(item.id || '').startsWith('sp:');
      const esSetSoundcloud = item.serie === true && (item.origen === 'soundcloud' || String(item.id || '').startsWith('sc:'));
      const esAlbumBandcamp = item.serie === true && (item.origen === 'bandcamp' || String(item.id || '').startsWith('bc:'));
      const esHistorias = item.serie === true && String(item.id || '').startsWith('igs:');
      const r = esSpotify
        ? await procesarSpotify(item, { dir: dirItem, local })
        : esSetSoundcloud
          ? await procesarSerieSoundcloud(item, { dir: dirItem, local })
          : esAlbumBandcamp
            ? await procesarAlbumBandcamp(item, { dir: dirItem, local })
            : esHistorias
              ? await procesarHistoriasInstagram(item, { dir: dirItem, local })
              : await descargarUno({ id: item.id, url: item.url, origen: item.origen, dir: dirItem, local, cookiesArgs: cookies, calidad: item.calidad, partesPrevias: item.partes, soloAudio: item.soloAudio === true });
      if (r && r.listaExpandida) {
        circuito.exitos++;
        console.log(`  lista expandida: ${r.hechas}/${r.total} pistas listas (${r.saltadas} saltadas).`);
        return 'listo';
      }
      await esperarReportes(item.id);
      const listo = await postListo(item.id, r);
      if (listo.status !== 200) {
        console.error(`  listo rechazado (${listo.status}):`, listo.texto.slice(0, 200));
        if ((await limpiarRechazado(item.id, r, listo, local)) && listo.status !== 410) {
          // Las partes ya no están en R2: si siguen anotadas, la siguiente
          // corrida las «reutiliza» y /listo las rechaza otra vez, sin fin.
          await reportarProgreso(item.id, 0, []);
          await marcarError(item, new Error(listo.datos?.error || `El Worker rechazó el video (${listo.status}).`), esReintento ? 2 : 1);
        } else fallos++;
        return 'final';
      }
      circuito.exitos++;
      console.log(`  listo: ${r.titulo} (${r.duracionSeg} s, ${(r.tamano / 1048576).toFixed(1)} MB${r.soloAudio ? ', solo audio' : ''}${r.partes && r.partes.length > 1 ? `, ${r.partes.length} partes` : ''})`);
      return 'listo';
    } catch (e) {
      console.error(`  intento${esReintento ? ' de bloque' : ''} falló: ${item.id}:`, e.message);
      if (esBotCheck(e.message)) {
        circuito.fallosCircuito++;
        if (circuitoAbierto(circuito) && !circuito.abierto) {
          circuito.abierto = true;
          console.log(`Circuito abierto: ${circuito.fallosCircuito} timeout/bot-check en la sonda sin ningún éxito. Pauso sin quemar la cola; el siguiente tick reintenta.`);
        }
        await liberarItem(item, 'bot-check');
        return 'liberado';
      }
      if (esTimeoutInfo(e.message) || esSinEspacio(e.message)) {
        circuito.fallosCircuito++;
        if (circuitoAbierto(circuito) && !circuito.abierto) {
          circuito.abierto = true;
          console.log(`Circuito abierto: ${circuito.fallosCircuito} timeout/bot-check en la sonda sin ningún éxito. Pauso sin quemar la cola; el siguiente tick reintenta.`);
        }
        if (circuito.abierto) { await liberarItem(item, 'timeout o disco lleno con circuito abierto'); return 'liberado'; }
        if (!esReintento) return 'diferir';
        await marcarError(item, e, 2);
        return 'final';
      }
      if (esDeterminista(e.message)) { await marcarError(item, e, esReintento ? 2 : 1); return 'final'; }
      if (!esReintento) return 'diferir'; // transitorio: al final del bloque, sin dormir en el hueco
      await marcarError(item, e, 2);
      return 'final';
    } finally {
      await fs.rm(dirItem, { recursive: true, force: true }).catch(() => {});
    }
  };
  let pendientesActuales = pendientes;
  let numBloque = 0;
  while (pendientesActuales.length && !circuito.abierto) {
    numBloque++;
    const bloque = solo ? pendientesActuales.slice(0, 1) : pendientesActuales.slice(0, tamanoBloque());
    const paralelo = solo ? 1 : paraleloParaBloque(bloque);
    console.log(`Bloque ${numBloque}: ${bloque.length} ítem(s), ${paralelo} en vuelo (cola al abrir: ${pendientesActuales.length}).`);
    const diferidos = [];
    let arrancados = 0;
    await procesarEnParalelo(bloque, paralelo, async (item) => {
      arrancados++;
      procesadosIds.add(item.id);
      const salida = await intentarItem(item, false);
      if (salida === 'diferir') diferidos.push(item);
    }, (item) => !circuito.abierto && (solo || cabeEnPresupuesto(item, Date.now() - inicioCorrida)));
    if (!arrancados) {
      console.log('Sin presupuesto del watchdog para arrancar más ítems: quedan pendientes para la siguiente corrida.');
      colaRestante = pendientesActuales.length;
      break;
    }
    // Cierre del bloque: UN recuento/dedupe de la cola (no por ítem).
    // Sirve para refrescar las partes de los diferidos (reanudación),
    // contar lo que queda y armar el siguiente bloque sin duplicados.
    let siguientes = [];
    if (!solo) {
      try {
        const fresca = await leerColaCompleta();
        // Un 500 no es una cola vacía: así la corrida terminaba aquí.
        if (fresca.status !== 200) throw new Error(`la cola respondió ${fresca.status}`);
        const entradas = fresca.datos?.cola || [];
        const porId = new Map();
        for (const c of entradas) if (!porId.has(c.id)) porId.set(c.id, c);
        for (const d of diferidos) {
          const entrada = porId.get(d.id);
          if (entrada && Array.isArray(entrada.partes)) d.partes = entrada.partes;
        }
        const ahoraCierre = Date.now();
        siguientes = [...porId.values()].filter((c) => !esEntradaCurso(c)
          && !procesadosIds.has(c.id)
          && (c.estado === 'pendiente' || esColgado(c, ahoraCierre) || esReintentableError(c))).sort(porPrioridad);
        const conteo = {};
        for (const c of porId.values()) conteo[c.estado] = (conteo[c.estado] || 0) + 1;
        console.log(`Recuento cierre bloque ${numBloque}: ${JSON.stringify(conteo)}; siguientes sin procesar: ${siguientes.length}; diferidos: ${diferidos.length}.`);
      } catch (e) {
        console.warn('Aviso: recuento de cierre falló; sigo con lo que quedaba del bloque:', String(e?.message || e).slice(0, 120));
        siguientes = pendientesActuales.slice(bloque.length).filter((c) => !procesadosIds.has(c.id));
      }
    }
    // Reintento único de los diferidos, al final del bloque. Con el
    // circuito abierto no se reintenta: se liberan sin gastar intentos.
    if (diferidos.length && circuito.abierto) {
      for (const d of diferidos) await liberarItem(d, 'circuito abierto');
    } else if (diferidos.length) {
      console.log(`Reintento de bloque: ${diferidos.length} diferido(s).`);
      const intentados = new Set();
      await procesarEnParalelo(diferidos, paraleloParaBloque(diferidos), async (item) => {
        intentados.add(item.id);
        await intentarItem(item, true);
      }, (item) => !circuito.abierto && cabeEnPresupuesto(item, Date.now() - inicioCorrida));
      // Los que no alcanzaron su reintento vuelven a pendiente: si no, se
      // quedaban 40 min en «Descargando» sin que nadie los bajara.
      for (const d of diferidos) if (!intentados.has(d.id)) await liberarItem(d, 'sin tiempo para el reintento');
    }
    colaRestante = siguientes.length;
    pendientesActuales = siguientes;
    if (solo) break;
  }
  if (circuito.abierto) {
    console.log(`Corrida pausada por circuito (timeout/bot-check): éxitos=${circuito.exitos}, fallos de circuito=${circuito.fallosCircuito}. La cola no se quemó: los ítems quedaron pendientes sin gastar intentos.`);
  }
  // Backfills fuera del camino (2026-12-14): si la cola restante pasa de
  // un bloque o el circuito pausó la corrida, narración/backfills/
  // momentos esperan: las descargas mandan y cada backfill además leía
  // /api/lista entera. Cuando sí corren, comparten UNA lectura de lista.
  const saltarBackfills = circuito.abierto || colaRestante > tamanoBloque();
  if (saltarBackfills && !solo) {
    console.log(`Backfills saltados esta corrida (cola restante ${colaRestante}, circuito ${circuito.abierto ? 'abierto' : 'cerrado'}): las descargas mandan.`);
  }
  let listaCompartida = null;
  const obtenerListaCompartida = async () => {
    if (!listaCompartida) {
      try { listaCompartida = await worker('/api/lista'); }
      catch { listaCompartida = { status: 0, datos: null }; }
    }
    return listaCompartida;
  };
  // Guardar voz (2026-12-11): UNA voz pendiente por tick, tras la cola y
  // ANTES de los backfills (y de enlaces/momentos): es corta (≤2 min) y
  // el dueño la espera en Voces. Con --solo no se hace. Best-effort: un
  // fallo queda en error con su motivo y se reintenta desde Voces.
  if (!solo && Date.now() - inicioCorrida < 30 * 60 * 1000) {
    try { await procesarUnaVoz({ local }); } catch (e) { console.warn('Aviso: la voz pendiente falló:', String(e?.message || e).slice(0, 120)); }
  }
  // Clonación (2026-12-11): UNA narración por tick, tras la voz y antes
  // de los backfills. En CPU tarda minutos; si la corrida ya va cargada
  // se espera al siguiente tick (el vigía arranca por narraciones > 0).
  if (!solo && !saltarBackfills && Date.now() - inicioCorrida < 20 * 60 * 1000) {
    try { await procesarUnaNarracion({ local }); } catch (e) { console.warn('Aviso: la narración pendiente falló:', String(e?.message || e).slice(0, 120)); }
  }
  // Backfill de audio (lote 2026-12-10): videos ya listos sin audio. Solo
  // si la corrida no se comió el presupuesto (30 min): los pendientes
  // mandan y el backfill es lo último. Con --solo no se hace (esa corrida
  // es de un solo video, para pruebas). Best-effort: un fallo aquí no
  // hace fallar la corrida (el backfill reintenta en la siguiente).
  if (!solo && !saltarBackfills && Date.now() - inicioCorrida < 30 * 60 * 1000) {
    try { await backfillAudio({ local, inicioCorrida, listaPrevia: await obtenerListaCompartida() }); } catch (e) { console.warn('Aviso: el backfill de audio falló:', String(e?.message || e).slice(0, 120)); }
  }
  // Subtítulos (lote 2026-12-11): UNA parte por corrida, DESPUÉS del
  // backfill de audio (transcribe desde el mp3 ya extraído) y si la
  // estimación cabe en el presupuesto. Con --solo no se hace.
  // Best-effort: un fallo se registra y no hace fallar la corrida.
  if (!solo && !saltarBackfills && Date.now() - inicioCorrida < 30 * 60 * 1000) {
    try { await backfillSubtitulos({ local, inicioCorrida, listaPrevia: await obtenerListaCompartida() }); } catch (e) { console.warn('Aviso: el backfill de subtítulos falló:', String(e?.message || e).slice(0, 120)); }
  }
  // Enlaces promocionados (lote 2026-12-11): UN video por corrida,
  // DESPUÉS del backfill de subtítulos (la voz cuelga de esa pasada) y
  // si la estimación cabe. Con --solo no se hace. Best-effort.
  if (!solo && !saltarBackfills && Date.now() - inicioCorrida < 30 * 60 * 1000) {
    try { await backfillEnlaces({ local, inicioCorrida, listaPrevia: await obtenerListaCompartida() }); } catch (e) { console.warn('Aviso: el backfill de enlaces falló:', String(e?.message || e).slice(0, 120)); }
  }
  // Momentos (lote mejoras 2026-12-11): UN momento pendiente por tick, el
  // más viejo, DESPUÉS de los pendientes y del backfill, si queda
  // presupuesto de los 30 min. Los momentos nunca retrasan un video en
  // cola: las descargas mandan. Con --solo no se hace. Best-effort: un
  // fallo aquí no hace fallar la corrida (el momento queda en error con
  // su motivo y Reintentar lo vuelve a pendiente).
  if (!solo && !saltarBackfills && Date.now() - inicioCorrida < 30 * 60 * 1000) {
    try { await procesarUnMomento({ local }); } catch (e) { console.warn('Aviso: el momento pendiente falló:', String(e?.message || e).slice(0, 120)); }
  }
  await fs.rm(dir, { recursive: true, force: true });
  return fallos ? 1 : 0;
}

if (import.meta.url === `file://${process.argv[1]}`) process.exit(await main());
