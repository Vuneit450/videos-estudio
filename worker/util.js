// Utilidades puras de Videos para estudiar (sin dependencias del Worker).
// Las importan worker/index.js y las suites de pruebas; index.js solo
// exporta el `default` (Miniflare rechaza otros exports de nivel superior
// que no sean handlers).
// Topes (decisión 2026-12-10 12:56, sube el límite): duración
// máxima 240 min (4 h) y tamaño máximo 4 GB por video. Antes 60 min /
// 500 MB; el video UXSxWVajMBg dura 225 min y a 720p pesa 1.093.415.377 B
// (1,09 GB: vídeo 875,6 MB + audio 217,8 MB, medido con yt-dlp en solo
// lectura 2026-12-10): el tope de 4 GB lo cubre con margen ×3,9, y un
// video de 240 min a 720p con bitrate alto (~2×) también cabe. Los dos
// topes se miden del archivo real, no del metadato.
export const MAX_DURACION_SEG = 240 * 60; // 240 min (4 h)
export const MAX_BYTES = 4 * 1024 * 1024 * 1024; // 4 GB
// Tope por PARTE (lote partes 2026-12-10): wrangler solo sube archivos de
// hasta 300 MiB («Wrangler only supports uploading files up to 300 MiB in
// size», wrangler 3.114.0, también en v4 — verificado en el lote
// cola/carpetas). Ningún video de más de ~300 MB puede quedar listo en una
// sola subida: los videos grandes se parten en bloques de hasta 1 h, cada
// uno por debajo de este tope (ver planPartes). El tope de 4 GB sigue
// siendo el del video COMPLETO (suma de sus partes).
export const MAX_PARTE_BYTES = 300 * 1024 * 1024; // 300 MiB
// Duración máxima de una parte (1 h) y mínima de un segmento al re-partir
// (30 s): por debajo de 30 s no se parte más — una parte así que siga sin
// caber es un error determinista (ver descargar-cola.mjs).
export const MAX_PARTE_SEG = 3600; // 1 h
export const MIN_SEGMENTO_SEG = 30;
export const CACHE_NOMBRE = 'videos-estudio-offline-v1';

// Calidad de descarga (lote 2026-12-10; 1080p explícito 2026-12-14):
// 360p / 480p / 720p / 1080p / mejor.
// Por defecto 720p, que significa lo actual: mejor formato ≤720p. El valor
// se guarda por video (campo `calidad` de la cola y del índice) y el
// descargador lo respeta al elegir el formato de yt-dlp.
export const CALIDADES = ['360p', '480p', '720p', '1080p', 'mejor'];
export const CALIDAD_DEFECTO = '720p';
export function normalizarCalidad(v) {
  return CALIDADES.includes(v) ? v : CALIDAD_DEFECTO;
}
// Selector -f de yt-dlp según la calidad: altura máxima, o el mejor
// disponible sin tope de altura ('mejor'). `origen` es 'youtube' (defecto),
// 'instagram' o 'facebook' (lote 2026-12-10): los reels son verticales y el filtro
// por altura solo NO sirve — un reel 720x1280 tiene height=1280, así que
// `bv*[height<=720]` no casa con nada («Requested format is not
// available», verificado 2026-12-10 en 3 reels). Por eso el tope IG prueba
// las dos dimensiones (height y luego width) y prefiere el progresivo
// (ids numéricos 0–3: el mismo mp4 720x1280 h264 + aac cuando el reel
// tiene audio; yt-dlp no declara su códec ni su altura, así que no se
// puede filtrar por altura y se pide por id, 1/2/3/0). Los progresivos
// son byte-idénticos entre sí en cada reel (verificado: -f 0/1/2/3 dan el
// mismo archivo). 720p (defecto): progresivo primero (un solo archivo, sin
// merge), luego DASH ≤720 con audio, luego el mejor merge. 360p/480p:
// DASH con tope primero (el tope sí aplica ahí) y progresivo de reserva
// (es 720, mejor que fallar). 'mejor': el mejor DASH con audio (1080
// cuando existe), luego progresivo. Un reel sin audio (p. ej. DgvENhohMuK,
// sin formato de audio en la lista) cae solo al progresivo, que tampoco
// lleva audio: el vídeo queda sin sonido porque no hay audio que bajar.
// Facebook (lote 2026-12-10) usa la misma rama que Instagram: los reels
// de Facebook también son verticales (el de prueba 2128025731369328 es
// 720x900 DASH + audio m4a aparte; height=900, width=720) y los
// progresivos 'sd'/'hd' no declaran altura, así que el tope prueba height
// y luego width y cae al mejor merge. Sin ids progresivos 0–3: Facebook
// no los tiene, el progresivo se pide como 'b' al final de la cadena.
export function formatoYtDlp(calidad, origen = 'youtube') {
  const c = normalizarCalidad(calidad);
  if (origen === 'instagram') {
    if (c === 'mejor') return 'bv*+ba/1/2/3/0/b';
    // 1080p explícito (2026-12-14): en vertical 1080p es 1080x1920, así
    // que el tope manda por width primero (height<=1080 elegiría
    // 608x1080); el progresivo 720 queda de reserva, como en 360/480.
    if (c === '1080p') return 'bv*[width<=1080]+ba/bv*[height<=1080]+ba/1/2/3/0/bv*+ba/b';
    if (c === '360p') return 'bv*[height<=360]+ba/bv*[width<=360]+ba/1/2/3/0/bv*+ba/b';
    if (c === '480p') return 'bv*[height<=480]+ba/bv*[width<=480]+ba/1/2/3/0/bv*+ba/b';
    return '1/2/3/0/bv*[height<=720]+ba/bv*[width<=720]+ba/bv*+ba/b';
  }
  if (origen === 'facebook') {
    if (c === 'mejor') return 'bv*+ba/b';
    if (c === '1080p') return 'bv*[width<=1080]+ba/bv*[height<=1080]+ba/bv*+ba/b';
    if (c === '360p') return 'bv*[height<=360]+ba/bv*[width<=360]+ba/bv*+ba/b';
    if (c === '480p') return 'bv*[height<=480]+ba/bv*[width<=480]+ba/bv*+ba/b';
    return 'bv*[height<=720]+ba/bv*[width<=720]+ba/bv*+ba/b';
  }
  // TikTok (lote fuentes 2026-12-12): vertical como IG/FB (720x1280 tiene
  // height=1280: el tope va por width). Los formatos son progresivos con
  // audio; el id `download` lleva marca de agua y se excluye siempre, y
  // se prefiere h264 (el bytevc1/h265 no lo reproduce Safari/iPhone).
  // Verificado 2026-12-12 con @nasa/video/7705574810113314061: el
  // selector 720p elige h264_720p_1203000-1 (720x1280, sin marca).
  if (origen === 'tiktok') {
    if (c === 'mejor') return 'b[vcodec^=h264][format_id!*=download]/b[format_id!*=download]/bv*+ba/b';
    const ancho = Number(c.slice(0, -1));
    return `b[vcodec^=h264][width<=${ancho}][format_id!*=download]/b[width<=${ancho}][format_id!*=download]/bv*[width<=${ancho}]+ba/b[vcodec^=h264][format_id!*=download]/b[format_id!*=download]/b`;
  }
  // X / Reddit (lote fuentes 2026-12-12): progresivos mp4, a menudo
  // verticales; tope por height y luego width, h264 preferente (Safari)
  // y caída al mejor merge y al progresivo a secas.
  if (origen === 'x' || origen === 'reddit') {
    if (c === 'mejor') return 'b[vcodec^=h264]/bv*+ba/b';
    const tope = Number(c.slice(0, -1));
    return `b[vcodec^=h264][height<=${tope}]/b[vcodec^=h264][width<=${tope}]/bv*[height<=${tope}]+ba/bv*[width<=${tope}]+ba/bv*+ba/b`;
  }
  // YouTube (streaming 2026-12-15): H.264 (avc1) + AAC (mp4a)
  // preferidos. El selector de siempre elegía AV1+Opus: moov pesado
  // (0,6–1,3 MB en los 4 videos existentes) y decodificación cara en
  // iPhone/Safari, que además no reproduce Opus en mp4. Cadena de
  // caída: avc1+mp4a → avc1+mejor audio → mejor video+mp4a → mejor
  // merge → progresivo; si un video no tiene H.264, baja igual.
  if (origen === 'youtube') {
    if (c === 'mejor')
      return 'bv*[vcodec^=avc1]+ba[acodec^=mp4a]/bv*[vcodec^=avc1]+ba/bv*+ba[acodec^=mp4a]/bv*+ba/b';
    const altura = Number(c.slice(0, -1));
    return `bv*[height<=${altura}][vcodec^=avc1]+ba[acodec^=mp4a]/bv*[height<=${altura}][vcodec^=avc1]+ba/bv*[height<=${altura}]+ba[acodec^=mp4a]/bv*[height<=${altura}]+ba/b[height<=${altura}]`;
  }
  if (c === 'mejor') return 'bv*+ba/b';
  const altura = Number(c.slice(0, -1));
  // Resto de fuentes (Vimeo, Dailymotion, Archive.org, TED, Twitch,
  // Khan, Coursera, edX, TED-Ed): caída genérica bv*+ba/b —
  // Archive.org declara los códecs como desconocidos y TED sirve HLS
  // 480p+audio: sin el /b final el selector puede no casar con nada
  // («Requested format is not available»).
  return `bv*[height<=${altura}]+ba/b[height<=${altura}]/bv*+ba/b`;
}
// Selector -f de yt-dlp para SOLO AUDIO (lote audio 2026-12-10): mejor
// pista de solo audio; en Instagram cae al progresivo (que lleva audio)
// si no hay pista de solo audio — yt-dlp --extract-audio la convierte
// a mp3 y borra el original. La duración y el tamaño se miden del mp3
// real, como el mp4 (el metadato de IG no trae ninguno de los dos).
export function formatoAudioYtDlp(origen = 'youtube') {
  if (origen === 'instagram') return 'ba/1/2/3/0/b';
  // TikTok solo-audio (2026-12-14): sin pista ba, el progresivo de
  // reserva NO puede ser el formato `download` (lleva marca de agua);
  // mismo criterio que el selector de vídeo. El /b final es último
  // recurso para no fallar si solo existiera ese formato.
  if (origen === 'tiktok') return 'ba/b[format_id!*=download]/b';
  // Bandcamp (2026-12-14): el streaming público es mp3-128 completo;
  // una pista con descarga gratis expone además FLAC (~41 MB) y ba/b
  // elegiría el FLAC. Se pide mp3-128 explícito.
  if (origen === 'bandcamp') return 'mp3-128/ba/b';
  return 'ba/b';
}

// Carpeta de un video (lote cola-carpetas 2026-12-10): metadato en la
// entrada de cola (cola/<id>.json) y en el índice; NO reestructura R2.
// La carpeta por defecto es 'General' (los videos sin carpeta van ahí).
// normalizarCarpeta devuelve el nombre limpio o null si no es válido
// (vacío, >40 caracteres, con / o \ o caracteres de control): el llamador
// decide si cae al defecto (al encolar) o rechaza con 400 (crear carpeta).
export const CARPETA_DEFECTO = 'General';
export const CARPETA_MAX = 40;
export function normalizarCarpeta(v) {
  if (typeof v !== 'string') return null;
  const n = v.trim().replace(/\s+/g, ' ');
  if (!n || n.length > CARPETA_MAX) return null;
  if (/[/\\]/.test(n) || /[\u0000-\u001f\u007f]/.test(n)) return null;
  return n;
}
export function carpetaODefecto(v) {
  return normalizarCarpeta(v) || CARPETA_DEFECTO;
}
// Carpeta automática por origen (lote 2026-12-10): al pegar un enlace sin
// elegir carpeta, el video va a la carpeta de su red; el selector manual
// sigue siendo el override (si el usuario elige otra, manda su elección).
// Los nombres son los de la red con mayúscula inicial, como los vería el
// usuario en el filtro. Un origen desconocido cae a 'General'.
export const CARPETA_POR_ORIGEN = { youtube: 'YouTube', instagram: 'Instagram', facebook: 'Facebook', spotify: 'Spotify', tiktok: 'TikTok', vimeo: 'Vimeo', dailymotion: 'Dailymotion', archive: 'Archive.org', ted: 'TED', x: 'X', reddit: 'Reddit', twitch: 'Twitch', soundcloud: 'SoundCloud', bandcamp: 'Bandcamp', khan: 'Cursos', coursera: 'Cursos', edx: 'Cursos', curso: 'Cursos' };
export function carpetaPorOrigen(origen) {
  return CARPETA_POR_ORIGEN[origen] || CARPETA_DEFECTO;
}
// Caja «Cursos» (lote fuentes 2026-12-12, decisión de diseño): carpeta
// separada para lo de curso — Khan Academy, TED-Ed, Coursera, edX,
// listas de YouTube, showcases de Vimeo y colecciones-curso de
// Archive.org — aunque su origen sea otra red. `v` es lo que devuelve
// extraerVideo ({origen, curso}); el override manual sigue mandando
// sobre esta automática.
export const CARPETA_CURSOS = 'Cursos';
export function carpetaParaVideo(v) {
  if (v && v.curso) return CARPETA_CURSOS;
  // Historias IG (2026-12-14): la carpeta no admite «/» (normalizarCarpeta),
  // así que el equivalente de Instagram/Historias/<usuario> es
  // «Historias · <usuario>» (recortado a 40) o «Historias» (highlight).
  if (v && v.historia) return v.usuario ? `Historias · ${v.usuario}`.slice(0, CARPETA_MAX) : 'Historias';
  return carpetaPorOrigen(v?.origen);
}
// Orígenes que solo traen audio (forzado, como Spotify): SoundCloud y
// Bandcamp (2026-12-14).
export function esSoloAudioForzado(origen) {
  return origen === 'spotify' || origen === 'soundcloud' || origen === 'bandcamp';
}

export function extraerIdYoutube(url) {
  if (typeof url !== 'string') return null;
  let u;
  try { u = new URL(url.trim()); } catch { return null; }
  const host = u.hostname.replace(/^www\./, '').replace(/^m\./, '');
  if (host === 'youtu.be') {
    const id = u.pathname.split('/').filter(Boolean)[0];
    return /^[A-Za-z0-9_-]{11}$/.test(id || '') ? id : null;
  }
  if (host === 'youtube.com' || host === 'music.youtube.com' || host === 'youtube-nocookie.com') {
    if (u.pathname.replace(/\/$/, '') === '/watch') {
      const id = u.searchParams.get('v');
      return /^[A-Za-z0-9_-]{11}$/.test(id || '') ? id : null;
    }
    // El id completo: sin el cierre, un id mal copiado (12 caracteres) se
    // recortaba y apuntaba a OTRO video.
    const m = /^\/(shorts|embed|live|v)\/([A-Za-z0-9_-]{11})(?:\/|$)/.exec(u.pathname);
    if (m) return m[2];
  }
  return null;
}

// --- Instagram (lote 2026-12-10) -------------------------------------------
// NAMESPACING DE IDS (decisión de diseño, ver INFORME.md del lote): la
// clave de almacenamiento (`id`) es el id desnudo de YouTube (11
// caracteres, sin prefijo: legado, no se migra nada de lo que ya está en
// R2) o `ig:<shortcode>` para Instagram. El `:` no existe en un id de
// YouTube, así que un shortcode IG nunca puede colisionar con un id YT
// aunque el texto coincida (p. ej. el shortcode DTP9vJyDhxY y un id YT
// idéntico viven como `ig:DTP9vJyDhxY` y `DTP9vJyDhxY`). El campo `origen`
// ('youtube' | 'instagram') se guarda además en la cola y en el índice;
// cuando falta (entradas viejas) se deriva del prefijo con origenDeId.
// Las rutas del Worker aceptan `(?:ig:)?[A-Za-z0-9_-]{1,64}`: el shortcode
// suele medir 11 pero hay de 50 (sonda: el /p/ de @vuneit mide 50).
// Prefijo de id → origen (lote fuentes 2026-12-12). `pl:` es una lista
// de YouTube (curso): su origen sigue siendo youtube. Las rutas del
// Worker y la caché del cliente aceptan estos prefijos + 1–64
// [A-Za-z0-9_-]: mantener esta tabla y aquellas regex en sincronía.
export const ORIGEN_POR_PREFIJO = { 'igs:': 'instagram', 'bc:': 'bandcamp', 'ig:': 'instagram', 'fb:': 'facebook', 'sp:': 'spotify', 'tt:': 'tiktok', 'vm:': 'vimeo', 'dm:': 'dailymotion', 'ar:': 'archive', 'ted:': 'ted', 'x:': 'x', 'rd:': 'reddit', 'tw:': 'twitch', 'sc:': 'soundcloud', 'ka:': 'khan', 'co:': 'coursera', 'ex:': 'edx', 'pl:': 'youtube', 'cu:': 'curso' };
export function origenDeId(id) {
  if (typeof id !== 'string') return 'youtube';
  for (const [prefijo, origen] of Object.entries(ORIGEN_POR_PREFIJO))
    if (id.startsWith(prefijo)) return origen;
  return 'youtube';
}
// Parsea un enlace de Instagram: {code, forma} o null. Formas: /reel/,
// /p/ (vídeo o carrusel; de un carrusel solo se bajan los ítems de vídeo)
// y /tv/ (legacy). instagr.am solo usa /p/ — /reel/ en el dominio corto
// da 404 (sonda 2026-12-10) — así que se normaliza a /p/ con el mismo
// shortcode. Los parámetros (?utm_*, igsh=) se ignoran. Las historias
// (/stories/) van aparte: parseHistoriaInstagram (2026-12-14).
const IG_FORMAS = ['reel', 'p', 'tv'];
function parseInstagram(url) {
  if (typeof url !== 'string') return null;
  let u;
  try { u = new URL(url.trim()); } catch { return null; }
  const host = u.hostname.replace(/^www\./, '').replace(/^m\./, '');
  const seg = u.pathname.split('/').filter(Boolean);
  // La web de Instagram copia /<usuario>/reel/<código>/ y /<usuario>/p/…, y
  // el visor de reels /reels/<código>/: es el mismo video que /reel/<código>/.
  if (host === 'instagram.com' && IG_FORMAS.includes(seg[1]) && seg.length >= 3 && !IG_FORMAS.includes(seg[0]) && seg[0] !== 'share' && /^[A-Za-z0-9._]{1,30}$/.test(seg[0])) seg.shift();
  if (host === 'instagram.com' && seg[0] === 'reels' && seg[1] !== 'audio') seg[0] = 'reel';
  if (seg.length < 2) return null;
  const code = seg[1];
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(code)) return null;
  if (host === 'instagram.com' && IG_FORMAS.includes(seg[0]))
    return { code, forma: seg[0] };
  if (host === 'instagr.am' && (seg[0] === 'p' || seg[0] === 'reel'))
    return { code, forma: 'p' };
  return null;
}
export function extraerIdInstagram(url) {
  const p = parseInstagram(url);
  return p ? p.code : null;
}
// Historias de Instagram (2026-12-14): /stories/<usuario>/ (contenedor
// de las historias vigentes: serie, el descargador expande cada una),
// /stories/<usuario>/<id>/ (una historia) y /stories/highlights/<id>/
// (destacada: serie). Id `igs:` — la historia suelta lleva su id de
// medio (único); el contenedor de usuario lleva hash de la canónica
// (su entrada de cola se borra al expandir, así que re-pegarlo otro día
// vuelve a traer las vigentes) y el highlight `igs:h<id>`. Necesitan
// sesión: el descargador usa las cookies IG de la VM si existen y si no
// falla claro («Falta sesión IG…»), sin reintentos en masa.
// `historia: true` + `prioridad: 'alta'` viajan a la cola: caducan en
// 24 h, así que van primero. Usuario: [A-Za-z0-9._]{1,30}.
export function parseHistoriaInstagram(url) {
  if (typeof url !== 'string') return null;
  let u;
  try { u = new URL(url.trim()); } catch { return null; }
  const host = u.hostname.replace(/^www\./, '').replace(/^m\./, '');
  if (host !== 'instagram.com') return null;
  const seg = u.pathname.split('/').filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return s; } });
  if (seg[0] !== 'stories') return null;
  if (seg[1] === 'highlights' && /^\d{5,25}$/.test(seg[2] || ''))
    return { id: 'igs:h' + seg[2], url: `https://www.instagram.com/stories/highlights/${seg[2]}/`, historia: true, serie: true, prioridad: 'alta', usuario: null };
  const usuario = seg[1] || '';
  if (!/^[A-Za-z0-9._]{1,30}$/.test(usuario) || usuario === 'highlights') return null;
  if (seg.length >= 3 && /^\d{5,25}$/.test(seg[2]))
    return { id: 'igs:' + seg[2], url: `https://www.instagram.com/stories/${usuario}/${seg[2]}/`, historia: true, prioridad: 'alta', usuario };
  if (seg.length === 2) {
    const canonica = `https://www.instagram.com/stories/${usuario}/`;
    return { id: 'igs:u' + hashEnlace(canonica), url: canonica, historia: true, serie: true, prioridad: 'alta', usuario };
  }
  return null;
}
export function esHistoriaInstagram(url) {
  if (typeof url !== 'string') return false;
  let u;
  try { u = new URL(url.trim()); } catch { return false; }
  const host = u.hostname.replace(/^www\./, '').replace(/^m\./, '');
  if (host !== 'instagram.com') return false;
  const primero = u.pathname.split('/').filter(Boolean)[0];
  return primero === 'stories' || primero === 'story';
}

// --- Facebook (lote 2026-12-10) -------------------------------------------
// NAMESPACING: igual que Instagram, la clave de almacenamiento es
// `fb:<id>` (el `:` no existe en un id de YouTube, así que nunca colisiona
// con un id YT ni con un shortcode IG). El id es el numérico del video
// (5–25 dígitos) o el código corto de fb.watch. Formas aceptadas:
// /watch/?v=<id>, /reel/<id>/, /videos/<id>/, /<usuario>/videos/<id>/ y
// fb.watch/<código>. Los enlaces a publicaciones, páginas o grupos
// (/posts/, /groups/, …) NO son videos y dan null (400 al encolar).
// La url canónica conserva la forma pegada (como Instagram con /reel/,
// /p/ y /tv/); los /<usuario>/videos/ se simplifican a /videos/<id>/.
// Los videos que piden inicio de sesión o son privados NO se detectan
// aquí (el enlace se ve igual que uno público): los detecta el
// descargador por el error de yt-dlp y los marca con el mensaje claro
// (ver esErrorLoginFacebook en descargar-cola.mjs).
function parseFacebook(url) {
  if (typeof url !== 'string') return null;
  let u;
  try { u = new URL(url.trim()); } catch { return null; }
  const host = u.hostname.replace(/^www\./, '').replace(/^m\./, '').replace(/^web\./, '');
  const seg = u.pathname.split('/').filter(Boolean);
  const esNumerico = (s) => /^\d{5,25}$/.test(s || '');
  if (host === 'fb.watch') {
    const code = seg[0];
    if (seg.length === 1 && /^[A-Za-z0-9_-]{1,64}$/.test(code || '')) return { id: code, forma: 'fbwatch' };
    return null;
  }
  if (host !== 'facebook.com') return null;
  if (seg[0] === 'watch') {
    const v = u.searchParams.get('v');
    if (esNumerico(v)) return { id: v, forma: 'watch' };
    return null;
  }
  if (seg[0] === 'reel' && seg.length >= 2 && esNumerico(seg[1])) return { id: seg[1], forma: 'reel' };
  if (seg[0] === 'videos' && seg.length >= 2 && esNumerico(seg[1])) return { id: seg[1], forma: 'videos' };
  // /<página>/videos/<id>/ y /<página>/videos/<título-o-vb.N>/<id>/.
  const deVideos = seg.length >= 3 && seg[1] === 'videos' ? seg.slice(2).reverse().find(esNumerico) : null;
  if (deVideos) return { id: deVideos, forma: 'videos' };
  if (seg[0] === 'video.php' && esNumerico(u.searchParams.get('v'))) return { id: u.searchParams.get('v'), forma: 'watch' };
  return null;
}
export function extraerIdFacebook(url) {
  const p = parseFacebook(url);
  return p ? p.id : null;
}
// Fragmentos del error de yt-dlp cuando el video de Facebook pide inicio
// de sesión o es privado (sin login no cambiará en la siguiente corrida:
// determinista). Se usa en el descargador para dar el mensaje claro en
// español en vez del inglés de yt-dlp.
export const FB_LOGIN_FRAGMENTOS = ['Login required', 'only available for registered users', 'log in to watch'];
export function esErrorLoginFacebook(texto) {
  const t = String(texto || '');
  return FB_LOGIN_FRAGMENTOS.some((f) => t.includes(f));
}
// --- Spotify (lote mejoras 2026-12-10) -------------------------------------
// Spotify no entrega audio directo: el Worker solo clasifica el enlace y
// lo fuerza a solo-audio (el descargador resuelve los metadatos por la
// API de Spotify o por oEmbed y busca el audio en YouTube; ver DISENO.md
// §5c). NAMESPACING: igual que Instagram/Facebook, la clave de
// almacenamiento es `sp:<id>` (el id de Spotify, 22 caracteres base62).
// Formas válidas: open.spotify.com/track|album|playlist|episode|show/<id>
// (con ?si=… u otros parámetros, que se ignoran; también con segmento
// /intl-xx/) y URIs spotify:track:<id> (y album/playlist/episode/show).
// Lo demás (usuario, búsqueda, artista) da null (400 al encolar).
export const SPOTIFY_TIPOS = ['track', 'album', 'playlist', 'episode', 'show'];
export function parseSpotify(url) {
  if (typeof url !== 'string') return null;
  const t = url.trim();
  const mUri = /^spotify:(track|album|playlist|episode|show):([A-Za-z0-9]{22})$/.exec(t);
  if (mUri) return { tipo: mUri[1], id: mUri[2] };
  let u;
  try { u = new URL(t); } catch { return null; }
  const host = u.hostname.replace(/^www\./, '').replace(/^m\./, '').replace(/^open\./, '');
  if (host !== 'spotify.com') return null;
  const seg = u.pathname.split('/').filter(Boolean);
  // open.spotify.com[/intl-xx]/<tipo>/<id>
  if (seg.length >= 2 && /^intl-[a-z]{2}(-[a-z]{2})?$/.test(seg[0])) seg.shift();
  if (seg[0] === 'embed') seg.shift(); // el código para insertar en una web
  if (seg.length < 2) return null;
  if (!SPOTIFY_TIPOS.includes(seg[0])) return null;
  if (!/^[A-Za-z0-9]{22}$/.test(seg[1] || '')) return null;
  return { tipo: seg[0], id: seg[1] };
}
export function extraerIdSpotify(url) {
  const p = parseSpotify(url);
  return p ? p.id : null;
}
// Normalización para el emparejamiento Spotify→YouTube (lote mejoras
// §5c): minúsculas, sin acentos, sin puntuación, sin «(official video)»
// / «lyric video» / «audio oficial» y espacios colapsados. La comparación
// de tokens y de duración la hace el descargador.
export function normalizarTextoBusqueda(texto) {
  return String(texto || '').toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\((official video|official audio|lyric video|video oficial|audio oficial)\)/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

// --- Momentos (lote mejoras 2026-12-10) ------------------------------------
// Un momento es un fragmento (inicio–fin) de un vídeo ya listo: clip mp4
// + mp3 en R2 bajo momentos/<videoId>/<rango>.* y su .json de estado.
// <rango> = <inicioSeg>-<finSeg> con 4 dígitos mínimo (p. ej. 0120-0180),
// determinista: el mismo rango no se duplica. Límites decididos (§5d):
// duración del momento 5 s – 600 s (10 min); máximo 100 momentos por
// vídeo; el momento debe caber dentro de la duración del vídeo.
export const MOMENTO_MIN_SEG = 5;
export const MOMENTO_MAX_SEG = 600;
export const MOMENTO_MAX_POR_VIDEO = 100;
export function rangoMomento(inicioSeg, finSeg) {
  return String(Math.round(inicioSeg)).padStart(4, '0') + '-' + String(Math.round(finSeg)).padStart(4, '0');
}
// Valida un momento contra la duración del vídeo. Devuelve true si vale,
// o el motivo en español si no (400). No valida duplicados ni el tope de
// 100: eso lo hace el endpoint, que lee R2.
// --- Guardar voz (2026-12-11) ---------------------------------------------
// Una muestra de voz guardada en Voces de tu biblioteca: 5–120 s. Es solo
// la muestra limpia y reutilizable como audio; NO clona ni narra texto
// nuevo (el Narrador no tiene clonación desde muestra).
export const VOZ_MIN_SEG = 5;
export const VOZ_MAX_SEG = 120;
export function validarVoz(inicioSeg, finSeg, duracionSeg) {
  const ini = Number(inicioSeg), fin = Number(finSeg), dur = Number(duracionSeg);
  if (!Number.isInteger(ini) || !Number.isInteger(fin) || ini < 0 || fin < 0)
    return 'El inicio y el fin de la voz deben ser segundos enteros (0 o más).';
  if (ini >= fin) return 'El inicio de la voz debe ser menor que el fin.';
  const duracion = fin - ini;
  if (duracion < VOZ_MIN_SEG) return `La voz debe durar al menos ${VOZ_MIN_SEG} segundos.`;
  if (duracion > VOZ_MAX_SEG) return `La voz puede durar como máximo ${VOZ_MAX_SEG} segundos (2 minutos).`;
  if (Number.isFinite(dur) && dur > 0 && fin > dur)
    return 'El fin de la voz no puede pasar de la duración del video.';
  return true;
}
// Consentimiento mínimo al guardar una voz: «Es mi voz» (propia) o «Tengo
// permiso de quien habla» (permiso), y cubre guardar la muestra Y clonarla
// para narrar texto nuevo (la UI lo dice al pedirlo; alcance
// 'guardar-y-clonar-en-voces'). Sin una de las dos no se guarda nada
// (una voz de un tercero sin permiso no entra). Acepta la cadena o un
// objeto {titular}; devuelve el objeto que se guarda en los metadatos o
// null si falta/no vale.
export function normalizarConsentimiento(c) {
  const titular = typeof c === 'string' ? c : (c && typeof c === 'object' ? c.titular : null);
  if (titular !== 'propia' && titular !== 'permiso') return null;
  return { titular, permiso: true, fecha: new Date().toISOString(), alcance: 'guardar-y-clonar-en-voces' };
}
export function nombreVozValido(nombre) {
  return typeof nombre === 'string' && nombre.trim().length > 0 && nombre.trim().length <= 120;
}
export function validarMomento(inicioSeg, finSeg, duracionSeg) {
  const ini = Number(inicioSeg), fin = Number(finSeg), dur = Number(duracionSeg);
  if (!Number.isInteger(ini) || !Number.isInteger(fin) || ini < 0 || fin < 0)
    return 'El inicio y el fin del momento deben ser segundos enteros (0 o más).';
  if (ini >= fin) return 'El inicio del momento debe ser menor que el fin.';
  const duracion = fin - ini;
  if (duracion < MOMENTO_MIN_SEG) return `El momento debe durar al menos ${MOMENTO_MIN_SEG} segundos.`;
  if (duracion > MOMENTO_MAX_SEG) return `El momento puede durar como máximo ${MOMENTO_MAX_SEG} segundos (10 minutos).`;
  if (Number.isFinite(dur) && dur > 0 && fin > dur)
    return 'El fin del momento no puede pasar de la duración del video.';
  return true;
}
// --- Fuentes nuevas + Cursos (lote 2026-12-12) -----------------------------
// el dueño: «añade más lugares… Tik Tok, documentales, cuevana etc» +
// «Añade caja de cursos», con corrección: los cursos NO se descargan,
// solo se guardan y se ven en la app (embed o abrir el origen). Cuevana
// y pirata NO; documentales libres sí (Archive.org). Nada con DRM ni
// cuentas pagadas: lo que pida login fallará en el descargador con su
// motivo, sin intentar saltarlo.
//
// Cada fuente lleva prefijo de id (ver ORIGEN_POR_PREFIJO). Cuando el
// identificador natural no cabe en [A-Za-z0-9_-]{1,64} (slug largo de
// TED, identificador de Archive con puntos, ruta de Khan/Coursera/edX,
// usuario/pista de SoundCloud) el id es el hash corto y estable de la
// URL canónica (hashEnlace) y la url guardada manda siempre: sin ella
// no se puede reconstruir el enlace (urlCanonica cae a la raíz del
// sitio, solo como último recurso).
// `curso: true` = caja Cursos (guardar/ver, nunca cola ni R2).
// `serie: true` = contenedor que el descargador expande (solo sets de
// SoundCloud; las series de curso se ven en el origen, sin expandir).
function urlDe(url) {
  if (typeof url !== 'string') return null;
  try { return new URL(url.trim()); } catch { return null; }
}
function hostDe(u) {
  return u.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '').replace(/^web\./, '');
}
function segmentos(u) {
  return u.pathname.split('/').filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return s; } });
}
// H1 (2026-12-12): los segmentos llegan DECODIFICADOS (%3F → '?', %2F →
// '/'), así que interpolarlos tal cual en la URL canónica inyectaba
// query/opciones («/r/%3F--exec%3Did» → «?--exec=id» para yt-dlp) o
// traversal («details/..%2F..%2Fx»). Toda canónica re-codifica cada
// segmento con segUrl/rutaSegura; la '@' de TikTok se conserva (en la
// ruta no es delimitador) y '.'/'..' salen como %2E para que nunca
// actúen como segmento de navegación.
function segUrl(s) {
  const t = String(s);
  if (t === '.' || t === '..') return t.replace(/\./g, '%2E');
  return encodeURIComponent(t).replace(/%40/g, '@');
}
function rutaSegura(seg) { return seg.map(segUrl).join('/'); }
const ID_OK = /^[A-Za-z0-9_-]{1,64}$/;
function idOHah(prefijo, natural, urlCanonicaTexto) {
  return prefijo + (ID_OK.test(natural || '') ? natural : hashEnlace(urlCanonicaTexto));
}

// TikTok: /@usuario/video/<id numérico> y cortos vm./vt.tiktok.com/<código>
// y tiktok.com/t/<código> (el código es el id; la url pegada se guarda
// tal cual, sin resolver). En vivos (/live) y fotos (/photo/) no.
function parseTiktok(url) {
  const u = urlDe(url); if (!u) return null;
  const host = hostDe(u); const seg = segmentos(u);
  if (host === 'vm.tiktok.com' || host === 'vt.tiktok.com') {
    if (seg.length === 1 && ID_OK.test(seg[0])) return { id: 'tt:' + seg[0], url: `https://${host}/${seg[0]}/` };
    return null;
  }
  if (host !== 'tiktok.com') return null;
  if (seg[0] === 't' && seg.length >= 2 && ID_OK.test(seg[1]))
    return { id: 'tt:' + seg[1], url: `https://www.tiktok.com/t/${seg[1]}/` };
  if (seg.length >= 3 && seg[0].startsWith('@') && seg[1] === 'video' && /^\d{5,25}$/.test(seg[2]))
    return { id: 'tt:' + seg[2], url: `https://www.tiktok.com/${segUrl(seg[0])}/video/${seg[2]}` };
  return null;
}
// Vimeo: vimeo.com/<id>[/<hash no listado>], player.vimeo.com/video/<id>?h=,
// /channels/<c>/<id>, /groups/<g>/videos/<id>. Showcase = curso (ver).
function parseVimeo(url) {
  const u = urlDe(url); if (!u) return null;
  const host = hostDe(u); const seg = segmentos(u);
  if (host === 'player.vimeo.com') {
    if (seg[0] === 'video' && /^\d{5,15}$/.test(seg[1] || '')) {
      const h = u.searchParams.get('h');
      return { id: 'vm:' + seg[1], url: `https://vimeo.com/${seg[1]}${h && ID_OK.test(h) ? '/' + h : ''}` };
    }
    return null;
  }
  if (host !== 'vimeo.com') return null;
  if (seg[0] === 'showcase' && /^\d{5,15}$/.test(seg[1] || ''))
    return { id: 'vm:' + hashEnlace('showcase/' + seg[1]), url: `https://vimeo.com/showcase/${seg[1]}`, curso: true };
  if (/^\d{5,15}$/.test(seg[0] || '')) {
    const h = seg[1] && ID_OK.test(seg[1]) ? seg[1] : null;
    return { id: 'vm:' + seg[0], url: `https://vimeo.com/${seg[0]}${h ? '/' + h : ''}` };
  }
  const ultimo = seg[seg.length - 1];
  if (seg.length >= 3 && /^\d{5,15}$/.test(ultimo || '') && (seg[0] === 'channels' || seg[0] === 'groups' || seg.includes('videos')))
    return { id: 'vm:' + ultimo, url: `https://vimeo.com/${ultimo}` };
  return null;
}
// Dailymotion: dailymotion.com/video/<id>[_slug], /embed/video/<id>, dai.ly/<id>.
function parseDailymotion(url) {
  const u = urlDe(url); if (!u) return null;
  const host = hostDe(u); const seg = segmentos(u);
  if (host === 'dai.ly') {
    if (seg.length === 1 && /^[A-Za-z0-9]{4,16}$/.test(seg[0])) return { id: 'dm:' + seg[0], url: `https://www.dailymotion.com/video/${seg[0]}` };
    return null;
  }
  if (host !== 'dailymotion.com') return null;
  const crudo = seg[0] === 'video' ? seg[1] : (seg[0] === 'embed' && seg[1] === 'video' ? seg[2] : null);
  const id = String(crudo || '').split('_')[0];
  if (/^[A-Za-z0-9]{4,16}$/.test(id)) return { id: 'dm:' + id, url: `https://www.dailymotion.com/video/${id}` };
  return null;
}
// Archive.org (documentales libres): /details/<identificador>,
// /embed/<identificador> y /download/<identificador>/<archivo> directo.
// Colección-curso detectable por la URL (course/curso/lecture/clase/
// tutorial en el identificador) → caja Cursos (ver, no descargar); el
// resto descarga como documental.
const RE_CURSO_ARCHIVE = /(curso|course|lecture|clase|tutorial|seminar|workshop)/i;
function parseArchive(url) {
  const u = urlDe(url); if (!u) return null;
  if (hostDe(u) !== 'archive.org') return null;
  const seg = segmentos(u);
  if ((seg[0] === 'details' || seg[0] === 'embed') && seg[1]) {
    const ident = seg[1];
    const canonica = `https://archive.org/details/${segUrl(ident)}`;
    return { id: idOHah('ar:', ident, canonica), url: canonica, ...(RE_CURSO_ARCHIVE.test(ident) ? { curso: true } : {}) };
  }
  if (seg[0] === 'download' && seg[1] && seg[2]) {
    const canonica = `https://archive.org/download/${rutaSegura(seg.slice(1))}`;
    return { id: 'ar:' + hashEnlace(canonica), url: canonica };
  }
  return null;
}
// TED: ted.com/talks/<slug> descarga (charla suelta, carpeta TED);
// ed.ted.com/lessons/<slug> es TED-Ed → Cursos (ver).
function parseTed(url) {
  const u = urlDe(url); if (!u) return null;
  const host = hostDe(u); const seg = segmentos(u);
  if (host === 'ted.com' && seg[0] === 'talks' && seg[1]) {
    const canonica = `https://www.ted.com/talks/${segUrl(seg[1])}`;
    return { id: idOHah('ted:', seg[1], canonica), url: canonica };
  }
  if (host === 'ed.ted.com' && seg[0] === 'lessons' && seg[1]) {
    const canonica = `https://ed.ted.com/lessons/${segUrl(seg[1])}`;
    return { id: idOHah('ted:', 'ed/' + seg[1], canonica), url: canonica, curso: true };
  }
  return null;
}
// X/Twitter: x.com/<usuario>/status/<id> (y twitter.com). t.co no se
// resuelve: motivoEnlaceRechazado pide el enlace completo.
function parseX(url) {
  const u = urlDe(url); if (!u) return null;
  const host = hostDe(u); const seg = segmentos(u);
  if (host !== 'x.com' && host !== 'twitter.com' && host !== 'mobile.twitter.com') return null;
  if (seg.length >= 3 && seg[1] === 'status' && /^\d{5,25}$/.test(seg[2]))
    return { id: 'x:' + seg[2], url: `https://x.com/${segUrl(seg[0])}/status/${seg[2]}` };
  if (seg[0] === 'i' && seg[1] === 'status' && /^\d{5,25}$/.test(seg[2] || ''))
    return { id: 'x:' + seg[2], url: `https://x.com/i/status/${seg[2]}` };
  return null;
}
// Reddit: /r/<sub>/comments/<id>/…, redd.it/<id>, v.redd.it/<id> y
// enlaces cortos de compartir /r/<sub>/s/<código> (url guardada).
function parseReddit(url) {
  const u = urlDe(url); if (!u) return null;
  const host = hostDe(u); const seg = segmentos(u);
  if (host === 'redd.it' || host === 'v.redd.it') {
    if (seg.length === 1 && ID_OK.test(seg[0])) return { id: 'rd:' + seg[0], url: `https://${host}/${seg[0]}` };
    return null;
  }
  if (host !== 'reddit.com' && host !== 'old.reddit.com') return null;
  if (seg[0] === 'r' && seg[2] === 'comments' && /^[A-Za-z0-9]{4,16}$/.test(seg[3] || ''))
    return { id: 'rd:' + seg[3], url: `https://www.reddit.com/r/${segUrl(seg[1])}/comments/${seg[3]}/` };
  if (seg[0] === 'r' && seg[2] === 's' && ID_OK.test(seg[3] || ''))
    return { id: 'rd:' + seg[3], url: `https://www.reddit.com/r/${segUrl(seg[1])}/s/${seg[3]}` };
  if (seg[0] === 'comments' && /^[A-Za-z0-9]{4,16}$/.test(seg[1] || ''))
    return { id: 'rd:' + seg[1], url: `https://www.reddit.com/comments/${seg[1]}/` };
  return null;
}
// Twitch: solo VOD (twitch.tv/videos/<id>) y clips
// (clips.twitch.tv/<slug>, twitch.tv/<canal>/clip/<slug>). El canal en
// vivo (twitch.tv/<canal>) no: motivoEnlaceRechazado lo explica.
function parseTwitch(url) {
  const u = urlDe(url); if (!u) return null;
  const host = hostDe(u); const seg = segmentos(u);
  if (host === 'clips.twitch.tv') {
    if (seg.length === 1 && ID_OK.test(seg[0])) return { id: 'tw:' + seg[0], url: `https://clips.twitch.tv/${seg[0]}` };
    return null;
  }
  if (host !== 'twitch.tv') return null;
  if (seg[0] === 'videos' && /^\d{5,15}$/.test(seg[1] || ''))
    return { id: 'tw:' + seg[1], url: `https://www.twitch.tv/videos/${seg[1]}` };
  if (seg.length >= 3 && seg[1] === 'clip' && ID_OK.test(seg[2]))
    return { id: 'tw:' + seg[2], url: `https://www.twitch.tv/${segUrl(seg[0])}/clip/${seg[2]}` };
  return null;
}
// SoundCloud: soundcloud.com/<usuario>/<pista> (solo-audio forzado,
// como Spotify) y /<usuario>/sets/<set> (serie: el descargador expande
// las pistas). Cortos on.soundcloud.com/<código> se aceptan tal cual.
const SC_RESERVADOS = new Set(['discover', 'stream', 'upload', 'you', 'search', 'charts', 'pages', 'settings', 'notifications', 'messages', 'people', 'tags', 'stations', 'popular', 'pro', 'terms-of-use', 'imprint', 'cookies', 'mobile', 'jobs', 'press', 'help', 'blog']);
function parseSoundcloud(url) {
  const u = urlDe(url); if (!u) return null;
  const host = hostDe(u); const seg = segmentos(u);
  if (host === 'on.soundcloud.com') {
    if (seg.length === 1 && ID_OK.test(seg[0])) return { id: 'sc:' + seg[0], url: `https://on.soundcloud.com/${seg[0]}` };
    return null;
  }
  if (host !== 'soundcloud.com') return null;
  if (seg.length >= 3 && seg[1] === 'sets' && !SC_RESERVADOS.has(seg[0])) {
    const canonica = `https://soundcloud.com/${segUrl(seg[0])}/sets/${segUrl(seg[2])}`;
    return { id: 'sc:' + hashEnlace(canonica), url: canonica, serie: true };
  }
  if (seg.length >= 2 && !SC_RESERVADOS.has(seg[0]) && seg[1] !== 'sets' && seg[1] !== 'likes' && seg[1] !== 'followers' && seg[1] !== 'following' && seg[1] !== 'tracks' && seg[1] !== 'albums' && seg[1] !== 'reposts') {
    const canonica = `https://soundcloud.com/${segUrl(seg[0])}/${segUrl(seg[1])}`;
    const secreto = u.searchParams.get('s');
    return { id: 'sc:' + hashEnlace(canonica), url: secreto && ID_OK.test(secreto) ? `${canonica}?s=${secreto}` : canonica };
  }
  return null;
}
// Bandcamp (2026-12-14): <artista>.bandcamp.com/track/<slug> (una
// pista) y /album/<slug> (serie: el descargador expande las pistas,
// tope 50 como el álbum de Spotify / set de SoundCloud). Solo-audio
// forzado (como Spotify/SoundCloud), carpeta Bandcamp, id `bc:`+hash
// de la canónica (el slug solo no es único entre artistas). El resto
// de Bandcamp (perfil del artista, /music, merch, community) no es
// una pista: null aquí y motivo claro en motivoEnlaceRechazado.
function parseBandcamp(url) {
  const u = urlDe(url); if (!u) return null;
  const host = hostDe(u);
  const m = /^([a-z0-9][a-z0-9-]*)\.bandcamp\.com$/.exec(host);
  if (!m || m[1] === 'www') return null;
  const seg = segmentos(u);
  if ((seg[0] === 'track' || seg[0] === 'album') && seg[1] && /^[A-Za-z0-9_-]{1,120}$/.test(seg[1])) {
    const canonica = `https://${host}/${seg[0]}/${segUrl(seg[1])}`;
    return { id: 'bc:' + hashEnlace(canonica), url: canonica, ...(seg[0] === 'album' ? { serie: true } : {}) };
  }
  return null;
}
// Cursos que solo se guardan y se ven (corrección 2026-12-12):
// Khan Academy (cualquier ruta de contenido), Coursera
// (learn/specializations/professional-certificates/projects) y edX
// (course/learn + courses.edx.org). Sin descarga: el extractor roto de
// Khan ya no importa y un preview con login se abre en el origen.
function parseKhan(url) {
  const u = urlDe(url); if (!u) return null;
  const host = hostDe(u);
  if (host !== 'khanacademy.org' && host !== 'es.khanacademy.org') return null;
  const seg = segmentos(u);
  if (!seg.length) return null;
  const canonica = `https://${host}/${rutaSegura(seg)}`;
  return { id: 'ka:' + hashEnlace(canonica), url: canonica, curso: true };
}
function parseCoursera(url) {
  const u = urlDe(url); if (!u) return null;
  if (hostDe(u) !== 'coursera.org') return null;
  const seg = segmentos(u);
  if (!['learn', 'specializations', 'professional-certificates', 'projects', 'mastertrack'].includes(seg[0]) || !seg[1]) return null;
  const canonica = `https://www.coursera.org/${rutaSegura(seg)}`;
  return { id: idOHah('co:', seg[1], canonica), url: canonica, curso: true };
}
function parseEdx(url) {
  const u = urlDe(url); if (!u) return null;
  const host = hostDe(u); const seg = segmentos(u);
  if (host === 'courses.edx.org') {
    if (!seg.length) return null;
    const canonica = `https://courses.edx.org/${rutaSegura(seg)}`;
    return { id: 'ex:' + hashEnlace(canonica), url: canonica, curso: true };
  }
  if (host !== 'edx.org') return null;
  if (!['course', 'learn', 'professional-certificate', 'micromasters', 'xseries'].includes(seg[0]) || !seg[1]) return null;
  const canonica = `https://www.edx.org/${rutaSegura(seg)}`;
  return { id: 'ex:' + hashEnlace(canonica), url: canonica, curso: true };
}
// Lista de YouTube = curso (ver en el embed, sin expandir ni bajar):
// youtube.com/playlist?list=<id> (también music.). Un watch?v=…&list=…
// sigue siendo el video suelto de siempre (extraerIdYoutube manda).
function parsePlaylistYoutube(url) {
  const u = urlDe(url); if (!u) return null;
  const host = hostDe(u);
  if (host !== 'youtube.com' && host !== 'music.youtube.com') return null;
  if (u.pathname !== '/playlist') return null;
  const lista = u.searchParams.get('list');
  if (!lista || !/^[A-Za-z0-9_-]{8,80}$/.test(lista)) return null;
  const canonica = `https://www.youtube.com/playlist?list=${lista}`;
  return { id: idOHah('pl:', lista, canonica), url: canonica, curso: true };
}

// Motivo claro cuando el enlace es de una fuente conocida pero no se
// puede guardar (en vivo, foto, canal, acortador sin resolver). Null si
// no es uno de esos casos: el llamador usa su mensaje genérico.
export function motivoEnlaceRechazado(url) {
  const u = urlDe(url); if (!u) return null;
  const host = hostDe(u); const seg = segmentos(u);
  // Compartir desde la app de Facebook/Instagram/Spotify da un enlace corto que
  // solo se puede resolver abriéndolo: se explica en vez de «no es válido».
  if ((host === 'facebook.com' || host === 'instagram.com') && seg[0] === 'share') return 'Ese es un enlace corto para compartir: ábrelo en el navegador y pega el enlace completo del video.';
  if (host === 'spotify.link' || host === 'spotify.app.link') return 'Ese es un enlace corto de Spotify: ábrelo y pega el enlace completo (open.spotify.com/…).';
  if (host === 't.co') return 'Ese es un enlace corto de X: pega el enlace completo del video (x.com/…/status/…).';
  if (host === 'tiktok.com') {
    if (seg.includes('live')) return 'Los en vivos de TikTok no se pueden descargar. Pega el enlace de un video ya publicado.';
    if (seg.includes('photo')) return 'Eso es una foto de TikTok, no un video.';
    if (seg.length === 1 && seg[0].startsWith('@')) return 'Pega el enlace de un video de TikTok, no el del perfil.';
  }
  if (host === 'twitch.tv' && seg.length === 1 && !['videos', 'directory', 'settings'].includes(seg[0]))
    return 'Eso es un canal de Twitch en vivo: pega el enlace de un VOD (twitch.tv/videos/…) o de un clip.';
  if (host === 'soundcloud.com' && seg.length === 1)
    return 'Pega el enlace de una pista o un set de SoundCloud, no el del perfil.';
  if (host === 'instagram.com' && seg[0] === 'stories')
    return 'Pega el enlace de una historia de Instagram: instagram.com/stories/<usuario>/ o /stories/<usuario>/<id>/.';
  if (/(^|\.)bandcamp\.com$/.test(host))
    return 'Pega el enlace de una pista o un álbum de Bandcamp (<artista>.bandcamp.com/track/… o /album/…), no el del artista ni el de merch.';
  if (host === 'khanacademy.org' || host === 'es.khanacademy.org')
    return 'Pega el enlace de una lección o un curso de Khan Academy.';
  return null;
}

// Título legible desde el slug de la URL (cursos guardados sin oEmbed:
// «intro-to-algebra» → «Intro to algebra»). Nunca inventa contenido:
// solo deshace el slug. Null si no hay slug útil.
export function tituloDesdeSlug(url) {
  const u = urlDe(url); if (!u) return null;
  const seg = segmentos(u).filter((s) => !/^\d+$/.test(s) && s.length > 2);
  const ultimo = seg[seg.length - 1];
  if (!ultimo) return null;
  const texto = ultimo.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (texto.length < 3) return null;
  return (texto.charAt(0).toUpperCase() + texto.slice(1)).slice(0, 200);
}
// URL de embed para ver un curso en la app sin descargarlo (corrección
// 2026-12-12). Null = sin embed viable: se abre el origen.
// v = {origen, id, url, curso}.
export function embedUrlParaVideo(v) {
  if (!v || typeof v.url !== 'string') return null;
  const u = urlDe(v.url); if (!u) return null;
  const host = hostDe(u); const seg = segmentos(u);
  // YouTube (lista o video suelto guardado como curso cu:): embed del
  // reproductor oficial. El id se extrae de la URL guardada.
  if (host === 'youtube.com' || host === 'music.youtube.com' || host === 'youtu.be') {
    if (u.pathname === '/playlist') {
      const lista = u.searchParams.get('list');
      return lista ? `https://www.youtube.com/embed/videoseries?list=${encodeURIComponent(lista)}` : null;
    }
    const id = extraerIdYoutube(v.url);
    return id ? `https://www.youtube.com/embed/${id}` : null;
  }
  // Vimeo: showcase (curso nativo) o video suelto guardado como curso
  // cu: (player oficial; el hash no listado viaja como ?h=).
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    if (seg[0] === 'showcase' && seg[1]) return `https://vimeo.com/showcase/${segUrl(seg[1])}/embed`;
    const id = seg[0] === 'video' ? seg[1] : seg[0];
    if (/^\d{5,15}$/.test(id || '')) {
      const h = seg[0] === 'video' ? u.searchParams.get('h') : seg[1];
      return `https://player.vimeo.com/video/${id}${h && ID_OK.test(h) ? '?h=' + h : ''}`;
    }
    return null;
  }
  // TED-Ed: la lección misma; charla TED guardada como curso cu:: el
  // embed oficial embed.ted.com.
  if (host === 'ed.ted.com' && seg[0] === 'lessons' && seg[1])
    return `https://ed.ted.com/lessons/${segUrl(seg[1])}`;
  if (host === 'ted.com' && seg[0] === 'talks' && seg[1])
    return `https://embed.ted.com/talks/${encodeURIComponent(seg[1])}`;
  if (v.origen === 'archive' && seg[0] === 'details' && seg[1])
    return `https://archive.org/embed/${segUrl(seg[1])}`;
  return null;
}

// Portero único por origen: {origen, id, url, curso?, serie?} o null.
// `id` es la clave de almacenamiento (desnudo YT, `ig:<code>` IG,
// `fb:<id>` FB, prefijos nuevos en ORIGEN_POR_PREFIJO); `url` es la
// canónica, sin parámetros de seguimiento, con la forma original de
// Instagram (/reel/, /p/ o /tv/) y de Facebook (/watch/, /reel/,
// /videos/, fb.watch) para que el descargador reciba el enlace tal
// como se pegó. `curso` = caja Cursos (guardar/ver, sin descarga).
// Pegado de varios enlaces (2026-12-11): de un bloque pegado salen los
// candidatos a enlace separados por líneas, espacios, comas o punto y
// coma (también dentro de un texto con palabras alrededor). Sin
// candidatos con forma de enlace, los trozos sueltos cuentan como
// intentos (saldrán inválidos, no se pierden en silencio).
export function separarEnlaces(texto) {
  if (typeof texto !== 'string') return [];
  const re = /(?:https?:\/\/|spotify:(?:track|album|playlist|episode|show):|(?:www\.)?(?:youtube\.com|youtu\.be|music\.youtube\.com|instagram\.com|instagr\.am|facebook\.com|fb\.watch|open\.spotify\.com|tiktok\.com|vm\.tiktok\.com|vt\.tiktok\.com|vimeo\.com|player\.vimeo\.com|dailymotion\.com|dai\.ly|archive\.org|ted\.com|ed\.ted\.com|x\.com|twitter\.com|reddit\.com|redd\.it|v\.redd\.it|twitch\.tv|clips\.twitch\.tv|soundcloud\.com|on\.soundcloud\.com|(?:[a-z0-9-]+\.)?bandcamp\.com|khanacademy\.org|es\.khanacademy\.org|coursera\.org|edx\.org|courses\.edx\.org)\/)[^\s,;]+/gi;
  const encontrados = texto.match(re) || [];
  if (encontrados.length)
    // Lo que cierra la frase no es del enlace, venga en el orden que venga
    // («(https://…).», «https://…”»). Sin https:// delante también vale.
    return encontrados.map((x) => x.replace(/[<>"'()\[\]{}.!?…“”‘’«»]+$/, '')).filter(Boolean)
      .map((x) => /^(?:https?|spotify):/i.test(x) ? x : 'https://' + x);
  return texto.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);
}
export function extraerVideo(url) {
  const lista = parsePlaylistYoutube(url);
  if (lista) return { origen: 'youtube', ...lista };
  const yt = extraerIdYoutube(url);
  if (yt) return { origen: 'youtube', id: yt, url: 'https://www.youtube.com/watch?v=' + yt };
  const hs = parseHistoriaInstagram(url);
  if (hs) return { origen: 'instagram', ...hs };
  const p = parseInstagram(url);
  if (p) return { origen: 'instagram', id: 'ig:' + p.code, url: `https://www.instagram.com/${p.forma}/${p.code}/` };
  const f = parseFacebook(url);
  if (f) return { origen: 'facebook', id: 'fb:' + f.id, url: f.forma === 'fbwatch' ? `https://fb.watch/${f.id}/` : (f.forma === 'watch' ? `https://www.facebook.com/watch/?v=${f.id}` : `https://www.facebook.com/${f.forma}/${f.id}/`) };
  const s = parseSpotify(url);
  if (s) return { origen: 'spotify', id: 'sp:' + s.id, url: `https://open.spotify.com/${s.tipo}/${s.id}` };
  const tt = parseTiktok(url); if (tt) return { origen: 'tiktok', ...tt };
  const vm = parseVimeo(url); if (vm) return { origen: 'vimeo', ...vm };
  const dm = parseDailymotion(url); if (dm) return { origen: 'dailymotion', ...dm };
  const ar = parseArchive(url); if (ar) return { origen: 'archive', ...ar };
  const ted = parseTed(url); if (ted) return { origen: 'ted', ...ted };
  const x = parseX(url); if (x) return { origen: 'x', ...x };
  const rd = parseReddit(url); if (rd) return { origen: 'reddit', ...rd };
  const tw = parseTwitch(url); if (tw) return { origen: 'twitch', ...tw };
  const sc = parseSoundcloud(url); if (sc) return { origen: 'soundcloud', ...sc };
  const bc = parseBandcamp(url); if (bc) return { origen: 'bandcamp', ...bc };
  const ka = parseKhan(url); if (ka) return { origen: 'khan', ...ka };
  const co = parseCoursera(url); if (co) return { origen: 'coursera', ...co };
  const ex = parseEdx(url); if (ex) return { origen: 'edx', ...ex };
  return null;
}
// Curso genérico (siembra Cursos 2026-12-12, decisión de diseño: «Cursos
// solo guardar y ver, NO descargar»): cuando el alta trae
// carpeta:'Cursos' explícita, CUALQUIER enlace https se guarda como
// ítem externo de la caja Cursos, sea cual sea el modo (video,
// solo-audio o guardar: la carpeta manda y nunca hay descarga).
// - Fuente-curso nativa (Khan, Coursera, edX, lista YouTube, showcase
//   Vimeo, colección-curso Archive, TED-Ed): conserva su id nativo.
// - Fuente conocida descargable (watch de YouTube, charla TED, video
//   Vimeo, documental Archive, TikTok…): id 'cu:'+hash de su URL
//   canónica y origen 'curso' — así convive con la copia descargada del
//   mismo video sin colisionar ni bloquearse como duplicado.
// - Web genérica (MDN, docs.n8n.io, CS50, blogs…): id 'cu:'+hash de la
//   URL canónica de normalizarUrl (https, sin www ni parámetros de
//   seguimiento, sin fragmento), origen 'curso'. Solo https, sin
//   credenciales en la URL ni puerto raro, host público con TLD válido
//   (normalizarUrl rechaza IP/localhost): el Worker NUNCA hace fetch a
//   esa URL (sin SSRF); el oEmbed solo va a orígenes conocidos
//   (origenOEmbed, interno: no se guarda en el índice).
// Sin carpeta Cursos no se usa: extraerVideo manda y el comportamiento
// de siempre queda intacto (la web genérica se rechaza, YouTube baja).
export function extraerCurso(url) {
  const v = extraerVideo(url);
  if (v && v.curso) return v;
  if (v) return { origen: 'curso', id: 'cu:' + hashEnlace(v.url), url: v.url, curso: true, origenOEmbed: v.origen };
  const u = urlDe(url);
  if (!u || u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443')) return null;
  const n = normalizarUrl(url);
  if (!n) return null;
  return { origen: 'curso', id: 'cu:' + hashEnlace(n.url), url: n.url, curso: true };
}
// Título dado al guardar un curso (siembra «[Tema] Título»): texto
// saneado —sin caracteres de control, espacios colapsados, ≤200
// caracteres— o null si no viene útil. Solo se acepta en el alta de
// cursos (carpeta Cursos o fuente-curso nativa); nunca se inventa.
export function normalizarTituloCurso(v) {
  if (typeof v !== 'string') return null;
  const t = v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t) return null;
  return [...t].slice(0, 200).join('').trim() || null;
}
// URL canónica para reconstruir el enlace desde el id (fallback de
// «Reintentar» cuando la entrada no trae url guardada). Para Instagram
// se usa /reel/ (la forma común); para Facebook /watch/?v= (la forma
// común); la url guardada en la cola manda siempre que existe, así que
// un carrusel /p/ reintenta como /p/ y un reel FB como /reel/. Los ids
// hash (slug largo/ruta) no se pueden reconstruir: cae a la raíz del
// sitio y la url guardada es la que vale.
export function urlCanonica(origen, id) {
  const limpio = String(id || '').replace(/^(igs:|bc:|ig:|fb:|sp:|tt:|vm:|dm:|ar:|ted:|x:|rd:|tw:|sc:|ka:|co:|ex:|pl:|cu:)/, '');
  switch (origen) {
    case 'instagram':
      if (String(id || '').startsWith('igs:')) return 'https://www.instagram.com/'; // historia: la url guardada manda
      return `https://www.instagram.com/reel/${segUrl(limpio)}/`;
    case 'facebook': return `https://www.facebook.com/watch/?v=${segUrl(limpio)}`;
    case 'spotify': return `https://open.spotify.com/track/${segUrl(limpio)}`;
    case 'tiktok': return /^\d+$/.test(limpio) ? `https://www.tiktok.com/@_/video/${limpio}` : `https://vm.tiktok.com/${segUrl(limpio)}/`;
    case 'vimeo': return /^\d+$/.test(limpio) ? `https://vimeo.com/${limpio}` : 'https://vimeo.com/';
    case 'dailymotion': return `https://www.dailymotion.com/video/${segUrl(limpio)}`;
    case 'archive': return `https://archive.org/details/${segUrl(limpio)}`;
    case 'ted': return /^[0-9a-f]{16}$/.test(limpio) ? 'https://www.ted.com/talks' : `https://www.ted.com/talks/${segUrl(limpio)}`;
    case 'x': return `https://x.com/i/status/${segUrl(limpio)}`;
    case 'reddit': return `https://www.reddit.com/comments/${segUrl(limpio)}/`;
    case 'twitch': return /^\d+$/.test(limpio) ? `https://www.twitch.tv/videos/${limpio}` : `https://clips.twitch.tv/${segUrl(limpio)}`;
    case 'soundcloud': return 'https://soundcloud.com/';
    case 'bandcamp': return 'https://bandcamp.com/'; // id hash: la url guardada manda
    case 'khan': return 'https://www.khanacademy.org/';
    case 'coursera': return `https://www.coursera.org/learn/${segUrl(limpio)}`;
    case 'edx': return 'https://www.edx.org/';
    // Curso genérico cu:: la URL guardada manda; del hash no se
    // reconstruye nada (sin url guardada no hay enlace que abrir).
    case 'curso': return '';
    default:
      if (String(id || '').startsWith('pl:')) return `https://www.youtube.com/playlist?list=${segUrl(limpio)}`;
      return `https://www.youtube.com/watch?v=${segUrl(id)}`;
  }
}
export function fmtDuracion(seg) {
  const s = Math.max(0, Math.round(Number(seg) || 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
}
// Tamaño en MB o GB para los motivos de error («El video pesa 1.09 GB y
// el máximo es 4 GB»): GB con 2 decimales sin ceros de más, MB entero.
export function fmtTamano(bytes) {
  const b = Math.max(0, Math.round(Number(bytes) || 0));
  if (b >= 1073741824) return `${(b / 1073741824).toFixed(2).replace(/\.00$/, '')} GB`;
  if (b >= 1048576) return `${(b / 1048576).toFixed(0)} MB`;
  return `${b} B`;
}
// --- Partes (lote partes 2026-12-10) -------------------------------------
// Un video grande se guarda en R2 como varias partes bajo el prefijo por
// video: videos/<id>/parte-01.mp4, parte-02.mp4, … La miniatura sigue en
// videos/<id>.jpg. El índice guarda `partes: [{n, archivo, duracionSeg,
// tamano, inicioSeg}]` (inicioSeg = inicio pedido dentro del video, en
// segundos; duracionSeg/tamano = medidos del archivo real con ffprobe).
// Un video sin `partes` (de antes de este lote) es de una sola parte:
// videos/<id>.mp4. El número se escribe con 2 dígitos pero sin límite
// duro (parte-100 sale «100»).
export function archivoParte(id, n) {
  return `videos/${id}/parte-${String(n).padStart(2, '0')}.mp4`;
}
// Estima los bytes por segundo del formato elegido (el mismo -f que el
// descargador): mejor vídeo ≤ altura + mejor audio, por filesize (o
// filesize_approx si no hay exacto). Devuelve null si no se puede estimar
// (entonces el plan usa partes de 1 h y la verificación del tamaño real
// tras descargar decide el re-partido).
export function estimarBytesPorSeg(meta, calidad) {
  if (!meta || !Array.isArray(meta.formats) || !Number.isFinite(meta.duration) || meta.duration <= 0) return null;
  const alturaMax = normalizarCalidad(calidad) === 'mejor' ? Infinity : Number(normalizarCalidad(calidad).slice(0, -1));
  const tamanoFormato = (f) => Number(f?.filesize ?? f?.filesize_approx ?? NaN);
  const videos = meta.formats.filter((f) => f?.vcodec && f.vcodec !== 'none' && (!f.acodec || f.acodec === 'none') && Number(f.height || 0) <= alturaMax && Number.isFinite(tamanoFormato(f)));
  const audios = meta.formats.filter((f) => f?.acodec && f.acodec !== 'none' && (!f.vcodec || f.vcodec === 'none') && Number.isFinite(tamanoFormato(f)));
  if (!videos.length || !audios.length) return null;
  videos.sort((a, b) => (Number(b.height || 0) - Number(a.height || 0)) || (tamanoFormato(b) - tamanoFormato(a)));
  audios.sort((a, b) => tamanoFormato(b) - tamanoFormato(a));
  const total = tamanoFormato(videos[0]) + tamanoFormato(audios[0]);
  return total > 0 ? total / meta.duration : null;
}
// Plan de partes: trozos de hasta MAX_PARTE_SEG segundos cuya duración se
// ajusta para que el tamaño ESTIMADO no pase del 93 % del tope por parte
// (margen para el VBR: la estimación por media puede quedarse corta en un
// tramo denso). Sin estimación, partes de 1 h. La última parte es el resto
// (si quedan menos de 15 s se pegan a la anterior: un resto así no mueve el
// tamaño fuera del margen). Devuelve [{inicioSeg, duracionSeg}].
//   UXSxWVajMBg: 81.045 B/s → 3600 s ≈ 278,2 MiB → 4 partes de
//   3600/3600/3600/2700 s.
export function planPartes(duracionSeg, bytesPorSeg, maxParteBytes = MAX_PARTE_BYTES) {
  const total = Math.max(0, Math.round(Number(duracionSeg) || 0));
  if (!total) return [];
  let duracionParte = MAX_PARTE_SEG;
  if (Number.isFinite(bytesPorSeg) && bytesPorSeg > 0) {
    const porTamano = Math.floor((maxParteBytes * 0.93) / bytesPorSeg);
    duracionParte = Math.max(MIN_SEGMENTO_SEG, Math.min(MAX_PARTE_SEG, porTamano));
  }
  const partes = [];
  let inicio = 0;
  while (inicio < total) {
    const resto = total - inicio;
    if (resto <= duracionParte) { partes.push({ inicioSeg: inicio, duracionSeg: resto }); break; }
    // Resto tras esta parte menor de 15 s: alargar esta parte hasta el
    // final en vez de dejar una parte diminuta.
    if (resto - duracionParte < 15) { partes.push({ inicioSeg: inicio, duracionSeg: resto }); break; }
    partes.push({ inicioSeg: inicio, duracionSeg: duracionParte });
    inicio += duracionParte;
  }
  return partes;
}
// Valida el `partes` que manda el descargador a /listo: array no vacío, n
// 1..M en orden, archivo con el prefijo del video, duraciones y tamaños
// positivos, cada parte ≤ tope, y las sumas iguales a los totales
// (tolerancia: la duración medida por parte puede desviarse unos segundos
// del inicio pedido porque el corte cae en keyframes — ver descargar-cola).
// Devuelve el array normalizado o null si no es válido.
export function normalizarPartes(partes, id, duracionSeg, tamano) {
  if (!Array.isArray(partes) || !partes.length) return null;
  const out = [];
  let sumaDur = 0, sumaTam = 0, inicioEsperado = 0;
  for (let i = 0; i < partes.length; i++) {
    const p = partes[i];
    if (!p || typeof p !== 'object') return null;
    const n = Number(p.n);
    const dur = Math.round(Number(p.duracionSeg));
    const tam = Math.round(Number(p.tamano));
    const ini = Math.round(Number(p.inicioSeg));
    if (n !== i + 1) return null;
    if (!Number.isFinite(dur) || dur <= 0 || !Number.isFinite(tam) || tam <= 0 || tam > MAX_PARTE_BYTES) return null;
    if (!Number.isFinite(ini) || ini < 0) return null;
    // El inicio pedido de cada parte debe seguir al anterior con la
    // duración MEDIDA (tolerancia 15 s por el corte en keyframes).
    if (Math.abs(ini - inicioEsperado) > 15) return null;
    if (typeof p.archivo !== 'string') return null;
    if (p.archivo !== archivoParte(id, n) && !(partes.length === 1 && n === 1 && p.archivo === `videos/${id}.mp4`)) return null;
    out.push({ n, archivo: p.archivo, duracionSeg: dur, tamano: tam, inicioSeg: ini });
    sumaDur += dur; sumaTam += tam; inicioEsperado += dur;
  }
  if (Math.abs(sumaDur - Math.round(Number(duracionSeg))) > 15 * partes.length) return null;
  if (sumaTam !== Math.round(Number(tamano))) return null;
  return out;
}

export function parseRange(cabecera, tamano) {
  if (!cabecera) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(cabecera.trim());
  if (!m) return 'unsatisfiable';
  let inicio = m[1] === '' ? null : Number(m[1]);
  let fin = m[2] === '' ? null : Number(m[2]);
  if (inicio === null && fin === null) return 'unsatisfiable';
  if (inicio === null) { inicio = Math.max(0, tamano - fin); fin = tamano - 1; }
  else if (fin === null || fin >= tamano) fin = tamano - 1;
  if (inicio < 0 || inicio >= tamano || fin < inicio) return 'unsatisfiable';
  return { inicio, fin };
}

// Range crudo para R2 en UN viaje (streaming 2026-12-15): sin conocer
// el tamaño, traduce la cabecera al {range} de R2 (offset/length o
// suffix). R2 recorta al EOF y devuelve en el objeto el tamaño TOTAL
// (size) y el rango servido (range.offset/length), así que el 206 se
// arma sin head previo. null = sin Range; 'unsatisfiable' = basura o
// rango vacío (el llamador hace head solo para el 416 con total).
export function parseRangeR2(cabecera) {
  if (!cabecera) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(cabecera).trim());
  if (!m) return 'unsatisfiable';
  const inicio = m[1] === '' ? null : Number(m[1]);
  const fin = m[2] === '' ? null : Number(m[2]);
  if (inicio === null && fin === null) return 'unsatisfiable';
  if (inicio === null) return fin > 0 ? { suffix: fin } : 'unsatisfiable';
  if (fin === null) return { offset: inicio };
  if (fin < inicio) return 'unsatisfiable';
  return { offset: inicio, length: fin - inicio + 1 };
}

// --- Enlaces promocionados (lote 2026-12-11) ------------------------------
// El video completo se revisa en la VM (voz con Whisper base e idioma
// automático + OCR de pantalla cada 15 s con RapidOCR + descripción como
// tercera fuente) y de ahí salen los sitios web que promociona, cada uno
// con el minuto donde aparece, deduplicados y ordenados por categoría.
// Decisiones 2026-12-10: Whisper base, muestreo 15 s, categorías
// Curso/Herramienta/Tienda/Red social/Documentación/Otro EDITABLES, y la
// transcripción NO se guarda (transitoria en la VM; lo guardado es el
// sitio con su minuto, categoría y fuente). Estas funciones puras las
// usan el descargador (extrae en la VM), el Worker (valida/reconcilia) y
// las suites.
export const CATEGORIAS_ENLACES_DEFECTO = ['Curso', 'Herramienta', 'Tienda', 'Red social', 'Documentación', 'Otro'];
export const TLDS_VALIDOS = new Set(['com', 'mx', 'org', 'net', 'io', 'app', 'ai', 'edu', 'gob', 'es', 'co', 'dev', 'me', 'tv', 'cc', 'info', 'biz', 'xyz', 'site', 'online', 'tech', 'store', 'shop', 'blog', 'page', 'link', 'click', 'pro', 'live', 'world', 'today', 'agency', 'design', 'studio', 'academy', 'school', 'university', 'gov', 'mil', 'int', 'ar', 'cl', 'pe', 'br', 'uy', 've', 'ec', 'gt', 'cr', 'pa', 'do', 'pr', 'us', 'uk', 'de', 'fr', 'it', 'nl', 'jp', 'cn', 'in', 'gg', 'fm', 'so', 'to', 'ly', 'gl', 'at', 'be', 'sh', 'run', 'codes', 'systems', 'network', 'cloud', 'digital', 'media', 'video', 'audio', 'music', 'games', 'fun', 'top', 'vip', 'club', 'team', 'zone', 'life', 'love', 'one', 'art', 'ink', 'mobi', 'name', 'jobs', 'travel', 'news', 'email', 'group', 'company', 'solutions', 'services', 'support', 'tools', 'software', 'website', 'hosting', 'domains']);
// Acortadores conocidos: el descargador los resuelve con HEAD (5 s) y
// guarda la URL final (el acortador queda como alias); si no resuelve,
// se guarda tal cual marcado sin resolver.
export const ACORTADORES_CONOCIDOS = new Set(['bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'shorturl.at', 'is.gd', 'cutt.ly', 'rebrand.ly', 'ow.ly', 'buff.ly', 'rb.gy', 'tiny.cc', 's.id', 'v.gd', 'qr.ae', 'shorte.st', 'adf.ly', 'bc.vc', 'yourls.org']);
const PARAMS_SEGUIMIENTO = /^(utm_|fbclid$|gclid$|dclid$|igshid$|igsh$|mc_cid$|mc_eid$|vero_id$|ref$|referrer$|si$|feature$|_ga$|yclid$|msclkid$|twclid$|li_fat_id$|hsa_|pk_|mtm_)/i;

// Normaliza una URL cruda a su forma canónica de deduplicación:
// https, host en minúsculas sin www., sin parámetros de seguimiento, sin
// fragmento y sin barra final si la ruta está vacía. La ruta conserva
// mayúsculas (distingue). Devuelve {url, dominio} o null si no es un
// sitio válido (sin TLD conocido, host de una etiqueta, IP, localhost).
export function normalizarUrl(cruda) {
  if (typeof cruda !== 'string') return null;
  let s = cruda.trim().replace(/[<>"'`]/g, '');
  if (!s || /\s/.test(s)) return null;
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s.replace(/^\/\//, '');
  let u;
  try { u = new URL(s); } catch { return null; }
  let host = u.hostname.toLowerCase().replace(/\.$/, '');
  if (host.startsWith('www.')) host = host.slice(4);
  const etiquetas = host.split('.');
  if (etiquetas.length < 2) return null;
  if (!TLDS_VALIDOS.has(etiquetas[etiquetas.length - 1])) return null;
  if (!etiquetas.every((e) => /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(e))) return null;
  if (host === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(host)) return null;
  const params = new URLSearchParams();
  for (const [k, v] of u.searchParams) if (!PARAMS_SEGUIMIENTO.test(k)) params.append(k, v);
  const qs = params.toString();
  let ruta = u.pathname || '';
  if (ruta === '/') ruta = '';
  else if (ruta.length > 1 && ruta.endsWith('/')) ruta = ruta.slice(0, -1);
  const url = `https://${host}${ruta}${qs ? '?' + qs : ''}`;
  return { url, dominio: host };
}

// «visita ejemplo punto com diagonal ofertas» → «visita ejemplo.com/ofertas»
// (URLs dictadas en voz; diseño §2.1). Solo reescribe el dictado: el
// resultado pasa luego por los patrones normales y su validación.
export function normalizarDictado(texto) {
  let s = ' ' + String(texto || '') + ' ';
  s = s.replace(/\b(triple\s+(?:doble\s+)?(?:w|u)|doble\s+u\s+doble\s+u\s+doble\s+u)\b/gi, 'www');
  s = s.replace(/\bhache\s+te\s+te\s+pe\s+ese\b/gi, 'https');
  s = s.replace(/\bhache\s+te\s+te\s+pe\b/gi, 'http');
  s = s.replace(/\bdos\s+puntos\b/gi, ':');
  s = s.replace(/([a-záéíóúñ0-9])\s+guion\s+bajo\s+([a-záéíóúñ0-9])/gi, '$1_$2');
  s = s.replace(/([a-záéíóúñ0-9])\s+guión\s+bajo\s+([a-záéíóúñ0-9])/gi, '$1_$2');
  // «punto» entre palabras → «.» (también «punto com» y cadenas
  // «tienda punto ejemplo punto com»); «punto por punto» queda «.por.»
  // sin TLD válido y el extractor lo descarta.
  s = s.replace(/([a-záéíóúñ0-9])\s+punto\s+([a-záéíóúñ0-9])/gi, '$1.$2');
  s = s.replace(/([a-záéíóúñ0-9])\s+punto\s+([a-záéíóúñ0-9])/gi, '$1.$2');
  s = s.replace(/\s+(?:diagonal|barra|slash)\s+/gi, '/');
  s = s.replace(/([a-záéíóúñ0-9])\s+guion\s+([a-záéíóúñ0-9])/gi, '$1-$2');
  s = s.replace(/([a-záéíóúñ0-9])\s+guión\s+([a-záéíóúñ0-9])/gi, '$1-$2');
  s = s.replace(/www\s*\.\s*/gi, 'www.');
  return s.trim();
}

const RE_URL_EXPLICITA = /https?:\/\/[^\s<>"'()[\]{}]+/gi;
const RE_DOMINIO_SUELTO = /(?:^|[\s(«"'])([a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+)(\/[^\s<>"'()[\]{}]*)?/gi;

function contextoDe(texto, indice) {
  const ini = Math.max(texto.lastIndexOf('\n', indice - 1), texto.lastIndexOf('. ', indice - 1)) + 1;
  let fin = texto.indexOf('\n', indice);
  if (fin < 0) fin = texto.length;
  return texto.slice(ini, fin).trim().slice(0, 240);
}
function limpiarCruda(s) {
  return String(s || '').replace(/[.,;:!?]+$/, '').replace(/\)+$/, (m) => (s.includes('(') ? m : ''));
}

// Extrae los sitios de un texto (segmento de voz, línea OCR o descripción).
// Con {dictado:true} además entiende URLs dictadas («ejemplo punto com»),
// marcadas dictada:true (confianza media salvo confirmación cruzada).
// Devuelve [{url, dominio, contexto, dictada}] sin duplicados en el texto.
export function extraerUrls(texto, { dictado = false } = {}) {
  const original = String(texto || '');
  // OCR: espacios alrededor de puntos («ejemplo . com») y líneas partidas.
  // Solo se pega el punto con espacios a AMBOS lados («ejemplo . com»,
  // típico del OCR) o pegado a un TLD («ejemplo. com»): un punto de
  // frase («…/bar. Sígueme») no se pega nunca.
  const limpio = original
    .replace(/([a-z0-9])\s+\.\s+([a-z0-9])/gi, '$1.$2')
    .replace(/([a-z0-9])\s+\.([a-z0-9])/gi, '$1.$2')
    .replace(/([a-z0-9])\.\s+(com|mx|org|net|io|app|ai|edu|gob|dev|tv|cc|info|biz)\b/g, '$1.$2')
    .replace(/([a-z0-9])\s+\/\s+/g, '$1/');
  const hallados = new Map();
  const recoger = (cruda, indice, esDictada, fuenteTexto) => {
    const n = normalizarUrl(limpiarCruda(cruda));
    if (!n) return;
    const previo = hallados.get(n.url);
    if (previo) { if (previo.dictada && !esDictada) previo.dictada = false; return; }
    hallados.set(n.url, { ...n, contexto: contextoDe(fuenteTexto, indice), dictada: esDictada });
  };
  const barrer = (t, esDictada) => {
    for (const m of t.matchAll(RE_URL_EXPLICITA)) recoger(m[0], m.index, esDictada, t);
    for (const m of t.matchAll(RE_DOMINIO_SUELTO)) {
      // Correos no son sitios: «algo@ejemplo.com» no entra.
      if (m.index > 0 && t[m.index - 1] === '@') continue;
      recoger(m[1] + (m[2] || ''), m.index + m[0].indexOf(m[1]), esDictada, t);
    }
  };
  barrer(limpio, false);
  if (dictado) barrer(normalizarDictado(original), true);
  return [...hallados.values()];
}

const DOMINIOS_CATEGORIA = [
  ['Curso', ['udemy.com', 'coursera.org', 'platzi.com', 'crehana.com', 'domestika.org', 'edx.org', 'khanacademy.org', 'masterclass.com', 'skillshare.com', 'coderhouse.com', 'hotmart.com', 'teachable.com', 'thinkific.com', 'udacity.com', 'codecademy.com', 'duolingo.com', 'memrise.com', 'busuu.com', 'edutin.com', 'nextu.com', 'openbootcamp.com', 'keepcoding.io', 'soyhenry.com', 'skool.com', 'circle.so', 'kajabi.com', 'podia.com', 'gumroad.com']],
  ['Herramienta', ['github.com', 'gitlab.com', 'notion.so', 'figma.com', 'canva.com', 'openai.com', 'chatgpt.com', 'claude.ai', 'anthropic.com', 'midjourney.com', 'stackblitz.com', 'replit.com', 'vercel.com', 'netlify.com', 'codepen.io', 'jsfiddle.net', 'codesandbox.io', 'huggingface.co', 'runwayml.com', 'elevenlabs.io', 'capcut.com', 'descript.com', 'obsproject.com', 'blender.org', 'unity.com', 'unrealengine.com', 'godotengine.org', 'wordpress.org', 'wordpress.com', 'wix.com', 'squarespace.com', 'webflow.com', 'framer.com', 'zapier.com', 'make.com', 'airtable.com', 'trello.com', 'asana.com', 'slack.com', 'zoom.us', 'calendly.com', 'typeform.com', 'mailchimp.com', 'convertkit.com', 'stripe.com', 'paypal.com', 'cloudflare.com', 'firebase.google.com', 'supabase.com', 'mongodb.com', 'docker.com', 'kubernetes.io', 'npmjs.com', 'pypi.org', 'visualstudio.com', 'jetbrains.com', 'sublimetext.com', 'obsidian.md', 'evernote.com', 'todoist.com', 'grammarly.com', 'deepl.com', 'perplexity.ai', 'gemini.google.com', 'drive.google.com', 'docs.google.com', 'meet.google.com', 'calendar.google.com', 'copilot.microsoft.com', 'leonardo.ai', 'ideogram.ai', 'suno.com', 'udio.com', 'heygen.com', 'synthesia.io', 'pictory.ai', 'invideo.io', 'opus.pro', 'descript.com', 'riverside.fm', 'streamyard.com', 'restream.io']],
  ['Tienda', ['amazon.com', 'amazon.com.mx', 'amazon.es', 'mercadolibre.com', 'mercadolibre.com.mx', 'ebay.com', 'aliexpress.com', 'shopify.com', 'etsy.com', 'walmart.com', 'walmart.com.mx', 'liverpool.com.mx', 'sears.com.mx', 'shein.com', 'temu.com', 'bestbuy.com', 'target.com', 'costco.com', 'homedepot.com', 'ikea.com', 'zara.com', 'nike.com', 'adidas.com', 'apple.com', 'samsung.com', 'microsoft.com', 'google.com', 'gumroad.com', 'lemonade.com']],
  ['Red social', ['instagram.com', 'facebook.com', 'tiktok.com', 'x.com', 'twitter.com', 'linkedin.com', 'youtube.com', 'youtu.be', 'twitch.tv', 'discord.com', 'discord.gg', 'telegram.org', 't.me', 'whatsapp.com', 'wa.me', 'wa.link', 'api.whatsapp.com', 'pinterest.com', 'reddit.com', 'threads.net', 'snapchat.com', 'spotify.com', 'open.spotify.com', 'soundcloud.com', 'vimeo.com', 'dailymotion.com', 'kick.com', 'rumble.com', 'patreon.com', 'onlyfans.com', 'linktr.ee', 'beacons.ai', 'bio.link']],
  ['Documentación', ['wikipedia.org', 'developer.mozilla.org', 'stackoverflow.com', 'stackexchange.com', 'medium.com', 'dev.to', 'readthedocs.io', 'readthedocs.org', 'w3schools.com', 'geeksforgeeks.org', 'freecodecamp.org', 'arxiv.org', 'researchgate.net', 'academia.edu']],
];
const PALABRAS_CATEGORIA = [
  ['Curso', /\b(curso|clase|aprende|aprender|tutorial|leccion|diplomado|capacitacion|entrenamiento|masterclass|escuela|academia)\b/],
  ['Herramienta', /\b(herramienta|app|aplicacion|software|prueba|descarga|descargar|instala|plataforma|editor|generador)\b/],
  ['Tienda', /\b(tienda|compra|comprar|oferta|descuento|precio|envio|producto|carrito|venta)\b/],
  ['Red social', /\b(sigueme|siguenos|comunidad|grupo|canal|perfil|redes|instagram|tiktok|facebook)\b/],
  ['Documentación', /\b(documentacion|docs|articulo|guia|referencia|lee|leer|manual|blog)\b/],
];
// ¿El dominio está en las listas de categorías? (confianza de voz: un
// dominio desconocido oído en voz queda media aunque Whisper lo escriba
// literal — puede ser un dictado mal oído, p. ej. «gira.com»).
export function esDominioConocido(dominio) {
  const d = String(dominio || '').toLowerCase().replace(/^www\./, '');
  if (d.startsWith('docs.') || d.includes('.docs.')) return true;
  return DOMINIOS_CATEGORIA.some(([, dominios]) => dominios.some((x) => d === x || d.endsWith('.' + x)));
}
function sinAcentos(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }

// Categoría de un sitio: dominio conocido manda; si no, palabras del
// contexto (una sola clara; empate → orden de la tabla); si no, Otro.
// Nunca se inventa. Con categorias personalizadas, si la categoría
// clasificada ya no existe en la lista, cae a «Otro» si existe o a la
// última de la lista.
export function clasificarCategoria(dominio, contexto = '', categorias = CATEGORIAS_ENLACES_DEFECTO) {
  const d = String(dominio || '').toLowerCase().replace(/^www\./, '');
  let cat = null;
  if (d.startsWith('docs.') || d.includes('.docs.')) cat = 'Documentación';
  if (!cat) for (const [nombre, dominios] of DOMINIOS_CATEGORIA) {
    if (dominios.some((x) => d === x || d.endsWith('.' + x))) { cat = nombre; break; }
  }
  if (!cat) {
    const ctx = sinAcentos(contexto);
    for (const [nombre, re] of PALABRAS_CATEGORIA) if (re.test(ctx)) { cat = nombre; break; }
  }
  if (!cat) cat = 'Otro';
  const lista = Array.isArray(categorias) && categorias.length ? categorias : CATEGORIAS_ENLACES_DEFECTO;
  if (lista.includes(cat)) return cat;
  return lista.includes('Otro') ? 'Otro' : lista[lista.length - 1];
}

// Lo que nunca entra: la plataforma sola, el propio video y el canal del
// autor. `propias` = URLs normalizadas del propio video/canal (de la
// descripción/metadatos); `idPropio` = id del video en su red.
const PLATAFORMAS_SOLAS = new Set(['youtube.com', 'youtu.be', 'instagram.com', 'facebook.com', 'tiktok.com', 'x.com', 'twitter.com', 'open.spotify.com', 'spotify.com', 'threads.net', 'twitch.tv']);
export function esUrlIgnorable(url, { idPropio = null, propias = [] } = {}) {
  const n = normalizarUrl(url);
  if (!n) return true;
  const ruta = n.url.slice('https://'.length + n.dominio.length);
  if (PLATAFORMAS_SOLAS.has(n.dominio) && (ruta === '' || ruta === '/')) return true;
  if (propias.some((p) => normalizarUrl(p)?.url === n.url)) return true;
  const id = String(idPropio || '').replace(/^(igs:|bc:|ig:|fb:|sp:|tt:|vm:|dm:|ar:|ted:|x:|rd:|tw:|sc:|ka:|co:|ex:|pl:|cu:)/, '');
  if (id) {
    if ((n.dominio === 'youtube.com' && (ruta.startsWith('/watch') && new URL(n.url).searchParams.get('v') === id || ruta === '/shorts/' + id || ruta === '/live/' + id))) return true;
    if (n.dominio === 'youtu.be' && ruta === '/' + id) return true;
    if (n.dominio === 'instagram.com' && (ruta === '/reel/' + id || ruta === '/p/' + id || ruta === '/tv/' + id)) return true;
    if (n.dominio === 'facebook.com' && ((ruta.startsWith('/watch') && new URL(n.url).searchParams.get('v') === id) || ruta === '/reel/' + id)) return true;
    if (n.dominio === 'open.spotify.com' && ruta.endsWith('/' + id)) return true;
  }
  return false;
}

// Sitio canónico de un enlace promocionado (2026-12-14):
// videos distintos pueden promocionar el mismo sitio con rutas
// distintas; la lista no lo repite. La clave es el dominio sin
// www/móvil/idioma (es.pinterest.com = pinterest.com); las rutas se
// conservan como variantes `urls` de la única entrada del sitio.
const SUBDOMINIOS_SITIO = new Set(['www','m','mobile','es','en','pt','fr','de','it','ja','ko','zh','mx','ar','co','cl','pe','ve','uy','py','bo','ec','gt','cr','pa','do','pr']);
export function sitioDeDominio(dominio) {
  let host = String(dominio || '').toLowerCase().replace(/\.$/, '');
  const partes = host.split('.').filter(Boolean);
  while (partes.length > 2 && SUBDOMINIOS_SITIO.has(partes[0])) partes.shift();
  return partes.join('.') || host;
}
export function sitioDeUrl(url) {
  const n = normalizarUrl(url);
  return n ? sitioDeDominio(n.dominio) : null;
}
// URL representativa del sitio: raíz si existe; si no, la más corta.
export function urlRepresentativaSitio(urls, sitio) {
  const lista = [...new Set((urls || []).filter(Boolean))];
  const raiz = 'https://' + sitio;
  if (lista.includes(raiz)) return raiz;
  return lista.sort((a,b)=>a.length-b.length || a.localeCompare(b))[0] || raiz;
}

// Hash corto y estable de la URL normalizada (rutas PATCH/DELETE sin
// meter la URL en la ruta). cyrb53: suficiente para identificar, no es
// seguridad.
export function hashEnlace(url) {
  const s = String(url || '');
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

// Lista de categorías editada por el dueño: 1–12 nombres únicos de
// 1–30 caracteres sin / ni \. Devuelve la lista limpia o null.
export function normalizarCategorias(lista) {
  if (!Array.isArray(lista) || lista.length < 1 || lista.length > 12) return null;
  const out = [];
  for (const c of lista) {
    const nombre = String(c || '').trim().replace(/\s+/g, ' ');
    if (!nombre || nombre.length > 30 || /[/\\]/.test(nombre)) return null;
    if (out.some((x) => x.toLowerCase() === nombre.toLowerCase())) return null;
    out.push(nombre);
  }
  return out;
}

// Agrupa apariciones [{url, dominio, categoria, confianza, fuente,
// minutoSeg, alias?}] en UNA entrada por sitio canónico, con todas sus
// apariciones y variantes de ruta en `urls`. Confianza: alta si alguna
// aparición es alta o el sitio sale en 2+ fuentes. Categoría: la
// primera que no sea «Otro». Orden: primera vez.
export function agruparApariciones(apariciones) {
  const porSitio = new Map();
  for (const a of apariciones || []) {
    const n = normalizarUrl(a?.url);
    if (!n) continue;
    const sitio = sitioDeDominio(n.dominio);
    let e = porSitio.get(sitio);
    if (!e) {
      e = { url: n.url, urls: [], dominio: sitio, categoria: a.categoria || 'Otro', confianza: 'media', apariciones: [], ...(a.alias ? { alias: a.alias } : {}), ...(a.sinResolver ? { sinResolver: true } : {}) };
      porSitio.set(sitio, e);
    }
    if (!e.urls.includes(n.url)) e.urls.push(n.url);
    if (e.categoria === 'Otro' && a.categoria && a.categoria !== 'Otro') e.categoria = a.categoria;
    if (a.alias && !e.alias) e.alias = a.alias;
    e.apariciones.push({ url: n.url, fuente: a.fuente, minutoSeg: a.minutoSeg ?? null, confianza: a.confianza === 'alta' ? 'alta' : 'media' });
  }
  const out = [...porSitio.values()];
  for (const e of out) {
    e.urls.sort((a,b)=>a.length-b.length || a.localeCompare(b));
    e.url = urlRepresentativaSitio(e.urls, e.dominio);
    e.apariciones.sort((x, y) => (x.minutoSeg ?? 1e9) - (y.minutoSeg ?? 1e9));
    const fuentesPorUrl = new Map();
    for (const a of e.apariciones) { if (!fuentesPorUrl.has(a.url)) fuentesPorUrl.set(a.url, new Set()); fuentesPorUrl.get(a.url).add(a.fuente); }
    e.confianza = (e.apariciones.some((a) => a.confianza === 'alta') || [...fuentesPorUrl.values()].some((f) => f.size >= 2)) ? 'alta' : 'media';
    e.primeraVezSeg = e.apariciones.find((a) => a.minutoSeg != null)?.minutoSeg ?? null;
  }
  out.sort((x, y) => (x.primeraVezSeg ?? 1e9) - (y.primeraVezSeg ?? 1e9) || x.dominio.localeCompare(y.dominio));
  return out;
}

// Fusiona una lista global ya guardada (una entrada por URL, formato
// anterior) en una entrada por sitio: suma apariciones, une videos
// sin repetir y conserva variantes. Así /api/enlaces deja de mostrar
// duplicados al instante, sin esperar reconciliación.
export function fusionarEnlacesPorSitio(enlaces) {
  const porSitio = new Map();
  for (const e of enlaces || []) {
    const sitio = sitioDeUrl(e?.url) || sitioDeDominio(e?.dominio);
    if (!sitio) continue;
    const urls = [...(Array.isArray(e.urls) ? e.urls : []), e.url].filter(Boolean);
    let g = porSitio.get(sitio);
    if (!g) {
      g = { ...e, dominio: sitio, urls: [], variantes: [], aparicionesTotales: 0, videos: [] };
      porSitio.set(sitio, g);
    }
    for (const u of urls) if (!g.urls.includes(u)) g.urls.push(u);
    g.aparicionesTotales += Number(e.aparicionesTotales) || 0;
    if (e.confianza === 'alta') g.confianza = 'alta';
    if (e.categoriaManual) { g.categoria = e.categoria; g.categoriaManual = true; }
    else if (!g.categoriaManual && g.categoria === 'Otro' && e.categoria && e.categoria !== 'Otro') g.categoria = e.categoria;
    if (e.alias && !g.alias) g.alias = e.alias;
    if (e.sinResolver) g.sinResolver = true;
    const vistos = new Set(g.videos.map((v) => v.id));
    for (const v of e.videos || []) if (v?.id && !vistos.has(v.id)) { g.videos.push(v); vistos.add(v.id); }
    for (const u of urls) {
      let va = g.variantes.find((x) => x.url === u);
      if (!va) { va = { url: u, aparicionesTotales: 0, videos: [] }; g.variantes.push(va); }
      if (u === e.url) { va.aparicionesTotales += Number(e.aparicionesTotales) || 0; for (const v of e.videos || []) if (v?.id && !va.videos.some((x) => x.id === v.id)) va.videos.push(v); }
    }
  }
  const out = [...porSitio.values()];
  for (const g of out) {
    g.urls.sort((a,b)=>a.length-b.length || a.localeCompare(b));
    g.variantes.sort((a,b)=>(b.aparicionesTotales-a.aparicionesTotales)||a.url.length-b.url.length||a.url.localeCompare(b.url));
    g.url = g.urls.includes('https://' + g.dominio) ? 'https://' + g.dominio : (g.variantes[0]?.url || urlRepresentativaSitio(g.urls, g.dominio));
    g.hash = hashEnlace('sitio:' + g.dominio);
    if (!g.aparicionesTotales) g.aparicionesTotales = Math.max(1, g.videos.length);
  }
  return out;
}

// Orden de la lista global: categoría (en el orden de la lista editable)
// → apariciones totales (más primero) → dominio alfabético.
export function ordenarEnlacesGlobal(enlaces, categorias = CATEGORIAS_ENLACES_DEFECTO) {
  const orden = new Map((categorias || []).map((c, i) => [c, i]));
  return [...(enlaces || [])].sort((a, b) =>
    ((orden.get(a.categoria) ?? 99) - (orden.get(b.categoria) ?? 99)) ||
    ((b.aparicionesTotales || 0) - (a.aparicionesTotales || 0)) ||
    String(a.dominio).localeCompare(String(b.dominio)) ||
    String(a.url).localeCompare(String(b.url)));
}
