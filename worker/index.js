// Worker «videos-estudio»: Videos para estudiar (uso personal de el dueño).
//
//   GET  /                        la app (HTML + JS en línea, sin build)
//   GET  /sw.js                   service worker (caché interna sin conexión)
//   GET  /api/estado              público: ¿está vivo?
//   GET  /api/lista               pública: videos (listos + en cola), sin sesión;
//                                 ?carpeta=<nombre> filtra `videos` a esa
//                                 carpeta (export, p. ej. ?carpeta=Cursos);
//                                 misma forma {ok, videos, carpetas} y los
//                                 conteos de `carpetas` siguen completos.
//                                 ?limite=&desde= pagina `videos` (total y
//                                 siguiente en la respuesta). Con
//                                 ?audios=1 (Estados/DJ, 2026-12-15) filtra
//                                 en servidor a música lista con audio
//                                 (listo + tieneAudio + sin audioSinAudio;
//                                 solo-audio o género/Me gusta/Otros, Cursos
//                                 nunca), ordena por carpeta y título
//                                 (?orden=recientes|az|duracion para el DJ),
//                                 acepta ?q= (título/carpeta sin acentos,
//                                 tope 100), ?carpeta=, ?ids=a,b,c (tope
//                                 200, favoritos/recientes del DJ) y
//                                 paginación, y agrega `conteos` por
//                                 carpeta de TODO el criterio (antes de
//                                 carpeta/q) y `conteosFiltro` (después de
//                                 q, antes de carpeta), cada uno con
//                                 conteo y duración, para género/búsqueda
//                                 sin bajar la lista completa. Con
//                                 ?audios=1 y sin ?limite= el límite por
//                                 defecto es 60 (nunca la lista entera).
//                                 Sin ?audios=1, la respuesta es la de
//                                 siempre.
//                                 Los ids en URL pueden venir con
//                                 encodeURIComponent (sp%3A…): el «:»
//                                 codificado se acepta igual que el crudo
    //                                 precargada stale-while-revalidate (Cache API
    //                                 del borde + SW + localStorage en la página)
//                                 (cada video trae `carpeta`, y la respuesta
//                                 trae `carpetas` con conteos para el filtro;
//                                 cada video trae `partes` con
//                                 n/archivo/duracionSeg/tamano/inicioSeg cuando
//                                 las tiene (listo o en cola con partes ya
//                                 subidas) — un video sin `partes` es de una
//                                 sola parte)
//   GET  /api/cola                admin: la cola completa
//   POST /api/cola                admin {url[, calidad[, carpeta]]}: valida, extrae
//                                 el ID (YouTube, Instagram, Facebook,
//                                 TikTok, Vimeo, Dailymotion, Archive.org,
//                                 TED, X, Reddit, Twitch VOD/clip, Spotify,
//                                 SoundCloud; ver extraerVideo en util.js),
//                                 dedupe por ID y
//                                 lo deja en cola para la VM (próximo tick,
//                                 ≤5 min); ya NO dispara Actions (cola
//                                 estricta 2026-12-10).
//                                 Con {urls: [...], calidad[, carpeta]} encola varias
//                                 a la vez (tope 200 enlaces por lote, H3) y
//                                 responde {agregadas,
//                                 duplicadas, invalidas, ids, dispatch}.
//                                 calidad: 360p | 480p | 720p | 1080p | mejor
//                                 (defecto 720p; inválida → 720p).
//                                 soloAudio: true baja solo el audio como
//                                 MP3 (lote audio 2026-12-10): sin video,
//                                 sin partes; el ítem queda listo con
//                                 soloAudio y tieneAudio. Vale también en
//                                 {urls: [...]} (aplica a todo el lote).
//                                 modo (lote mejoras 2026-12-10): 'video'
//                                 (defecto) | 'solo-audio' | 'guardar'.
//                                 Sustituye a la casilla «Solo audio» del
//                                 formulario; soloAudio: true se mantiene
//                                 como alias de modo 'solo-audio'. Con
//                                 modo 'guardar' NO se crea cola ni índice:
//                                 solo se escribe historial/<id>.json con
//                                 guardado:true y visto:true (título
//                                 best-effort por oEmbed de YouTube, 5 s;
//                                 si no, titulo null) y la respuesta trae
//                                 guardadas como alias de agregadas.
//                                 Spotify (lote mejoras): un enlace de
//                                 Spotify se fuerza a solo-audio aunque el
//                                 modo diga video (salvo modo guardar, que
//                                 lo guarda en el historial) y la respuesta
//                                 lo avisa con forzadoSoloAudio: true.
//                                 SoundCloud igual (solo-audio forzado; un
//                                 set se expande en el descargador).
//                                 Cursos (lote 2026-12-12, corrección
//                                 el dueño): Khan, TED-Ed, Coursera, edX,
//                                 listas de YouTube, showcases de Vimeo y
//                                 colecciones-curso de Archive NO se
//                                 descargan: se guardan como ítem
//                                 'externo' en la carpeta Cursos y se ven
//                                 en la app con embed del origen o
//                                 abriendo el enlace. Sin cola ni R2.
//                                 Con carpeta:'Cursos' explícita vale
//                                 CUALQUIER enlace https (web genérica
//                                 MDN/docs/blogs, watch de YouTube,
//                                 charla TED…): ítem externo 'cu:'+hash
//                                 de la URL canónica, origen 'curso',
//                                 embed solo si YouTube/Vimeo/TED es
//                                 detectable y si no se abre el origen.
//                                 La carpeta manda sobre el modo (video,
//                                 solo-audio o guardar: nunca descarga)
//                                 y el Worker no hace fetch a la URL
//                                 genérica (oEmbed solo a orígenes
//                                 conocidos). titulo opcional (saneado,
//                                 ≤200) para sembrar «[Tema] Título» en
//                                 el alta simple; en lote {urls} no se
//                                 acepta (un título por enlace no cabe).
//                                 Sin carpeta Cursos, todo como siempre.
//   POST /api/videos/:id/voces     admin (Guardar voz 2026-12-11): guarda
//                                 un tramo {inicioSeg, finSeg, nombre,
//                                 consentimiento} (5–120 s, video listo
//                                 con audio) como muestra de voz en
//                                 Voces de tu biblioteca. Queda pendiente
//                                 en TU-BUCKET-VOCES
//                                 (privado/voces-pendientes/<id>.json);
//                                 el corredor la limpia y la deja en
//                                 voces/propias/<id>.mp3. Es solo la
//                                 muestra: no clona ni narra texto nuevo.
//   GET  /api/voces/pendientes     admin: voces pendientes (corredor).
//   GET  /api/voces/:id/original   admin: la nota de voz original subida
//                                 desde Voces (privado/, nunca pública).
//   POST /api/voces/:id/listo      admin {duracionSeg, tamano}: registra
//                                 la voz ya limpia en voces/propias/.
//   POST /api/voces/:id/error      admin {motivo}: marca la voz en error.
//   GET  /api/narraciones/pendientes admin (Clonación 2026-12-11): texto
//                                 nuevo por narrar con una voz clonada.
//   GET  /api/voces/:id/muestra    admin: la muestra limpia (referencia
//                                 para clonar) desde TU-BUCKET-VOCES.
//   POST /api/narraciones/:id/listo admin {duracionSeg, tamano}: registra
//                                 el audio y marca la voz tts clonada.
//   POST /api/narraciones/:id/error admin {motivo}: narración en error.
//   GET  /api/enlaces              público (lote enlaces 2026-12-11):
//                                 lista global sin duplicados por
//                                 categoría (editable) + categorias.
//   PUT  /api/enlaces/categorias   admin: lista de categorías en orden.
//   PATCH /api/enlaces/:hash/categoria
//                                 admin: corrige la categoría (manual,
//                                 sobrevive a re-extracción).
//   DELETE /api/enlaces/:hash      admin: borra y bloquea la URL.
//   GET  /api/videos/:id/enlaces   público: sitios del video con minuto
//                                 y fuente (el SW lo cachea).
//   POST /api/videos/:id/enlaces   admin: re-extraer/reintentar.
//   POST /api/videos/:id/enlaces/apariciones|listo|error
//                                 admin (descargador): acumula una
//                                 fuente (voz/pantalla/descripcion),
//                                 cierra y reconcilia la global, o
//                                 registra el fallo (3 intentos).
//   GET  /api/trabajo              admin (lote mejoras): {cola,
//                                 backfillAudio, momentos, subtitulos,
//                                 enlaces, voces, narraciones} — trabajo
//                                 pendiente para el vigía de la VM (cola
//                                 sin terminar, vídeos listos sin audio,
//                                 momentos pendientes).
//   POST /api/videos/:id/momentos  admin (lote mejoras): crea un momento
//                                 {inicioSeg, finSeg, titulo?} (5–600 s,
//                                 fin ≤ duración, <100 por vídeo, rango no
//                                 duplicado 409; un momento en error se
//                                 vuelve a pendiente al re-crearlo).
//   GET  /api/videos/:id/momentos  público (lote mejoras): lista los
//                                 momentos del vídeo.
//   GET  /api/momentos/pendientes  admin (lote mejoras): momentos en
//                                 pendiente, el más viejo primero.
//   POST /api/videos/:id/momentos/:rango/listo
//                                 admin (lote mejoras): el descargador
//                                 registra el clip tras subir mp4+mp3.
//   POST /api/videos/:id/momentos/:rango/error
//                                 admin (lote mejoras): marca el momento
//                                 en error (Reintentar = borrarlo y
//                                 volverlo a crear).
//   DELETE /api/videos/:id/momentos/:rango
//                                 admin (lote mejoras): borra mp4+mp3+json
//                                 del momento (no toca el vídeo).
//   GET  /momento/:videoId/:rango  público (lote mejoras): el mp4 del clip,
//                                 con Range igual que /video/:id.
//   GET  /momento/:videoId/:rango/audio
//                                 público (lote mejoras): el mp3 del clip,
//                                 con Range. Se escucha DENTRO de la app,
//                                 sin descarga (decisión el dueño
//                                 2026-12-10 19:08).
//                                 carpeta: nombre de carpeta elegido (el
//                                 override manual); si no viene, la carpeta
//                                 automática por origen (YouTube /
//                                 Instagram / Facebook, ver carpetaPorOrigen
//                                 en util.js; se crea si no existe).
//                                 dispatch: 'vm' cuando el corredor VM está
//                                 activo (siempre, salvo que se quite el
//                                 flag VE_CORREDOR_VM); 'ok' | 'skipped' |
//                                 'failed' solo quedan para el modo previo
//                                 con el flag apagado.
//   POST /api/videos/:id/descargar admin: lo encola para la VM (próximo
//                                 tick, ≤5 min); ya NO dispara Actions
//                                 (cola estricta 2026-12-10: la VM es el
//                                 único corredor; si estaba en error lo
//                                 vuelve a pendiente con intentos 0)
//   POST /api/videos/:id/carpeta  admin {carpeta}: mueve el video de
//                                 carpeta (la crea si no existe)
//   GET  /api/carpetas            pública: carpetas con conteos
//   POST /api/carpetas            admin {nombre}: crea una carpeta
//   POST /api/carpetas/renombrar  admin {actual, nuevo}: renombra una
//                                 carpeta (mueve sus videos)
//   DELETE /api/carpetas/:nombre  admin: elimina la carpeta; sus videos
//                                 pasan a la carpeta por defecto 'General'
//   POST /api/videos/:id/listo    admin {titulo, duracionSeg, tamano[, partes]
//                                 [, autor/uploader, autorUsuario/uploader_id]]}:
//                                 el autor es opcional (Ideas IG 2026-12-14):
//                                 se sanea a autor/autorUsuario en el índice
//                                 y /api/lista lo expone; también vale en
//                                 /progreso. Sin autor no cambia nada. Lo usa el
//                                 descargador tras subir el mp4 a R2; re-verifica
//                                 los topes y que el objeto exista. Con `partes`
//                                 [{n, archivo, duracionSeg, tamano, inicioSeg}]
//                                 verifica cada parte en R2 (cada una <300 MiB,
//                                 total ≤4 GB, duración total ≤240 min) y la
//                                 guarda en el índice; sin `partes` es un video
//                                 de una sola parte (videos/<id>.mp4).
//                                 Audio (lote 2026-12-10): con
//                                 {tamanoAudio, duracionAudioSeg} verifica que
//                                 videos/<id>/audio.mp3 esté en R2 y guarda
//                                 tieneAudio; con {sinAudio: true} registra que
//                                 el video no tiene pista de audio (audioSinAudio).
//                                 Con {soloAudio: true} no exige mp4 ni
//                                 partes: exige el mp3, y tamano/duracionSeg
//                                 son los del audio (el ítem queda listo sin
//                                 video: partes []).
//   POST /api/videos/:id/audio/listo admin {tamanoAudio, duracionAudioSeg} | {sinAudio: true}:
//                                 registra el audio de un video YA listo
//                                 (backfill del descargador): verifica que
//                                 videos/<id>/audio.mp3 esté en R2 (o marca
//                                 audioSinAudio si no hay pista). 404 si el
//                                 video no está en la lista, 409 si aún no
//                                 está listo, 410 si tiene lápida.
//   POST /api/videos/:id/audio/error admin {motivo}: el backfill de audio falló;
//                                 a los 3 intentos deja de reintentarse solo.
//   POST /api/videos/:id/subtitulos/listo
//                                 admin {parte, idioma[, sinVoz]} (lote
//                                 subtítulos 2026-12-11): registra una
//                                 parte transcrita en la VM (Whisper base,
//                                 idioma detectado automáticamente, nunca
//                                 forzado). Verifica que el VTT esté en R2
//                                 (videos/<id>/subtitulos.vtt en una sola
//                                 parte; videos/<id>/subtitulos-parte-NN.vtt
//                                 por parte en un video partido) y actualiza
//                                 tieneSubtitulos/subtitulosPartes en el
//                                 índice. 404/409/410/422 como /audio/listo.
//   POST /api/videos/:id/subtitulos/error
//                                 admin {motivo}: suma un intento fallido
//                                 (subtitulosIntentos; el backfill deja de
//                                 reintentar a los 3).
//   POST /api/videos/:id/error    admin {motivo}: marca la cola en error (reintento
//                                 en la siguiente corrida del descargador,
//                                 hasta VE_ERROR_MAX_RUNS corridas fallidas)
//   POST /api/videos/:id/progreso admin {porcentaje[, partes][, tomar]}: el descargador reporta el %
//                                 de descarga (0–100, o null si no se conoce el
//                                 tamaño); la cola queda en estado 'descargando'.
//                                 `tomar` (id de la corrida) aparta el ítem al
//                                 empezar: 409 si otra corrida viva ya lo tiene.
//                                 `partes` (opcional) son las partes YA SUBIDAS
//                                 a R2 [{n, archivo, duracionSeg, tamano,
//                                 inicioSeg}]: quedan en la entrada de cola
//                                 para que la siguiente corrida las reutilice
//                                 sin re-descargarlas (reanudación por partes).
//   GET  /api/historial           admin: el historial de videos vistos
//                                 (todos los que alguna vez quedaron listos),
//                                 ordenado por ultimaVez desc. Expone
//                                 guardado:true por entrada (lote mejoras:
//                                 solo se guardó como visto, sin descargar).
//   POST /api/historial/:id/visto admin: marca el video como visto
//                                 (lo llama la página al arrancar el play)
//   DELETE /api/historial/:id     admin: quita un video del historial (no
//                                 toca lista, cola, mp4 ni lápidas)
//   DELETE /api/videos/:id        admin: borra mp4 + miniatura + cola + índice
//                                 (NO borra el historial: el video borrado
//                                 sigue preguntando al volver a pegarlo)
//   POST /api/migracion/carpetas-por-origen
//                                 admin: migración única (lote 2026-12-10):
//                                 mueve a su carpeta por origen los videos
//                                 que están en 'General' (los 7 de YouTube
//                                 existentes van a 'YouTube'); idempotente,
//                                 devuelve {movidos, porCarpeta, total}
//   POST /api/limpieza            admin: borra las lápidas borrado/<id>.json
//                                 con fecha de más de 30 días (tope 500 por
//                                 llamada); las sin fecha válida se conservan
//                                 y se cuentan aparte (P1-1)
//   GET  /video/:id               el mp4 de R2, con Range (206 + content-range)
//   GET  /video/:id/parte/:n      la parte n del video (videos/<id>/parte-NN.mp4),
//                                 con Range igual que /video/:id
//   GET  /video/:id/audio         el mp3 de R2 (videos/<id>/audio.mp3, lote
//                                 audio 2026-12-10), con Range igual que
//                                 /video/:id (206 + content-range)
//   GET  /video/:id/subtitulos    el VTT completo (videos/<id>/subtitulos.vtt,
//                                 lote subtítulos 2026-12-11), text/vtt.
//   GET  /video/:id/parte/:n/subtitulos
//                                 el VTT de la parte n (tiempos relativos a
//                                 la parte, para el <track> del reproductor
//                                 partido).
//   GET  /miniatura/:id           la miniatura de R2
//   HEAD en las rutas de lectura (/, /api/lista, /video/:id, su audio y
//   partes, /miniatura/:id, /momento/:videoId/:rango y su audio): como
//   el GET, sin cuerpo (arreglo MEDIA 2026-12-11).
//
// Admin: cabecera x-admin-key = secreto ADMIN_KEY del Worker (el desplegador lo
// pone desde el secreto del repo ADMIN_KEY; la página lo pide una vez y
// lo guarda en localStorage 'videos-estudio-llave').
// Sin conexión: NO hay botón de descarga ni forma de guardar el archivo. El SW
// guarda en su caché interna el video mientras se ve (como guarda la
// canción al sonar); sin conexión se reproduce desde esa caché. Al terminar de
// verlo NO se borra nada: el video se queda en la lista para repasar y solo
// se borra con Borrar (DELETE /api/videos/:id).
// Los términos de YouTube, Instagram y Facebook solo permiten descargar
// por sus funciones oficiales offline; esto es para uso personal de estudio.
// Instagram (lote 2026-12-10): valen reels y publicaciones con vídeo
// (/reel/, /p/, /tv/, instagr.am/p/); las historias y las cuentas
// privadas necesitan iniciar sesión y no se pueden descargar sin login.
// Facebook (lote 2026-12-10): valen videos públicos (/watch/?v=, /reel/,
// /videos/, /<usuario>/videos/, fb.watch/); los que piden inicio de
// sesión o son privados no se pueden descargar sin login (el descargador
// los marca con el mensaje claro, ver esErrorLoginFacebook en util.js).
// Spotify (lote mejoras 2026-12-10): valen canciones, álbumes, listas y
// episodios (open.spotify.com/track|album|playlist|episode|show y URIs
// spotify:<tipo>:<id>); Spotify no entrega audio directo, así que el
// descargador busca el audio en YouTube por metadatos y solo trae el
// audio como MP3 (modo forzado a solo-audio). Sin login de usuario: la
// API de Spotify se usa con credenciales de cliente solo en la VM.
//
// R2 (bucket videos-estudio-media, binding MEDIOS):
//   index.json            {version, videos: [{id, titulo, duracionSeg, tamano, estado, fecha, calidad, carpeta, origen, url, partes, soloAudio, tieneAudio, tamanoAudio, duracionAudioSeg, audioSinAudio, ...}]}
//                         version: entero que sube en cada cambio (P1-2); los
//                         docs viejos sin version valen 0. No se expone en
//                         /api/lista: los videos salen como hoy. calidad es
//                         la elegida al encolar (360p|480p|720p|mejor,
//                         defecto 720p); /api/lista sí la expone. partes es
//                         el array de partes del video partido (lote partes
//                         2026-12-10); los videos de antes del lote no lo
//                         traen y valen una sola parte (videos/<id>.mp4).
//                         Audio (lote 2026-12-10): soloAudio (el ítem es
//                         solo audio: sin mp4 ni partes; tamano y
//                         duracionSeg son los del mp3), tieneAudio (el mp3
//                         está en R2 y registrado), tamanoAudio /
//                         duracionAudioSeg (medidos del mp3 real),
//                         audioSinAudio (se intentó extraer y el video no
//                         tiene pista de audio: el backfill no lo reintenta).
//                         /api/lista expone los cuatro; un video viejo sin
//                         ellos vale tieneAudio false y sin audioSinAudio.
//                         Mejoras (lote 2026-12-10): origen también puede
//                         ser 'spotify' (id `sp:<id>`, solo-audio forzado;
//                         la resolución de metadatos y el emparejamiento
//                         con YouTube los hace el descargador, nunca el
//                         Worker). La entrada de cola de un Spotify guarda
//                         además spotifyUrl (la URL pegada) y spotifyTipo
//                         (track|album|playlist|episode|show).
//                         origen es 'youtube', 'instagram', 'facebook' o
//                         'spotify' (lote IG 2026-12-10, lote FB
//                         2026-12-10, lote mejoras Spotify; en
//                         entradas viejas sin origen vale 'youtube' salvo
//                         id con prefijo 'ig:', 'fb:' o 'sp:'); url es la canónica
//                         del vídeo (la que se usó para descargarlo).
//   momentos/<videoId>/<rango>.mp4  el clip del momento (vídeo + audio)
//   momentos/<videoId>/<rango>.mp3  el audio del clip (misma extracción
//                         libmp3lame 128k del lote de audio)
//   momentos/<videoId>/<rango>.json {videoId, rango, inicioSeg, finSeg,
//                         titulo, duracionSeg, tamano, tamanoAudio,
//                         estado: pendiente|listo|error, motivo, fecha}
//                         (lote mejoras 2026-12-10). Los momentos NO tocan
//                         index.json: viven en sus propios objetos.
//                         <rango> = <inicioSeg>-<finSeg> con 4 dígitos
//                         mínimo (0120-0180). Sin descarga para el usuario:
//                         se ven y se escuchan dentro de la app.
//   cola/<id>.json        {id, url, origen, estado: pendiente|descargando|listo|error, fecha, intentos, motivo, porcentaje, actualizado, ultimoIntento, calidad, carpeta, partes}
//                         ultimoIntento: {cuando, estado: ok|skipped|failed|vm, motivo?} — último intento de disparo (estrés 2026-12-09, M1)
//                         carpeta: nombre de carpeta (defecto 'General';
//                         ausente en entradas viejas = 'General').
//   carpetas.json         {carpetas: [{nombre, fecha}]} — carpetas creadas
//                         por el usuario (la de defecto 'General' es
//                         virtual: siempre existe, no se guarda aquí ni se
//                         puede renombrar o borrar).
//   historial/<id>.json   {id, origen, url, titulo, duracionSeg, tamano,
//                         calidad, carpeta, primeraVez, ultimaVez, veces,
//                         visto, ultimoVisto} — un objeto por video que
//                         alguna vez quedó listo (lote historial 2026-12-10).
//                         Lo escribe el Worker en /listo (nunca el
//                         descargador); DELETE /api/videos/:id NO lo toca.
//                         primeraVez/ultimaVez: fecha del /listo que creó
//                         la entrada / del último que la refrescó. veces:
//                         ciclos completos de descarga (solo sube cuando el
//                         video pasa de "no estaba en la lista" a listo, no
//                         en reintentos de postListo). visto/ultimoVisto:
//                         lo marca POST /api/historial/:id/visto al
//                         reproducir. carpeta: copia informativa del
//                         momento del /listo. origen: 'youtube',
//                         'instagram', 'facebook' o 'spotify' (lote
//                         mejoras). guardado (lote mejoras 2026-12-10):
//                         true si la entrada se creó con modo 'guardar'
//                         (no se descargó nada; visto:true desde el
//                         principio). No caduca.
//   dispatch/ultimo.json  {fecha}: marca del último disparo al descargador (freno de 120 s)
//   videos/<id>.mp4       el video (mejor mp4 ≤720p) — videos de una sola parte
//   videos/<id>/parte-NN.mp4  cada parte de un video partido (NN = 01, 02, …;
//                         lote partes 2026-12-10: cada parte <300 MiB, tope
//                         de subida de wrangler; el índice guarda `partes`
//                         con n/archivo/duracionSeg/tamano/inicioSeg)
//   videos/<id>/audio.mp3  el audio del video como MP3 (lote audio
//                         2026-12-10): lo extrae el descargador en la VM con
//                         ffmpeg desde el mp4 ya bajado (el Worker no puede
//                         correr ffmpeg) y lo sube a R2; en un ítem solo-audio
//                         es el único archivo (no hay mp4). Lo sirve
//                         GET /video/:id/audio con Range.
//   videos/<id>/subtitulos.vtt  subtítulos WebVTT del video completo
//                         (lote subtítulos 2026-12-11): los transcribe la
//                         VM con faster-whisper base (CPU int8, idioma
//                         detectado automáticamente, NUNCA forzado) desde
//                         el audio.mp3 ya extraído, UNA parte por corrida
//                         tras el backfill de audio. Solo se guarda el
//                         VTT: la transcripción NO se conserva (decisión
//                         2026-12-10; la misma pasada alimenta
//                         después la extracción de enlaces, gancho en
//                         scripts/transcribir-subtitulos.py).
//                         En un video partido, cada parte tiene además
//                         videos/<id>/subtitulos-parte-NN.vtt con tiempos
//                         relativos a la parte (el reproductor reproduce
//                         parte a parte y el <track> necesita tiempos de
//                         la parte); subtitulos.vtt es la unión con
//                         tiempos absolutos cuando todas las partes están.
//                         Índice: tieneSubtitulos (todas las partes),
//                         subtitulosPartes [n…] (partes ya transcritas),
//                         subtitulosIdioma (detectado),
//                         subtitulosSinVozPartes [n…] (partes sin voz:
//                         VTT vacío, esa parte no se reintenta ni se
//                         muestra; las demás siguen su curso) y
//                         subtitulosSinVoz (true solo si TODAS las
//                         partes están sin voz),
//                         subtitulosIntentos/subtitulosMotivo (fallos del
//                         backfill; a los 3 intentos deja de reintentar).
//                         /api/lista los expone; un video viejo sin ellos
//                         vale tieneSubtitulos false y subtitulosPartes [].
//                         Un ítem solo-audio (Spotify incluido) y un video
//                         sin pista de audio no llevan subtítulos.
//   enlaces/<id>.json     sitios promocionados del video (lote enlaces
//                         2026-12-11): {id, estado, fuentesHechas,
//                         vozPartes, apariciones: [{url, dominio,
//                         categoria, confianza, fuente, minutoSeg}]};
//                         la transcripción NO se guarda (transitoria
//                         en la VM), ni fotogramas ni descripción.
//   enlaces.json          índice global sin duplicados {categorias,
//                         enlaces: [{url, dominio, hash, categoria,
//                         categoriaManual, confianza,
//                         aparicionesTotales, videos: [{id, titulo}]}]}
//   enlaces-bloqueados.json {urls: [...]} borradas por el dueño: nunca
//                         vuelven ni en re-extracción.
//   enlaces-manuales.json {url: categoria} corregidas a mano: viven
//                         FUERA de la global (como los bloqueados) para
//                         sobrevivir aunque el sitio salga de la global
//                         al re-extraer su único video (o falle).
//   videos/<id>.jpg       la miniatura
const INDEX_KEY = 'index.json';

// Precarga de lista (2026-12-11, «se queda parado»): /api/lista se sirve
// stale-while-revalidate desde la Cache API del borde. La respuesta
// guardada lleva x-ve-generada; si tiene más de LISTA_FRESCA_MS se sirve
// igual y se regenera en fondo (waitUntil). Toda mutación que toca la
// lista (mutarCola, actualizarIndice, mutarCarpetas, borrar de la cola)
// invalida la copia: el siguiente /api/lista regenera. Sin Cache API
// (pruebas locales) se genera siempre, como antes.
const LISTA_CACHE_CLAVE = 'https://videos-estudio.internal/api/lista';
const LISTA_FRESCA_MS = 20000;
let listaCambios = 0; // sube con cada cambio: ver refrescar en responderLista
let listaMemoria = null; // {env, cuando, cuerpo} del isolate (respaldo SWR; por env: las suites usan varios)
function invalidarListaCache() {
  listaCambios++;
  listaMemoria = null;
  try {
    const c = globalThis.caches?.default;
    if (c) c.delete(LISTA_CACHE_CLAVE).catch(() => {});
  } catch { /* sin Cache API: nada que invalidar */ }
}

// content-length explícito: un HEAD a /api/lista (arreglo MEDIA
// 2026-12-11) responde como el GET pero sin cuerpo, y la cabecera tiene
// que decir el tamaño que el GET habría mandado.
const json = (datos, estado = 200, cabeceras = {}) => {
  const cuerpo = JSON.stringify(datos);
  return new Response(cuerpo, { status: estado, headers: { 'content-type': 'application/json;charset=utf-8', 'cache-control': 'no-store', 'content-length': String(new TextEncoder().encode(cuerpo).length), ...cabeceras } });
};
const error = (estado, mensaje, extra = {}) => json({ ok: false, error: mensaje, ...extra }, estado);
const SEGURIDAD = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin', 'x-frame-options': 'DENY' };
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS', 'access-control-allow-headers': 'content-type, x-admin-key', 'access-control-max-age': '86400' };

import { MAX_DURACION_SEG, MAX_BYTES, MAX_PARTE_BYTES, extraerIdYoutube, extraerVideo, esHistoriaInstagram, origenDeId, urlCanonica, fmtDuracion, fmtTamano, parseRange, parseRangeR2, normalizarCalidad, CALIDADES, CARPETA_DEFECTO, normalizarCarpeta, carpetaODefecto, carpetaPorOrigen, carpetaParaVideo, CARPETA_CURSOS, esSoloAudioForzado, motivoEnlaceRechazado, tituloDesdeSlug, embedUrlParaVideo, extraerCurso, normalizarTituloCurso, archivoParte, normalizarPartes, parseSpotify, rangoMomento, validarMomento, MOMENTO_MAX_POR_VIDEO, validarVoz, normalizarConsentimiento, nombreVozValido, CATEGORIAS_ENLACES_DEFECTO, normalizarUrl, clasificarCategoria, esUrlIgnorable, hashEnlace, normalizarCategorias, agruparApariciones, ordenarEnlacesGlobal, separarEnlaces, sitioDeDominio, sitioDeUrl, fusionarEnlacesPorSitio, urlRepresentativaSitio } from './util.js';

// --- R2 --------------------------------------------------------------------
const COMO_JSON = { httpMetadata: { contentType: 'application/json' } };
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
// Leer un JSON de R2 junto con el objeto leído (`previo`), que hace falta
// para escribir encima sin pisar a nadie. No existir es normal (datos null);
// existir y no poder leerse (conexión cortada, archivo dañado) NO es lo mismo
// que estar vacío: antes se trataba igual y la siguiente escritura guardaba
// el documento casi en blanco (índice, carpetas o categorías perdidos).
async function leerJsonR2(bucket, clave) {
  const previo = await bucket.get(clave);
  if (!previo) return { previo: null, datos: null };
  try { return { previo, datos: await previo.json() }; }
  catch (e) {
    const fallo = new Error(`No se pudo leer ${clave} y no se va a sobrescribir. Reintenta.`);
    fallo.danado = e instanceof SyntaxError; // JSON roto, no una lectura cortada
    throw fallo;
  }
}
// Documentos de un solo video (cola, historial, momento, enlaces): si el JSON
// está roto de verdad ya no hay nada que salvar y se puede volver a crear;
// una lectura cortada sí se propaga.
async function leerSuelto(bucket, clave) {
  try { return await leerJsonR2(bucket, clave); }
  catch (e) { if (e.danado) return { previo: null, datos: null, roto: true }; throw e; }
}
// Escribir solo si el objeto sigue como se leyó (etag), o solo si sigue sin
// existir. Si otro escribió en medio lanza Cruce y conReintentos repite la
// operación entera sobre los datos nuevos. Un almacén sin etag (los falsos de
// las suites viejas) escribe directo, como antes.
class Cruce extends Error {}
async function ponerSiIgual(bucket, clave, previo, datos, opciones = COMO_JSON) {
  const onlyIf = !previo ? { etagDoesNotMatch: '*' } : previo.etag ? { etagMatches: previo.etag } : null;
  const r = await bucket.put(clave, JSON.stringify(datos), onlyIf ? { ...opciones, onlyIf } : opciones);
  if (r === null) throw new Cruce(`${clave} cambió a mitad de la escritura (reintentos agotados).`);
  return r;
}
const MAX_REINTENTOS_CRUCE = 8;
async function conReintentos(fn) {
  for (let intento = 1; ; intento++) {
    try { return await fn(); }
    catch (e) {
      if (!(e instanceof Cruce) || intento >= MAX_REINTENTOS_CRUCE) throw e;
      await esperar(15 * intento * (0.5 + Math.random()));
    }
  }
}
async function leerIndiceR2(env) {
  const { previo, datos: d } = await leerJsonR2(env.MEDIOS, INDEX_KEY);
  if (!previo) return { previo, doc: { version: 0, videos: [] } };
  if (!Array.isArray(d?.videos)) throw new Error(`No se pudo leer ${INDEX_KEY} y no se va a sobrescribir. Reintenta.`);
  // Docs viejos sin version valen 0 (P1-2).
  return { previo, doc: { ...d, version: Number.isInteger(d.version) ? d.version : 0, videos: d.videos } };
}
async function leerIndice(env) {
  return (await leerIndiceR2(env)).doc;
}
// Índice a prueba de isolates (P1-2): cada mutación lee la base V, muta y
// escribe V+1 SOLO si el objeto sigue siendo el que se leyó (onlyIf con su
// etag; R2 lo comprueba y escribe de forma atómica). Si otro isolate escribió
// en medio, R2 no escribe, se espera un poco y se repite sobre la base nueva;
// agotados los intentos se lanza el error que el handler convierte en 500.
// Sin cambio (mutar devuelve false) no se escribe ni sube versión. Se usa
// DENTRO de withIndice, que evita choques dentro del mismo isolate.
// Hasta 2026-12-22 no se comparaba el etag: dos /listo cruzados dejaban solo
// uno y el otro video desaparecía de la lista con su archivo ya subido. La
// relectura con `verificar` queda para almacenes que no devuelven etag.
const MAX_INTENTOS_INDICE = 8;
async function actualizarIndice(env, mutar, verificar) {
  for (let intento = 1; intento <= MAX_INTENTOS_INDICE; intento++) {
    const { previo, doc } = await leerIndiceR2(env);
    const versionBase = doc.version;
    if (!mutar(doc)) return { cambiado: false, version: versionBase };
    doc.version = versionBase + 1;
    doc.actualizado = new Date().toISOString();
    try {
      const escrito = await ponerSiIgual(env.MEDIOS, INDEX_KEY, previo, doc);
      invalidarListaCache();
      if (escrito?.etag) return { cambiado: true, version: versionBase + 1 };
      const releido = await leerIndice(env);
      if (releido.version === versionBase + 1 && verificar(releido)) return { cambiado: true, version: versionBase + 1 };
    } catch (e) { if (!(e instanceof Cruce)) throw e; }
    if (intento < MAX_INTENTOS_INDICE) await esperar(25 * intento * (0.5 + Math.random()));
  }
  throw new Error('El índice cambió a mitad de la escritura (reintentos agotados).');
}
// Lápidas de borrado: borrarVideo deja `borrado/<id>.json`. Sin lápida, un
// /listo o /error que llegue tarde (el descargador ya había leído la cola
// antes del borrado) resucitaría el video: es el zombi de «borrar a mitad
// de descarga». Con lápida, /listo y /error devuelven 410. Volver a añadir
// el video por POST /api/cola quita la lápida (el usuario lo quiere de nuevo).
async function hayLapida(env, id) {
  return Boolean(await env.MEDIOS.head(`borrado/${id}.json`));
}
async function quitarLapida(env, id) {
  await env.MEDIOS.delete(`borrado/${id}.json`);
}
// --- Historial de videos vistos (lote historial 2026-12-10) --------------
// Un objeto R2 por video: historial/<id>.json. El historial recuerda todo
// video que alguna vez quedó listo, aunque ya no esté en la lista, para
// preguntar antes de volver a bajarlo. No es una lápida (no caduca, no lo
// toca DELETE /api/videos/:id) ni el índice (sobrevive al borrado).
const HISTORIAL_PREFIX = 'historial/';
async function leerHistorial(env, id) {
  return (await leerSuelto(env.MEDIOS, `historial/${id}.json`)).datos;
}
// Leer, cambiar y escribir sin pisar a quien escriba en medio: `fn` recibe la
// entrada actual (o null) y devuelve la nueva, o null para no tocar nada.
// Devuelve lo escrito, o null si no hubo cambio.
async function mutarSuelto(bucket, clave, fn, opciones) {
  return conReintentos(async () => {
    const { previo, datos, roto } = await leerSuelto(bucket, clave);
    const nueva = await fn(datos);
    if (!nueva) return null;
    if (roto) await bucket.delete(clave);
    await ponerSiIgual(bucket, clave, previo, nueva, opciones ? opciones(nueva) : COMO_JSON);
    return nueva;
  });
}
const mutarHistorial = (env, id, fn) => mutarSuelto(env.MEDIOS, `historial/${id}.json`, fn);
// Resumen que viaja en el 409 de repetido y en repetidos[]: solo lo que el
// diálogo necesita (título, cuándo fue la última vez, cuántas veces, si se
// vio). Nunca se reconstruye el título desde el id.
function resumenHistorial(h) {
  return { titulo: h.titulo || ('Video ' + h.id), ultimaVez: h.ultimaVez || null, veces: Number(h.veces) || 1, visto: h.visto === true };
}
// Lectura R2 en paralelo acotado (arreglo 2026-12-11 lista lenta):
// listarCola leía cada entrada en serie; con 269 en cola /api/lista
// tardaba ~24 s y el frontend (timeout 15 s) se quedaba en «Cargando…».
// Concurrencia 25: mismo resultado y orden (se ordena al final donde
// aplica), sin abrir cientos de lecturas a la vez.
async function enParalelo(items, fn, concurrencia = 25) {
  const out = new Array(items.length);
  let i = 0;
  async function obrero() {
    while (i < items.length) { const j = i++; out[j] = await fn(items[j], j); }
  }
  await Promise.all(Array.from({ length: Math.min(concurrencia, items.length) }, obrero));
  return out;
}
// Paginado (arreglo 2026-12-21): el historial creció a ~2,900 objetos y
// leerlos TODOS en una petición (un GET R2 por entrada) reventaba el
// límite de subrequests del Worker: 500 el 18/19/21 dic y timeout el 20,
// mientras /api/lista sí cargaba. Ahora cada petición lee UNA página de
// claves (tope 400) y devuelve `siguiente` (cursor R2) para la próxima;
// la vista acumula páginas y ordena por ultimaVez al final. Un borrado
// entre fases solo deja una entrada fantasma que se salta al leer (null).
const HISTORIAL_PAGINA_MAX = 400;
async function listarHistorial(env, cursor, limite) {
  const tope = Math.min(HISTORIAL_PAGINA_MAX, Math.max(1, Number(limite) || 250));
  const pagina = await env.MEDIOS.list({ prefix: HISTORIAL_PREFIX, cursor: cursor || undefined, limit: tope });
  const claves = (pagina.objects || []).map((o) => o.key);
  const out = (await enParalelo(claves, (key) => leerHistorial(env, key.slice(HISTORIAL_PREFIX.length, -5)))).filter(Boolean);
  const siguiente = pagina.truncated ? (pagina.cursor || null) : null;
  return { historial: out, truncado: Boolean(siguiente), siguiente };
}
// --- Momentos (lote mejoras 2026-12-10) -----------------------------------
// Un objeto R2 por momento: momentos/<videoId>/<rango>.json (+ .mp4 y .mp3
// cuando está listo). Los momentos NO tocan index.json ni la cola estricta:
// el corredor los procesa tras los pendientes y el backfill de audio.
const MOMENTOS_PREFIX = 'momentos/';
function claveMomento(videoId, rango) {
  return `momentos/${videoId}/${rango}`;
}
async function leerMomento(env, videoId, rango) {
  return (await leerSuelto(env.MEDIOS, `${claveMomento(videoId, rango)}.json`)).datos;
}
const mutarMomento = (env, videoId, rango, fn) => mutarSuelto(env.MEDIOS, `${claveMomento(videoId, rango)}.json`, fn);
// Todas las claves de un prefijo, de 1.000 en 1.000.
async function listarClaves(bucket, prefix) {
  const claves = [];
  let cursor;
  do {
    const pagina = await bucket.list({ prefix, cursor, limit: 1000 });
    for (const o of pagina.objects || []) claves.push(o.key);
    cursor = pagina.truncated ? pagina.cursor : null;
  } while (cursor);
  return claves;
}
async function listarMomentos(env, videoId) {
  const claves = await listarClaves(env.MEDIOS, `${MOMENTOS_PREFIX}${videoId}/`);
  const out = (await enParalelo(claves.filter((k) => k.endsWith('.json')), (key) =>
    leerMomento(env, videoId, key.slice(`${MOMENTOS_PREFIX}${videoId}/`.length, -5)))).filter(Boolean);
  out.sort((a, b) => (Number(a.inicioSeg) || 0) - (Number(b.inicioSeg) || 0));
  return out;
}
// Solo cuentan los momentos de videos que siguen en el índice: el corredor
// toma siempre el más viejo, y uno de un video ya borrado (no hay de dónde
// recortar) tapaba a todos los demás para siempre.
async function listarMomentosPendientes(env, indice) {
  const vivos = new Set(indice.videos.map((v) => v.id));
  const claves = await listarClaves(env.MEDIOS, MOMENTOS_PREFIX);
  const out = (await enParalelo(claves.filter((k) => k.endsWith('.json')), async (key) => {
    const resto = key.slice(MOMENTOS_PREFIX.length, -5);
    const barra = resto.indexOf('/');
    if (barra < 0 || !vivos.has(resto.slice(0, barra))) return null;
    const m = await leerMomento(env, resto.slice(0, barra), resto.slice(barra + 1));
    return m && m.estado === 'pendiente' ? m : null;
  })).filter(Boolean);
  out.sort((a, b) => String(a.fecha || '').localeCompare(String(b.fecha || '')));
  return out;
}
// --- Guardar voz (2026-12-11) --------------------------------------------
// Una voz guardada vive en TU-BUCKET-VOCES (binding BIBLIOTECA), no en
// el bucket de Videos-estudio: pendiente/error en
// privado/voces-pendientes/<id>.json (+ .bin si es nota de voz subida
// desde Voces; privado/ nunca se sirve por /m/ de tu biblioteca) y lista
// en voces/propias/<id>.{mp3,json}, un JSON por voz sin índice compartido.
// La muestra se escucha y se reutiliza como audio literal; tts queda
// sin-clonar: el Narrador no clona desde muestra ni narra texto nuevo.
const VOCES_PENDIENTES_PREFIX = 'privado/voces-pendientes/';
const VOCES_PROPIAS_PREFIX = 'voces/propias/';
// Clonación (2026-12-11): trabajos de narración en privado/ y audios en
// voces/narraciones/<voz>/<job>.mp3, todo en TU-BUCKET-VOCES. El motor
// es Chatterbox Multilingual en la VM (CPU, MIT código y pesos); aquí
// solo se reparte el trabajo y se registra el resultado.
const NARRACIONES_PREFIX = 'privado/narraciones-pendientes/';
const NARRACIONES_AUDIO_PREFIX = 'voces/narraciones/';
const PROVEEDOR_CLONACION = 'chatterbox-multilingual';
const ID_VOZ_RE = /^[A-Za-z0-9_-]{8,64}$/;
function nuevoIdVoz() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return 'voz-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
}
async function leerVozPendiente(env, id) {
  if (!env.BIBLIOTECA || !ID_VOZ_RE.test(id)) return null;
  const o = await env.BIBLIOTECA.get(`${VOCES_PENDIENTES_PREFIX}${id}.json`);
  if (!o) return null;
  try { return await o.json(); } catch { return null; }
}
async function escribirVozPendiente(env, entrada) {
  await env.BIBLIOTECA.put(`${VOCES_PENDIENTES_PREFIX}${entrada.id}.json`, JSON.stringify(entrada),
    { httpMetadata: { contentType: 'application/json' } });
}
async function listarVocesPendientes(env) {
  if (!env.BIBLIOTECA) return [];
  const claves = [];
  let cursor;
  do {
    const pagina = await env.BIBLIOTECA.list({ prefix: VOCES_PENDIENTES_PREFIX, cursor, limit: 1000 });
    for (const o of pagina.objects || []) claves.push(o.key);
    cursor = pagina.truncated ? pagina.cursor : null;
  } while (cursor);
  const out = (await enParalelo(claves.filter((k) => k.endsWith('.json')), async (key) => {
    const v = await leerVozPendiente(env, key.slice(VOCES_PENDIENTES_PREFIX.length, -5));
    return v && v.estado === 'pendiente' ? v : null;
  })).filter(Boolean);
  out.sort((a, b) => String(a.fecha || '').localeCompare(String(b.fecha || '')));
  return out;
}
function entradaVoz({ nombre, origen, consentimiento, formatoOriginal = null }) {
  return {
    id: nuevoIdVoz(), tipo: 'propia', nombre: nombre.trim(), origen,
    duracionSeg: null, tamano: null, fecha: new Date().toISOString(),
    estado: 'pendiente', motivo: null, formatoOriginal, consentimiento,
    tts: { voice_id: null, proveedor: null, estado: 'sin-clonar' },
  };
}
async function leerJsonbiblioteca(env, clave) {
  const o = await env.BIBLIOTECA.get(clave);
  if (!o) return null;
  try { return await o.json(); } catch { return null; }
}
async function listarNarracionesPendientes(env) {
  if (!env.BIBLIOTECA) return [];
  const claves = [];
  let cursor;
  do {
    const pagina = await env.BIBLIOTECA.list({ prefix: NARRACIONES_PREFIX, cursor, limit: 1000 });
    for (const o of pagina.objects || []) claves.push(o.key);
    cursor = pagina.truncated ? pagina.cursor : null;
  } while (cursor);
  const out = (await enParalelo(claves.filter((k) => k.endsWith('.json')), async (key) => {
    const n = await leerJsonbiblioteca(env, key);
    return n && n.estado === 'pendiente' && ID_VOZ_RE.test(n.id || '') && ID_VOZ_RE.test(n.vozId || '') ? n : null;
  })).filter(Boolean);
  out.sort((a, b) => String(a.fecha || '').localeCompare(String(b.fecha || '')));
  return out;
}
// --- Modos al agregar (lote mejoras 2026-12-10) ---------------------------
// `modo` decide el camino de POST /api/cola: 'video' (defecto, descarga
// el vídeo), 'solo-audio' (solo el MP3) o 'guardar' (solo historial, sin
// descarga). `soloAudio: true` se mantiene como alias de 'solo-audio'
// (compatibilidad con el lote de audio). Un modo inválido vale 'video'.
function normalizarModo(body) {
  if (body?.modo === 'solo-audio' || body?.modo === 'guardar' || body?.modo === 'video') return body.modo;
  if (body?.soloAudio === true) return 'solo-audio';
  return 'video';
}
// Spotify (contrato del lote descargador): una entrada nueva empieza en
// intentoBusqueda 0. Reintentar una entrada en error AVANZA el intento
// (0→1→2→0) para que el descargador pruebe el siguiente candidato de
// YouTube; el re-alta reconstruye la entrada y sin esto se perdería.
function intentoBusquedaSpotify(enCola, enIndice) {
  const previo = Number.isInteger(enCola?.intentoBusqueda) ? enCola.intentoBusqueda : 0;
  const esReintento = enCola?.estado === 'error' || enIndice?.estado === 'error';
  return esReintento ? (previo + 1) % 3 : previo;
}
// Título best-effort para un guardado (lote mejoras §5a): oEmbed público
// de YouTube, timeout 5 s, sin credenciales. Solo YouTube tiene oEmbed
// útil sin token; para Instagram/Facebook/Spotify devuelve null y la UI
// muestra «Video <id>». Nunca se inventa un título.
const OEMBED_TIMEOUT_MS = 5000;
async function tituloOEmbed(url) {
  const m = await metadatosOEmbed(url, 'youtube');
  return m?.titulo || null;
}
// Metadatos públicos best-effort sin descargar (cursos guardados y modo
// guardar, lote fuentes 2026-12-12): oEmbed de YouTube/Vimeo/TED/
// Dailymotion/SoundCloud y la API de metadatos de Archive.org. Timeout
// 5 s, sin credenciales; si falla, el llamador cae al título del slug.
// Devuelve {titulo, miniaturaUrl} o null. Nunca inventa un título.
async function metadatosOEmbed(url, origen) {
  const endpoints = {
    youtube: 'https://www.youtube.com/oembed?url=' + encodeURIComponent(url) + '&format=json',
    vimeo: 'https://vimeo.com/api/oembed.json?url=' + encodeURIComponent(url),
    ted: 'https://www.ted.com/services/v1/oembed.json?url=' + encodeURIComponent(url),
    dailymotion: 'https://www.dailymotion.com/services/oembed?url=' + encodeURIComponent(url) + '&format=json',
    soundcloud: 'https://soundcloud.com/oembed?format=json&url=' + encodeURIComponent(url),
  };
  try {
    if (origen === 'archive') {
      const ident = new URL(url).pathname.split('/').filter(Boolean)[1];
      if (!ident) return null;
      const r = await fetch('https://archive.org/metadata/' + encodeURIComponent(ident), { signal: AbortSignal.timeout(OEMBED_TIMEOUT_MS) });
      if (!r.ok) return null;
      const d = await r.json();
      const t = typeof d?.metadata?.title === 'string' ? d.metadata.title.trim() : '';
      return t ? { titulo: t.slice(0, 200), miniaturaUrl: `https://archive.org/services/img/${ident}` } : null;
    }
    const endpoint = endpoints[origen];
    if (!endpoint) return null;
    const r = await fetch(endpoint, { signal: AbortSignal.timeout(OEMBED_TIMEOUT_MS) });
    if (!r.ok) return null;
    const d = await r.json();
    const t = typeof d?.title === 'string' ? d.title.trim() : '';
    if (!t) return null;
    const mini = typeof d?.thumbnail_url === 'string' && /^https:\/\//.test(d.thumbnail_url) ? d.thumbnail_url : null;
    return { titulo: t.slice(0, 200), miniaturaUrl: mini };
  } catch { return null; }
}
// Caja «Cursos» (corrección 2026-12-12): un curso NO se
// descarga ni entra a la cola de la VM: se guarda como ítem «externo»
// en el índice (carpeta Cursos, estado 'externo') y se ve en la app con
// embed del origen o abriendo el enlace. Sin R2 de medios, sin
// backfills (todos exigen estado 'listo'), sin expansión de la serie.
// Recibe la lista [{v, titulo}] y devuelve los ids guardados: los que faltan
// ya estaban (duplicados). Un pegado de 200 cursos leía y reescribía el
// índice entero por cada uno y pasaba el tope de operaciones del Worker a
// media lista; ahora el índice se escribe UNA vez con todos.
async function guardarCursos(env, lista) {
  const conocidos = new Set((await leerIndice(env)).videos.map((x) => x.id));
  const ahora = Date.now();
  const entradas = (await enParalelo(lista, async ({ v, titulo: tituloDado }, i) => {
    if (conocidos.has(v.id)) return null;
    const enCola = await leerCola(env, v.id);
    if (enCola && (enCola.estado === 'pendiente' || enCola.estado === 'descargando' || enCola.estado === 'listo')) return null;
    // oEmbed solo a orígenes conocidos (v.origenOEmbed en los cu: de
    // fuente conocida); la web genérica (origen 'curso' sin origenOEmbed)
    // no dispara ningún fetch: sin SSRF. El título dado manda sobre el
    // de oEmbed/slug (siembra «[Tema] Título»).
    const meta = await metadatosOEmbed(v.url, v.origenOEmbed || v.origen);
    const titulo = normalizarTituloCurso(tituloDado) || meta?.titulo || tituloDesdeSlug(v.url) || ('Curso ' + v.id);
    // Un milisegundo entre uno y otro: la lista ordena por fecha y así
    // queda en el orden en que se pegaron.
    return { id: v.id, titulo, estado: 'externo', fecha: new Date(ahora + i).toISOString(), carpeta: CARPETA_CURSOS, origen: v.origen, url: v.url, curso: true, externo: true, embedUrl: embedUrlParaVideo(v), ...(meta?.miniaturaUrl ? { miniaturaUrl: meta.miniaturaUrl } : {}), duracionSeg: null, tamano: null, soloAudio: false };
  }, 6)).filter(Boolean);
  if (!entradas.length) return [];
  await asegurarCarpeta(env, CARPETA_CURSOS);
  await enParalelo(entradas, (e) => quitarLapida(env, e.id));
  let puestas = [];
  await withIndice(() => actualizarIndice(env, (doc) => {
    const hay = new Set(doc.videos.map((x) => x.id));
    puestas = entradas.filter((e) => !hay.has(e.id));
    doc.videos.push(...puestas);
    return puestas.length > 0;
  }, (releido) => { const hay = new Set(releido.videos.map((x) => x.id)); return puestas.every((e) => hay.has(e.id)); }));
  await enParalelo(puestas, (e) => mutarHistorial(env, e.id, () => ({ id: e.id, origen: e.origen, url: e.url, titulo: e.titulo, duracionSeg: null, tamano: null, calidad: null, carpeta: CARPETA_CURSOS, primeraVez: e.fecha, ultimaVez: e.fecha, veces: 1, visto: true, ultimoVisto: e.fecha, guardado: true })));
  invalidarListaCache();
  return puestas.map((e) => e.id);
}
// Limpieza de lápidas (P1-1): POST /api/limpieza borra borrado/<id>.json con
// fecha de más de TTL_LAPIDAS_DIAS días. Las de fecha no parseable se
// conservan y se cuentan aparte (sinFecha); nada más se borra. Tope de
// seguridad: 500 borrados por llamada; si hay más viejas, quedan para la
// siguiente llamada (el descargador la llama al inicio de cada corrida).
const TTL_LAPIDAS_DIAS = 30;
const TTL_LAPIDAS_MS = TTL_LAPIDAS_DIAS * 24 * 3600 * 1000;
const TOPE_LIMPIEZA_LAPIDAS = 500;
const TOPE_OPERACIONES_LAPIDAS = 900; // leer + borrar, para caber en una petición
async function limpiarLapidas(env) {
  // Dos fases: primero se listan TODAS las claves y luego se revisan. Si se
  // borrara mientras se pagina, un cursor por desplazamiento saltaría
  // entradas (las borradas delante del cursor desplazan la lista); con las
  // claves ya en memoria el borrado no afecta al listado. Una lápida creada
  // entre ambas fases queda para la siguiente llamada.
  const claves = [];
  let cursor;
  do {
    const pagina = await env.MEDIOS.list({ prefix: 'borrado/', cursor, limit: 1000 });
    for (const o of pagina.objects || []) claves.push(o);
    cursor = pagina.truncated ? pagina.cursor : null;
  } while (cursor);
  let revisadas = 0, borradas = 0, sinFecha = 0, operaciones = 0;
  for (const { key, uploaded } of claves) {
    revisadas++;
    // La lápida se escribe una vez, al borrar: si el objeto es reciente su
    // fecha también, y no hace falta leerlo (con más de 1.000 lápidas la
    // lectura una por una pasaba el tope y la limpieza no terminaba nunca).
    if (uploaded && Date.now() - new Date(uploaded).getTime() <= TTL_LAPIDAS_MS) continue;
    if (uploaded && operaciones >= TOPE_OPERACIONES_LAPIDAS) { revisadas--; break; }
    operaciones += 2;
    const obj = await env.MEDIOS.get(key);
    if (!obj) continue; // desapareció entre listar y leer: ya no está
    let fecha = NaN;
    try { const d = await obj.json(); fecha = typeof d?.fecha === 'string' ? Date.parse(d.fecha) : NaN; }
    catch { fecha = NaN; }
    if (!Number.isFinite(fecha)) { sinFecha++; continue; }
    if (Date.now() - fecha > TTL_LAPIDAS_MS && borradas < TOPE_LIMPIEZA_LAPIDAS) {
      await env.MEDIOS.delete(key);
      borradas++;
    }
  }
  return { ok: true, revisadas, borradas, sinFecha, ttlDias: TTL_LAPIDAS_DIAS };
}
// Turnos dentro de este isolate: dos operaciones sobre el índice (o sobre el
// mismo video) van una detrás de otra en vez de chocar. La seguridad de los
// datos NO depende de esto sino de la escritura condicional (ponerSiIgual),
// que además vale entre isolates; por eso la espera tiene tope: si quien iba
// delante era una petición que Cloudflare abandonó (el teléfono cerró la
// conexión), no va a soltar el turno nunca, y sin tope todas las siguientes
// de este isolate se quedaban colgadas hasta que se reciclara.
const ESPERA_TURNO_MS = 5000;
async function esperarTurno(previo) {
  let id;
  await Promise.race([previo, new Promise((r) => { id = setTimeout(r, ESPERA_TURNO_MS); })]);
  clearTimeout(id);
}
function crearTurnos() {
  let ultimo = Promise.resolve();
  return async (fn) => {
    const previo = ultimo;
    let soltar;
    ultimo = new Promise((r) => { soltar = r; });
    await esperarTurno(previo);
    try { return await fn(); }
    finally { soltar(); }
  };
}
const withIndice = crearTurnos();
// Por ID para la cola: dos altas del mismo video a la vez no pueden pasar el
// chequeo de dedupe antes de que la otra escriba. (La dedupe ya está
// garantizada en almacenamiento porque la cola vive en una sola clave R2 por
// ID; el turno solo hace que la segunda también reciba el 409.)
const colaLocks = new Map();
async function withLock(id, fn) {
  const previo = colaLocks.get(id);
  let soltar;
  const mio = new Promise((r) => { soltar = r; });
  colaLocks.set(id, mio);
  if (previo) await esperarTurno(previo);
  try { return await fn(); }
  finally { soltar(); if (colaLocks.get(id) === mio) colaLocks.delete(id); }
}
async function leerCola(env, id) {
  return (await leerSuelto(env.MEDIOS, `cola/${id}.json`)).datos;
}
// Cola ligera para /api/lista (precarga 2026-12-11): leer cada entrada de
// cola/<id>.json costaba un GET R2 por video (299 ítems: 4,5–8,5 s en
// vivo; con la cola Spotify de 2.777+ se pasaría el límite de subrequests
// del Worker y la lista moriría). Cada escritura de cola guarda en
// customMetadata.ve1 lo justo para fusionar la lista, y R2 lo devuelve en
// el list (include: ['customMetadata']): la lista pasa a costar 1 list por
// cada 1.000 en cola + índice + carpetas. Las entradas viejas sin ve1 se
// leen una vez y se migran (re-lectura y comparación antes de escribir,
// para no pisar un cambio del corredor; 'descargando' no se migra: su %
// cambia solo y su próxima escritura ya lleva ve1). /api/cola sigue con
// listarCola completo: el descargador necesita intentos y demás campos.
function metaCola(e) {
  const m = { e: e.estado, f: e.fecha };
  if (e.titulo) m.t = String(e.titulo).slice(0, 200);
  if (e.url) m.u = e.url;
  if (e.origen) m.o = e.origen;
  if (e.carpeta) m.c = e.carpeta;
  if (e.calidad) m.ca = e.calidad;
  if (e.soloAudio !== undefined) m.sa = e.soloAudio === true ? 1 : 0;
  if (e.motivo) m.m = String(e.motivo).slice(0, 200);
  if ('porcentaje' in e) m.p = e.porcentaje;
  if (e.actualizado) m.a = e.actualizado;
  if (e.partes) m.pa = e.partes;
  if (e.ultimoIntento) m.ui = e.ultimoIntento;
  if (e.intentos !== undefined) m.i = e.intentos;
  if (e.serie) m.se = 1;
  if (e.historia) m.hi = 1;
  if (e.prioridad) m.pr = e.prioridad;
  if (e.curso) m.cu = 1;
  if (e.modo) m.mo = e.modo;
  if (e.intentoBusqueda !== undefined) m.ib = e.intentoBusqueda;
  if (e.spotifyUrl) m.su = e.spotifyUrl;
  if (e.autor) m.au = String(e.autor).slice(0, 80);
  if (e.autorUsuario) m.auu = String(e.autorUsuario).slice(0, 64);
  // R2 rechaza la escritura ENTERA si los metadatos pasan de su tope: se
  // recorta por pasos hasta caber. Las partes van compactas (el archivo sale
  // del id y el número): un video de muchas partes no cabía y su avance no se
  // guardaba, así que se volvía a bajar desde cero.
  const pasos = [
    () => { if (m.ui?.motivo) m.ui = { ...m.ui, motivo: String(m.ui.motivo).slice(0, 80) }; },
    () => { if (m.t) m.t = m.t.slice(0, 80); },
    () => { if (m.pa?.every((p) => p && p.archivo === archivoParte(e.id, p.n))) m.pa = m.pa.map((p) => [p.n, p.duracionSeg, p.tamano, p.inicioSeg]); },
    () => { delete m.su; delete m.ui; },
    () => { if (m.m) m.m = m.m.slice(0, 60); if (m.u?.length > 300) delete m.u; },
    () => { delete m.pa; },
  ];
  let texto = JSON.stringify(m);
  for (const paso of pasos) {
    if (new TextEncoder().encode(texto).length <= 1800) break;
    paso(); texto = JSON.stringify(m);
  }
  return texto;
}
function entradaDesdeMeta(id, texto) {
  try {
    const m = JSON.parse(texto);
    if (!m || typeof m.e !== 'string') return null;
    return {
      id, estado: m.e, fecha: m.f, titulo: m.t, url: m.u, origen: m.o,
      carpeta: m.c, calidad: m.ca,
      ...(m.sa !== undefined ? { soloAudio: m.sa === 1 } : {}),
      ...(m.m ? { motivo: m.m } : {}),
      ...('p' in m ? { porcentaje: m.p } : {}),
      ...(m.a ? { actualizado: m.a } : {}),
      ...(m.pa ? { partes: m.pa.map((p) => Array.isArray(p) ? { n: p[0], archivo: archivoParte(id, p[0]), duracionSeg: p[1], tamano: p[2], inicioSeg: p[3] } : p) } : {}),
      ...(m.ui ? { ultimoIntento: m.ui } : {}),
      ...(m.i !== undefined ? { intentos: m.i } : {}),
      ...(m.se ? { serie: true } : {}),
      ...(m.hi ? { historia: true } : {}),
      ...(m.pr ? { prioridad: m.pr } : {}),
      ...(m.cu ? { curso: true } : {}),
      ...(m.mo ? { modo: m.mo } : {}),
      ...(m.ib !== undefined ? { intentoBusqueda: m.ib } : {}),
      ...(m.su ? { spotifyUrl: m.su } : {}),
      ...(m.au ? { autor: m.au } : {}),
      ...(m.auu ? { autorUsuario: m.auu } : {}),
    };
  } catch { return null; }
}
// Toda escritura de la cola pasa por aquí: `fn` recibe la entrada actual (o
// null) y devuelve la nueva, o null para no tocarla. La app, el descargador y
// los avisos tardíos escriben la MISMA entrada; sin comparar el etag, un % que
// llegaba tarde devolvía a «Descargando» un video ya listo, mover de carpeta
// se perdía y un aviso cruzado con el borrado resucitaba el video.
async function mutarCola(env, id, fn, { invalidar = true } = {}) {
  const nueva = await mutarSuelto(env.MEDIOS, `cola/${id}.json`, fn, (e) => ({ ...COMO_JSON, customMetadata: { ve1: metaCola(e) } }));
  // Progreso solo-% (2026-12-14): no invalida /api/lista. Invalidar en
  // cada reporte obligaba a regenerar la lista entera (1.300+ videos)
  // por cada %; el % nuevo se ve en la siguiente regeneración SWR
  // (LISTA_FRESCA_MS) y los cambios de estado sí invalidan como siempre.
  if (nueva && (typeof invalidar === 'function' ? invalidar() : invalidar)) invalidarListaCache();
  return nueva;
}
async function listarColaLigera(env, ctx) {
  const objetos = [];
  let cursor;
  do {
    const pagina = await env.MEDIOS.list({ prefix: 'cola/', cursor, limit: 1000, include: ['customMetadata'] });
    for (const o of pagina.objects || []) objetos.push(o);
    cursor = pagina.truncated ? pagina.cursor : null;
  } while (cursor);
  const migraciones = [];
  let sinMetaLeidas = 0;
  const out = await enParalelo(objetos, async (o) => {
    const id = o.key.slice(5, -5);
    const desdeMeta = o.customMetadata?.ve1 ? entradaDesdeMeta(id, o.customMetadata.ve1) : null;
    if (desdeMeta) return desdeMeta;
    // Tope de lecturas sin metadata por invocación (2026-12-13): con
    // 1.019 ítems viejos sin ve1, leerlos todos pasaba el límite de
    // subrequests y /api/cola daba 500. Se leen 25 por llamada y se
    // migran; el resto sale como listo provisional (la fusión de lista
    // lo salta y manda el índice; el descargador lo salta) hasta que
    // una llamada siguiente lo migre. Converge en ~40 llamadas.
    if (++sinMetaLeidas > 25) return { id, estado: 'listo', sinMeta: true };
    const entrada = await leerCola(env, id);
    if (entrada && entrada.estado !== 'descargando') {
      // Migración única de entradas viejas, sin pisar cambios: si al
      // releer ya no es la misma, se deja para la próxima lista. Va en
      // fondo (waitUntil) para no frenar esta respuesta: la entrada ya
      // se leyó y la lista sale igual; la siguiente ya viene del list.
      migraciones.push((async () => {
        try {
          await mutarCola(env, id, (releida) => releida && JSON.stringify(releida) === JSON.stringify(entrada) ? releida : null);
        } catch { /* la migración es best-effort */ }
      })());
    }
    return entrada;
  });
  if (migraciones.length) {
    const todas = Promise.allSettled(migraciones);
    if (ctx?.waitUntil) ctx.waitUntil(todas); else await todas;
  }
  // Prioridad alta primero (historias IG), luego fecha, como listarCola.
  return out.filter(Boolean).sort((a, b) => ((b.prioridad === 'alta') - (a.prioridad === 'alta')) || String(a.fecha || '').localeCompare(String(b.fecha || '')));
}
// --- Carpetas ------------------------------------------------------------
// La carpeta es metadato en la entrada de cola y en el índice (ver R2
// arriba); NO reestructura el almacenamiento. La cola estricta sigue
// siendo global (no hay una cola por carpeta): el descargador toma el
// pendiente más antiguo sin mirar la carpeta.
//   carpetas.json: {carpetas: [{nombre, fecha}]} — solo las creadas por el
//   usuario. 'General' es virtual (siempre existe, no se guarda, no se
//   renombra ni se borra): los videos sin carpeta van ahí.
const CARPETAS_KEY = 'carpetas.json';
async function leerCarpetasR2(env) {
  const { previo, datos: d } = await leerJsonR2(env.MEDIOS, CARPETAS_KEY);
  if (previo && !Array.isArray(d?.carpetas)) throw new Error(`No se pudo leer ${CARPETAS_KEY} y no se va a sobrescribir. Reintenta.`);
  // `desde`: un cambio de nombre a medias (ver renombrar); la carpeta vieja
  // sigue en la lista hasta que se mueve el último video.
  const carpetas = (d?.carpetas || []).filter((c) => c && typeof c.nombre === 'string' && normalizarCarpeta(c.nombre)).map((c) => ({ nombre: normalizarCarpeta(c.nombre), fecha: typeof c.fecha === 'string' ? c.fecha : new Date().toISOString(), ...(typeof c.desde === 'string' ? { desde: c.desde } : {}) }));
  return { previo, carpetas };
}
async function leerCarpetas(env) {
  return (await leerCarpetasR2(env)).carpetas;
}
const withCarpetas = crearTurnos();
// `fn` recibe la lista, la cambia y devuelve false para no escribir (o lo que
// quiera decirle al llamador). Se repite entera si otro escribió en medio.
async function mutarCarpetas(env, fn) {
  return withCarpetas(() => conReintentos(async () => {
    const { previo, carpetas } = await leerCarpetasR2(env);
    const r = fn(carpetas);
    if (r === false) return false;
    await ponerSiIgual(env.MEDIOS, CARPETAS_KEY, previo, { carpetas });
    invalidarListaCache();
    return r;
  }));
}
// Crea la carpeta si no existe (salvo 'General', virtual). Fail-open: si
// R2 falla, la asignación del video sigue (el nombre queda en su entrada
// y la carpeta aparece en el conteo aunque no esté en carpetas.json).
async function asegurarCarpeta(env, nombre) {
  const n = normalizarCarpeta(nombre);
  if (!n || n === CARPETA_DEFECTO) return;
  try {
    await mutarCarpetas(env, (lista) => {
      if (lista.some((c) => c.nombre === n)) return false;
      lista.push({ nombre: n, fecha: new Date().toISOString() });
      return true;
    });
  } catch { /* la carpeta no quedó registrada: el video la lleva igual */ }
}
// Pasa los videos de una carpeta a otra. La lista ligera ya trae la carpeta de
// cada uno, así que solo se leen y escriben los que hay que mover: antes se
// leía la cola ENTERA (más de 1.000 objetos) y la petición moría con la carpeta
// ya renombrada y sus videos en la vieja, que no salía en ningún sitio.
// Como mucho TOPE_MOVER por petición; devuelve cuántos faltan (la app repite).
const TOPE_MOVER = 300;
async function moverVideos(env, ctx, de, a) {
  await withIndice(() => actualizarIndice(env, (doc) => {
    let cambio = false;
    for (const v of doc.videos) if (carpetaODefecto(v.carpeta) === de) { v.carpeta = a; cambio = true; }
    return cambio;
  }, (releido) => !releido.videos.some((v) => carpetaODefecto(v.carpeta) === de)));
  const mover = (await listarColaLigera(env, ctx)).filter((c) => c.sinMeta || carpetaODefecto(c.carpeta) === de)
    // Primero los que se ven en la lista; los ya listos salen del índice.
    .sort((x, y) => (x.estado === 'listo') - (y.estado === 'listo'));
  const lote = mover.slice(0, TOPE_MOVER);
  await enParalelo(lote, (c) => mutarCola(env, c.id, (e) => {
    if (e && carpetaODefecto(e.carpeta) === de) return { ...e, carpeta: a };
    return c.sinMeta ? e : null; // sin metadata: reescribirla igual se la pone
  }, { invalidar: false }));
  invalidarListaCache();
  return mover.length - lote.length;
}
// Fusión cola + índice que usa /api/lista (y /api/carpetas para los
// conteos): misma lógica que antes, extraída para no duplicarla. Cada
// video sale con `carpeta` normalizada (ausente = 'General').
function fusionarLista(indice, cola) {
  const porId = new Map(indice.videos.map((v) => [v.id, { ...v, carpeta: carpetaODefecto(v.carpeta) }]));
  for (const c of cola) {
    if (c.estado === 'listo') continue;
    const actual = porId.get(c.id);
    // La fusión copia también el % y su fecha: sin esto, /lista nunca
    // mostraría «Descargando N %» aunque la cola lo tuviera. La
    // calidad también se fusiona (la elegida al encolar manda sobre
    // la del índice; sin ninguna vale 720p, el defecto). La carpeta
    // igual: la de la cola manda; sin ninguna vale 'General'. El
    // origen igual: el de la cola manda; sin él se deriva del id
    // (origenDeId: 'ig:' → instagram, 'fb:' → facebook, resto → youtube, legado). Y las
    // partes: las de la cola mandan (son las ya subidas en esta
    // descarga; sin ellas, las del índice) — sin esto la tarjeta de
    // un video descargándose no podría mostrar «Parte N de M · P%».
    // Audio (lote 2026-12-10): soloAudio lo pone la cola (la elegida
    // al encolar manda sobre la del índice); tieneAudio y compañía
    // solo viven en el índice (el audio se registra al quedar listo
    // o por backfill) y la fusión las conserva tal cual.
    porId.set(c.id, actual ? { ...actual, estado: c.estado, motivo: c.motivo || actual.motivo, porcentaje: ('porcentaje' in c ? c.porcentaje : actual.porcentaje), actualizado: c.actualizado || actual.actualizado, calidad: c.calidad || actual.calidad || '720p', carpeta: carpetaODefecto(c.carpeta || actual.carpeta), origen: c.origen || actual.origen || origenDeId(c.id), soloAudio: c.soloAudio !== undefined ? c.soloAudio === true : (actual.soloAudio === true), ...(c.autor ? { autor: c.autor } : {}), ...(c.autorUsuario ? { autorUsuario: c.autorUsuario } : {}), ...(c.historia ? { historia: true } : {}), ...(c.partes ? { partes: c.partes } : {}), ...(c.ultimoIntento ? { ultimoIntento: c.ultimoIntento } : {}) }
      : { id: c.id, titulo: c.titulo || ('Video ' + c.id), estado: c.estado, motivo: c.motivo, porcentaje: c.porcentaje ?? null, actualizado: c.actualizado, fecha: c.fecha, url: c.url, origen: c.origen || origenDeId(c.id), calidad: c.calidad || '720p', carpeta: carpetaODefecto(c.carpeta), soloAudio: c.soloAudio === true, ...(c.autor ? { autor: c.autor } : {}), ...(c.autorUsuario ? { autorUsuario: c.autorUsuario } : {}), ...(c.historia ? { historia: true } : {}), ...(c.partes ? { partes: c.partes } : {}), ...(c.ultimoIntento ? { ultimoIntento: c.ultimoIntento } : {}) });
  }
  // Audio (lote 2026-12-10): forma normalizada para /api/lista — un
  // video viejo sin estos campos vale tieneAudio false, sin
  // audioSinAudio y con tamanoAudio/duracionAudioSeg null.
  const numerosParte = (a) => Array.isArray(a) ? [...new Set(a.map((n) => Math.round(Number(n))).filter((n) => Number.isInteger(n) && n >= 1))].sort((a2, b2) => a2 - b2) : [];
  const videos = [...porId.values()].map((v) => {
    const subtitulosPartes = numerosParte(v.subtitulosPartes);
    const totalPartes = Array.isArray(v.partes) && v.partes.length ? v.partes.length : 1;
    // sinVoz es POR PARTE (arreglo 2026-12-11): una parte sin voz no
    // bloquea ni oculta las demás. Dato viejo con subtitulosSinVoz
    // global y sin lista: las partes ya transcritas son las sin voz
    // (así un partido con la parte 1 sin voz se desbloquea solo).
    const subtitulosSinVozPartes = Array.isArray(v.subtitulosSinVozPartes)
      ? numerosParte(v.subtitulosSinVozPartes)
      : (v.subtitulosSinVoz === true ? subtitulosPartes : []);
    const salida = { ...v, ...(v.externo ? { embedUrl: v.embedUrl || embedUrlParaVideo(v) } : {}), calidad: v.calidad || '720p', carpeta: carpetaODefecto(v.carpeta), soloAudio: v.soloAudio === true, tieneAudio: v.tieneAudio === true, tamanoAudio: Number.isFinite(Number(v.tamanoAudio)) && Number(v.tamanoAudio) > 0 ? Math.round(Number(v.tamanoAudio)) : null, duracionAudioSeg: Number.isFinite(Number(v.duracionAudioSeg)) && Number(v.duracionAudioSeg) > 0 ? Math.round(Number(v.duracionAudioSeg)) : null, audioSinAudio: v.audioSinAudio === true, tieneSubtitulos: v.tieneSubtitulos === true, subtitulosPartes, subtitulosIdioma: typeof v.subtitulosIdioma === 'string' && v.subtitulosIdioma ? v.subtitulosIdioma : null, subtitulosSinVozPartes, subtitulosSinVoz: subtitulosSinVozPartes.length >= totalPartes, subtitulosIntentos: Number.isInteger(v.subtitulosIntentos) && v.subtitulosIntentos > 0 ? v.subtitulosIntentos : 0, enlacesEstado: ['pendiente', 'parcial', 'listo', 'sin-enlaces', 'error'].includes(v.enlacesEstado) ? v.enlacesEstado : null, enlacesTotal: Number.isInteger(v.enlacesTotal) && v.enlacesTotal > 0 ? v.enlacesTotal : 0, enlacesIntentos: Number.isInteger(v.enlacesIntentos) && v.enlacesIntentos > 0 ? v.enlacesIntentos : 0 };
    // Payload ligero (2026-12-14, escala 5000+): se omiten los campos
    // con su valor por defecto. Revisado campo a campo contra la
    // página y los consumidores internos de fusionarLista (conteos
    // de carpetas y filtro ?carpeta=, que solo miran `carpeta`):
    // todos se leen por truthiness o con default (calidad ausente =
    // '720p', también en el icono de la tarjeta; partes ausente =
    // una parte sintética en partesDe; subtitulosSinVoz ausente =
    // false y sinVozPartes ausente cae a [] porque sinVoz solo es
    // true cuando hay partes sin voz, que sí viajan). `porcentaje`
    // null solo se omite fuera de 'descargando': en la tarjeta
    // Number(null) vale 0 y pinta barra al 0 %, Number(undefined)
    // no. `carpeta` y `origen` NO se omiten: el filtro por carpeta
    // compara igualdad y origen ausente ya significa YouTube.
    if (salida.calidad === '720p') delete salida.calidad;
    if (!salida.soloAudio) delete salida.soloAudio;
    if (!salida.tieneAudio) delete salida.tieneAudio;
    if (salida.tamanoAudio === null) delete salida.tamanoAudio;
    if (salida.duracionAudioSeg === null) delete salida.duracionAudioSeg;
    if (!salida.audioSinAudio) delete salida.audioSinAudio;
    if (!salida.tieneSubtitulos) delete salida.tieneSubtitulos;
    if (!salida.subtitulosPartes.length) delete salida.subtitulosPartes;
    if (salida.subtitulosIdioma === null) delete salida.subtitulosIdioma;
    if (!salida.subtitulosSinVozPartes.length) delete salida.subtitulosSinVozPartes;
    if (!salida.subtitulosSinVoz) delete salida.subtitulosSinVoz;
    if (!salida.subtitulosIntentos) delete salida.subtitulosIntentos;
    if (salida.enlacesEstado === null) delete salida.enlacesEstado;
    if (!salida.enlacesTotal) delete salida.enlacesTotal;
    if (!salida.enlacesIntentos) delete salida.enlacesIntentos;
    if (Array.isArray(salida.partes) && !salida.partes.length) delete salida.partes;
    if (salida.miniatura === false) delete salida.miniatura;
    if (salida.porcentaje === null && salida.estado !== 'descargando') delete salida.porcentaje;
    if (!salida.motivo) delete salida.motivo;
    if (!salida.actualizado) delete salida.actualizado;
    if (salida.duracionSeg === null) delete salida.duracionSeg;
    if (salida.tamano === null) delete salida.tamano;
    if (salida.embedUrl === null) delete salida.embedUrl;
    return salida;
  }).sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')));
  return videos;
}
// Carpetas con conteos (para /api/lista y /api/carpetas): 'General'
// primero, luego las creadas por fecha de creación. El conteo sale de la
// lista fusionada, así que un video cuenta en su carpeta esté listo o en
// cola; una carpeta sin videos sale con 0.
function carpetasConConteos(videos, creadas) {
  const conteos = new Map();
  for (const v of videos) conteos.set(v.carpeta, (conteos.get(v.carpeta) || 0) + 1);
  const out = [{ nombre: CARPETA_DEFECTO, conteo: conteos.get(CARPETA_DEFECTO) || 0 }, { nombre: CARPETA_CURSOS, conteo: conteos.get(CARPETA_CURSOS) || 0 }];
  for (const c of creadas) if (c.nombre !== CARPETA_CURSOS) out.push({ nombre: c.nombre, conteo: conteos.get(c.nombre) || 0 });
  // Un video en una carpeta que no está registrada (asegurarCarpeta falló, o
  // un cambio de nombre que se cortó antes de existir `desde`): la carpeta
  // sale igual, porque sin ella ese video no se encontraba por carpetas.
  const puestas = new Set(out.map((c) => c.nombre));
  for (const [nombre, conteo] of conteos) if (!puestas.has(nombre)) out.push({ nombre, conteo });
  return out;
}
// Migración única a carpetas por origen (lote 2026-12-10): los videos que
// están en 'General' (o sin carpeta) pasan a la carpeta de su red
// (YouTube / Instagram / Facebook). Un video que el usuario movió a otra
// carpeta NO se toca: solo se migra 'General', así el override manual
// nunca se pierde. Idempotente: una segunda llamada mueve 0. Actualiza
// la cola y el índice (un video listo vive en el índice; uno en cola, en
// la cola; uno en error, en ambos). Devuelve {movidos, porCarpeta,
// total}: `total` es cuántos videos se revisaron, `movidos` cuántos
// cambiaron de carpeta.
async function migrarCarpetasPorOrigen(env) {
  const indice = await leerIndice(env);
  const cola = await listarColaLigera(env);
  const porId = new Map();
  for (const v of indice.videos) porId.set(v.id, { id: v.id, origen: v.origen || origenDeId(v.id), carpeta: carpetaODefecto(v.carpeta), enIndice: true, enCola: false });
  for (const c of cola) {
    const a = porId.get(c.id);
    if (a) { a.enCola = true; if (c.origen) a.origen = c.origen; if (c.carpeta) a.carpeta = carpetaODefecto(c.carpeta); }
    else porId.set(c.id, { id: c.id, origen: c.origen || origenDeId(c.id), carpeta: carpetaODefecto(c.carpeta), enIndice: false, enCola: true });
  }
  const aMover = [];
  const destinos = new Set();
  for (const v of porId.values()) {
    if (v.carpeta !== CARPETA_DEFECTO) continue;
    const destino = carpetaPorOrigen(v.origen);
    if (destino === CARPETA_DEFECTO) continue;
    aMover.push({ ...v, destino });
    destinos.add(destino);
  }
  for (const d of destinos) await asegurarCarpeta(env, d);
  const porCarpeta = {};
  for (const v of aMover) {
    if (v.enCola) {
      await mutarCola(env, v.id, (entrada) => entrada && { ...entrada, carpeta: v.destino });
    }
    if (v.enIndice) {
      await withIndice(async () => { await actualizarIndice(env, (doc) => {
        const x = doc.videos.find((y) => y.id === v.id);
        if (!x) return false;
        x.carpeta = v.destino;
        return true;
      }, (releido) => releido.videos.find((y) => y.id === v.id)?.carpeta === v.destino); });
    }
    porCarpeta[v.destino] = (porCarpeta[v.destino] || 0) + 1;
  }
  return { movidos: aMover.length, porCarpeta, total: porId.size };
}
// Clave R2 del VTT de una parte (lote subtítulos 2026-12-11): en un video
// de una sola parte es el VTT completo; en uno partido, el de la parte
// (tiempos relativos) y el completo es la unión de todos.
function claveSubtitulos(id, parte, totalPartes) {
  if (!totalPartes || totalPartes <= 1) return `videos/${id}/subtitulos.vtt`;
  return `videos/${id}/subtitulos-parte-${String(parte).padStart(2, '0')}.vtt`;
}
// ¿Le faltan subtítulos a este video del índice? (backfill + /api/trabajo)
// Solo videos listos con audio ya extraído: un solo-audio no tiene
// reproductor de video, uno sin pista no tiene qué transcribir y uno sin
// mp3 todavía espera al backfill de audio (los subtítulos van después).
// A los 3 intentos fallidos deja de reintentar solo.
const SUBTITULOS_MAX_INTENTOS = 3;
function subtitulosPendientesDe(v) {
  if (!v || v.estado !== 'listo' || v.soloAudio || v.audioSinAudio === true || v.tieneAudio !== true) return false;
  // sinVoz es por parte: solo deja de estar pendiente cuando TODAS las
  // partes están transcritas (tieneSubtitulos, incluidas las sin voz).
  if (v.tieneSubtitulos === true) return false;
  const totalPartes = Array.isArray(v.partes) && v.partes.length ? v.partes.length : 1;
  if (Array.isArray(v.subtitulosPartes) && v.subtitulosPartes.length >= totalPartes) return false;
  if ((Number(v.subtitulosIntentos) || 0) >= SUBTITULOS_MAX_INTENTOS) return false;
  return true;
}

// --- Enlaces promocionados (lote 2026-12-11) ------------------------------
// El video completo se revisa en la VM: voz (la misma pasada Whisper base
// de los subtítulos, idioma automático; la transcripción es transitoria
// y NO se guarda — decisión 2026-12-10), pantalla (OCR RapidOCR
// 1 fotograma/15 s) y descripción (tercera fuente; el texto no se guarda
// ni se muestra, solo se extraen sus sitios). Lo guardado en R2:
//   enlaces/<id>.json        {id, estado, fuentesHechas, vozPartes,
//                             apariciones: [{url, dominio, categoria,
//                             confianza, fuente, minutoSeg, parte?,
//                             alias?, sinResolver?}], fecha}
//   enlaces.json             índice global SIN duplicados (una entrada
//                             por URL normalizada, con sus videos),
//                             {categorias, enlaces, actualizada}
//   enlaces-bloqueados.json  {urls: [...]} borradas por el dueño: nunca
//                             vuelven, ni en re-extracción.
//   enlaces-manuales.json    {url: categoria} corregidas a mano, fuera
//                             de la global: si vivieran solo en ella, al
//                             re-extraer el único video del sitio la
//                             entrada desaparece en la reconciliación del
//                             reset y la manual se perdía (defecto
//                             verificador 2026-12-11); igual si falla.
// La categoría corregida a mano (categoriaManual) y los bloqueados
// sobreviven a re-extracción/reconciliación. La global se reconstruye
// desde los enlaces/<id>.json listos dentro de la cadena del índice
// (withIndice), igual que index.json: una sola escritura serializada.
const ENLACES_GLOBAL_KEY = 'enlaces.json';
const ENLACES_BLOQUEADOS_KEY = 'enlaces-bloqueados.json';
const ENLACES_MANUALES_KEY = 'enlaces-manuales.json';
const ENLACES_MAX_INTENTOS = 3;
const FUENTES_ENLACES = ['voz', 'pantalla', 'descripcion'];
async function leerEnlacesVideo(env, id) {
  const { datos: d } = await leerSuelto(env.MEDIOS, `enlaces/${id}.json`);
  return d && typeof d === 'object' ? d : null;
}
const mutarEnlacesVideo = (env, id, fn) => mutarSuelto(env.MEDIOS, `enlaces/${id}.json`, fn);
// `previo` acompaña a la global para que guardarEnlacesGlobal solo escriba si
// nadie la cambió desde que se leyó (las operaciones van en conReintentos).
async function leerEnlacesGlobal(env) {
  const { previo, datos: d } = await leerJsonR2(env.MEDIOS, ENLACES_GLOBAL_KEY);
  const categorias = normalizarCategorias(d?.categorias) || [...CATEGORIAS_ENLACES_DEFECTO];
  return { previo, categorias, enlaces: Array.isArray(d?.enlaces) ? d.enlaces : [], actualizada: d?.actualizada || null };
}
async function guardarEnlacesGlobal(env, { previo, ...global }) {
  await ponerSiIgual(env.MEDIOS, ENLACES_GLOBAL_KEY, previo, { ...global, actualizada: new Date().toISOString() });
}
const urlsBloqueadas = (d) => Array.isArray(d?.urls) ? d.urls.filter((u) => typeof u === 'string') : [];
async function leerBloqueados(env) {
  return urlsBloqueadas((await leerJsonR2(env.MEDIOS, ENLACES_BLOQUEADOS_KEY)).datos);
}
async function bloquearUrls(env, urls) {
  await conReintentos(async () => {
    const { previo, datos } = await leerJsonR2(env.MEDIOS, ENLACES_BLOQUEADOS_KEY);
    await ponerSiIgual(env.MEDIOS, ENLACES_BLOQUEADOS_KEY, previo, { urls: [...new Set([...urlsBloqueadas(datos), ...urls])] });
  });
}
// Bloqueo por sitio (2026-12-14): DELETE guarda `sitio:<dominio>` y
// las variantes; cualquier ruta futura del mismo sitio queda fuera.
// Compatibilidad: bloqueos viejos por URL exacta siguen valiendo.
function sitioBloqueado(bloqueados, urlOSitio) {
  const sitio = String(urlOSitio || '').includes('://') ? sitioDeUrl(urlOSitio) : sitioDeDominio(urlOSitio);
  return !!sitio && (bloqueados.has('sitio:' + sitio) || bloqueados.has(urlOSitio));
}
function claveManualSitio(urlOSitio) {
  return String(urlOSitio || '').includes('://') ? sitioDeUrl(urlOSitio) : sitioDeDominio(urlOSitio);
}
// Manuales persistentes {sitio: categoria} (antes {url: categoria};
// al leer se normaliza la clave al sitio canónico). leerManuales fusiona el
// archivo con las manuales que aún vivan solo en la global anterior
// (migración: lotes previos a este arreglo), con el archivo mandando;
// reconciliar las persiste todas para que ninguna quede solo en la
// global. Una manual cuya categoría ya no existe cae a destino.
function manualesDe(d, globalPrevia) {
  const manuales = new Map();
  for (const e of globalPrevia?.enlaces || [])
    if (e?.categoriaManual && typeof e.url === 'string' && typeof e.categoria === 'string') { const k = claveManualSitio(e.dominio || e.url); if (k) manuales.set(k, e.categoria); }
  if (d && typeof d === 'object' && !Array.isArray(d))
    for (const [url, categoria] of Object.entries(d))
      if (typeof categoria === 'string' && categoria) { const k = claveManualSitio(url); if (k) manuales.set(k, categoria); }
  return manuales;
}
async function leerManuales(env, globalPrevia = null) {
  return manualesDe((await leerJsonR2(env.MEDIOS, ENLACES_MANUALES_KEY)).datos, globalPrevia);
}
// `fn` cambia el mapa; se escribe solo si quedó distinto de lo guardado.
async function mutarManuales(env, globalPrevia, fn) {
  return conReintentos(async () => {
    const { previo, datos } = await leerJsonR2(env.MEDIOS, ENLACES_MANUALES_KEY);
    const manuales = manualesDe(datos, globalPrevia);
    fn(manuales);
    const nuevo = Object.fromEntries(manuales);
    if (JSON.stringify(nuevo) !== JSON.stringify(datos || {})) await ponerSiIgual(env.MEDIOS, ENLACES_MANUALES_KEY, previo, nuevo);
    return manuales;
  });
}
function categoriaManualValida(manuales, url, categorias) {
  const c = manuales.get(claveManualSitio(url)) || manuales.get(url);
  if (!c) return null;
  return categorias.includes(c) ? c : (categorias.includes('Otro') ? 'Otro' : categorias[categorias.length - 1]);
}
// ¿Le faltan enlaces a este video del índice? (backfill + /api/trabajo)
// Listo y sin terminar; la voz cuelga de la pasada de subtítulos, así
// que un video con subtítulos pendientes espera (salvo solo-audio o sin
// pista, que no llevan subtítulos, o intentos de subtítulos agotados:
// ahí la extracción transcribe solo para enlaces). A los 3 intentos
// fallidos deja de reintentar solo (Reintentar en la UI lo resetea).
function enlacesPendientesDe(v) {
  if (!v || v.estado !== 'listo') return false;
  if (v.enlacesEstado === 'listo' || v.enlacesEstado === 'sin-enlaces') return false;
  if ((Number(v.enlacesIntentos) || 0) >= ENLACES_MAX_INTENTOS) return false;
  if (v.soloAudio || v.audioSinAudio === true) return v.tieneAudio === true || v.audioSinAudio === true;
  if (v.tieneAudio !== true) return false; // espera al backfill de audio
  if (v.tieneSubtitulos === true) return true;
  if ((Number(v.subtitulosIntentos) || 0) >= SUBTITULOS_MAX_INTENTOS) return true;
  return false;
}
// Reconstruye la lista global desde los enlaces por video ya listos.
// Preserva categoriaManual y categorias de la global anterior y excluye
// bloqueados. Debe llamarse dentro de withIndice (serializado).
async function reconciliarEnlacesGlobal(env) {
  return conReintentos(() => rehacerEnlacesGlobal(env));
}
async function rehacerEnlacesGlobal(env) {
  const previa = await leerEnlacesGlobal(env);
  const bloqueados = new Set(await leerBloqueados(env));
  // Persistir la fusión (migración de manuales que solo vivían en la
  // global) ANTES de reconstruir: aunque esta reconciliación deje el
  // sitio fuera (reset de su único video), la manual ya no se pierde.
  // Los bloqueados no guardan manual (DELETE la limpia).
  const manuales = await mutarManuales(env, previa, (m) => {
    for (const b of bloqueados) { m.delete(b); const k = claveManualSitio(String(b).replace(/^sitio:/, '')); if (k) m.delete(k); }
  });
  const indice = await leerIndice(env);
  const titulos = new Map(indice.videos.map((v) => [v.id, v.titulo || ('Video ' + v.id)]));
  // El índice ya dice cuántos sitios tiene cada video: los que tienen 0 no
  // aportan nada y no se leen. Se leía un documento por video, uno detrás de
  // otro: con más de 1.000 revisados, borrar un video daba error a la mitad.
  const vacios = new Set(indice.videos.filter((v) => v.enlacesTotal === 0).map((v) => v.id));
  const porSitio = new Map();
  {
    const ids = (await listarClaves(env.MEDIOS, 'enlaces/')).filter((k) => k.endsWith('.json'))
      .map((k) => k.slice('enlaces/'.length, -'.json'.length))
      .filter((id) => titulos.has(id) && !vacios.has(id)); // sin índice = borrado: no cuenta
    const docs = await enParalelo(ids, (id) => leerEnlacesVideo(env, id));
    for (const [n, id] of ids.entries()) {
      const doc = docs[n];
      if (!doc || (doc.estado !== 'listo' && doc.estado !== 'sin-enlaces')) continue;
      for (const e of agruparApariciones(doc.apariciones || [])) {
        // Una entrada por sitio: rutas distintas del mismo sitio en
        // videos distintos se fusionan (variantes en `urls`).
        if (sitioBloqueado(bloqueados, e.dominio) || (e.urls || []).some((u) => bloqueados.has(u))) continue;
        let g = porSitio.get(e.dominio);
        if (!g) {
          g = { url: e.url, urls: [], variantes: [], dominio: e.dominio, hash: hashEnlace('sitio:' + e.dominio), categoria: categoriaManualValida(manuales, e.dominio, previa.categorias) || e.categoria, categoriaManual: manuales.has(e.dominio), confianza: e.confianza, aparicionesTotales: 0, videos: [], ...(e.alias ? { alias: e.alias } : {}), ...(e.sinResolver ? { sinResolver: true } : {}) };
          porSitio.set(e.dominio, g);
        }
        for (const u of e.urls || [e.url]) if (!g.urls.includes(u)) g.urls.push(u);
        if (!g.categoriaManual && g.categoria === 'Otro' && e.categoria !== 'Otro') g.categoria = e.categoria;
        if (e.confianza === 'alta') g.confianza = 'alta';
        if (e.alias && !g.alias) g.alias = e.alias;
        if (e.sinResolver) g.sinResolver = true;
        g.aparicionesTotales += e.apariciones.length;
        if (!g.videos.some((v) => v.id === id)) g.videos.push({ id, titulo: titulos.get(id) });
        for (const u of e.urls || [e.url]) {
          let va = g.variantes.find((x) => x.url === u);
          if (!va) { va = { url: u, aparicionesTotales: 0, videos: [] }; g.variantes.push(va); }
          va.aparicionesTotales += e.apariciones.filter((a) => a.url === u).length;
          if (!va.videos.some((v) => v.id === id)) va.videos.push({ id, titulo: titulos.get(id) });
        }
      }
    }
  }
  for (const g of porSitio.values()) { g.urls.sort((a,b)=>a.length-b.length || a.localeCompare(b)); g.variantes.sort((a,b)=>(b.aparicionesTotales-a.aparicionesTotales)||a.url.length-b.url.length||a.url.localeCompare(b.url)); g.url = g.urls.includes('https://' + g.dominio) ? 'https://' + g.dominio : (g.variantes[0]?.url || urlRepresentativaSitio(g.urls, g.dominio)); }
  const global = { categorias: previa.categorias, enlaces: ordenarEnlacesGlobal([...porSitio.values()], previa.categorias) };
  await guardarEnlacesGlobal(env, { ...global, previo: previa.previo });
  return global;
}
// Valida las apariciones que manda el descargador (ya extraídas con
// util.js en la VM; aquí se re-normaliza y se descarta lo ignorable o
// bloqueado, por defensa). Devuelve la lista limpia o null si el cuerpo
// no tiene forma válida.
function validarApariciones(body, video, categorias, bloqueados) {
  if (!Array.isArray(body?.apariciones) || body.apariciones.length > 500) return null;
  const fuente = body.fuente;
  if (!FUENTES_ENLACES.includes(fuente)) return null;
  const parte = Number.isInteger(body.parte) && body.parte >= 1 ? body.parte : null;
  const out = [];
  for (const a of body.apariciones) {
    const n = normalizarUrl(a?.url);
    if (!n || bloqueados.has(n.url) || sitioBloqueado(bloqueados, n.dominio)) continue;
    if (esUrlIgnorable(n.url, { idPropio: video.id })) continue;
    const minuto = a.minutoSeg === null || a.minutoSeg === undefined ? null : Math.round(Number(a.minutoSeg));
    if (minuto !== null && (!Number.isFinite(minuto) || minuto < 0 || (video.duracionSeg && minuto > video.duracionSeg + 60))) continue;
    out.push({
      url: n.url, dominio: n.dominio,
      categoria: categorias.includes(a.categoria) ? a.categoria : clasificarCategoria(n.dominio, '', categorias),
      confianza: a.confianza === 'alta' ? 'alta' : 'media',
      fuente, minutoSeg: minuto,
      ...(fuente === 'voz' && parte ? { parte } : {}),
      ...(typeof a.alias === 'string' && a.alias ? { alias: a.alias.slice(0, 300) } : {}),
      ...(a.sinResolver === true ? { sinResolver: true } : {}),
    });
  }
  return { fuente, parte, apariciones: out };
}

// Orden pensado para que un corte a la mitad se pueda repetir: la lápida va
// PRIMERO (desde ese instante un /listo o /error tardío recibe 410; antes iba
// al final y un fallo en medio dejaba revivir el video) y el índice va al
// final (mientras quede algo por borrar, el video sigue en la lista y se puede
// volver a borrar, en vez de dejar archivos de hasta 4 GB sin dueño).
async function borrarVideo(env, id) {
  await env.MEDIOS.put(`borrado/${id}.json`, JSON.stringify({ id, fecha: new Date().toISOString() }), COMO_JSON);
  const teniaEnlaces = (await leerIndice(env)).videos.some((v) => v.id === id && v.enlacesTotal !== 0);
  // Todo lo que cuelga de videos/<id>/ (audio, partes, subtítulos), más sus
  // momentos (mp4, mp3 y json): sin el video no hay cómo verlos ni borrarlos.
  // Se listan por prefijo en vez de confiar en el índice: también se van las
  // partes de un intento anterior que no llegó a registrarse.
  const claves = [`videos/${id}.mp4`, `videos/${id}.jpg`,
    ...await listarClaves(env.MEDIOS, `videos/${id}/`), ...await listarClaves(env.MEDIOS, `${MOMENTOS_PREFIX}${id}/`),
    // Enlaces (lote 2026-12-11): fuera su archivo; la global se reconcilia
    // tras quitarlo del índice (sus sitios dejan de contar por él).
    `enlaces/${id}.json`];
  await enParalelo(claves, (k) => env.MEDIOS.delete(k), 10);
  await env.MEDIOS.delete(`cola/${id}.json`);
  invalidarListaCache();
  await quitarDelIndice(env, id);
  // El video ya está borrado: si rehacer la lista global falla, la próxima
  // extracción o borrado la rehace.
  if (teniaEnlaces) try { await reconciliarEnlacesGlobal(env); } catch { /* se rehace en la siguiente */ }
  return { ok: true, id, borrado: true };
}
// ¿Borraron el video mientras /listo o /error lo registraba desde otro
// isolate? La lápida se escribe antes que nada, así que mirarla DESPUÉS de
// escribir cierra el hueco: o la vemos aquí y deshacemos, o el borrado aún no
// llegó al índice y lo quita él.
async function seBorroEnMedio(env, id) {
  if (!(await hayLapida(env, id))) return false;
  await env.MEDIOS.delete(`cola/${id}.json`);
  await quitarDelIndice(env, id);
  invalidarListaCache();
  return true;
}
async function quitarDelIndice(env, id) {
  await actualizarIndice(env, (doc) => {
    const antes = doc.videos.length;
    doc.videos = doc.videos.filter((v) => v.id !== id);
    return doc.videos.length !== antes;
  }, (releido) => !releido.videos.some((v) => v.id === id));
}
function exigirAdmin(req, env) {
  const llave = env.ADMIN_KEY;
  if (!llave) return error(503, 'Sin llave configurada en el Worker.');
  if (req.headers.get('x-admin-key') !== llave) return error(401, 'Falta la llave.');
  return null;
}
async function leerJson(req) {
  try { const d = await req.json(); return (d && typeof d === 'object' && !Array.isArray(d)) ? d : null; }
  catch { return null; }
}
// Autor futuro (Ideas IG, 2026-12-14): el descargador puede mandar en
// /progreso o /listo el autor que ya conoce de yt-dlp (uploader =
// nombre visible, uploader_id = usuario; también se aceptan autor,
// autorUsuario, username o canal). Se sanea y se guarda como
// autor/autorUsuario en cola e índice, así /api/lista lo expone y la
// vista «Ideas IG» lo deriva sin semilla. Opcional y fail-open: sin
// autor (descargador viejo) no cambia nada y nunca rechaza el POST.
function camposAutor(body) {
  if (!body || typeof body !== 'object') return {};
  const texto = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
  const autorCrudo = texto(body.autor, 80) || texto(body.uploader, 80) || texto(body.nombreAutor, 80) || texto(body.canal, 80);
  const autor = autorCrudo ? autorCrudo.replace(/[<>]/g, '').trim().slice(0, 80) || null : null;
  let usuario = texto(body.autorUsuario, 64) || texto(body.uploader_id, 64) || texto(body.uploaderId, 64) || texto(body.username, 64);
  if (!usuario && autor && /^[A-Za-z0-9._-]{1,64}$/.test(autor.replace(/^@+/, ''))) usuario = autor;
  if (usuario) {
    usuario = usuario.replace(/^@+/, '');
    // Una URL de perfil de Instagram vale por su usuario.
    const m = /^https?:\/\/(?:www\.)?instagram\.com\/([A-Za-z0-9._]{1,30})\/?(?:[?#].*)?$/i.exec(usuario);
    if (m) usuario = m[1];
    if (!/^[A-Za-z0-9._-]{1,64}$/.test(usuario)) usuario = null;
  }
  return { ...(autor ? { autor } : {}), ...(usuario ? { autorUsuario: usuario } : {}) };
}

// --- Disparo inmediato del descargador -------------------------------------
// Al encolar un video (o al pulsar «Descargar ahora»), el Worker dispara el
// workflow descargar.yml por la API de GitHub
// (workflow_dispatch). El disparo NUNCA falla el enqueue ni lo retrasa más
// de ~5 s: cualquier fallo se reporta como 'failed' y el video queda en cola
// para la corrida de cada 30 min, que sigue siendo el respaldo.
//   GITHUB_DISPATCH_TOKEN  secreto del Worker (PAT fino: Actions Read and
//                          write, solo tu-usuario/tu-repo). Lo pone la
//                          tarea del navegador con `wrangler secret put`;
//                          sobrevive a los despliegues (--keep-vars).
//   GITHUB_API_URL         solo para pruebas: base de la API de GitHub
//                          (por defecto https://api.github.com).
// El botón «Descargar ahora» NO descarga el archivo al dispositivo: dispara
// la descarga en el servidor, igual que el automático.
const DISPATCH_KEY = 'dispatch/ultimo.json';
const DISPATCH_MIN_MS = 120_000; // freno: 120 s entre disparos automáticos
const DISPATCH_TIMEOUT_MS = 5_000; // el intento nunca retrasa el enqueue más de ~5 s
const DISPATCH_WORKFLOW = 'descargar.yml';
function apiGithub(env, ruta) {
  return apiGithubWorkflow(env, DISPATCH_WORKFLOW, ruta);
}
// Misma base que apiGithub pero para otro workflow del mismo repo (el cron
// de INTER ATC dispara publicar-datos-vivo.yml, no el descargador).
function apiGithubWorkflow(env, workflow, ruta, repo = env.GITHUB_REPO || 'videos-estudio') {
  const base = String(env.GITHUB_API_URL || 'https://api.github.com').replace(/\/$/, '');
  const owner = env.GITHUB_OWNER || 'TU-USUARIO';
  return `${base}/repos/${owner}/${repo}/actions/workflows/${workflow}${ruta}`;
}
function corredorVm(env) {
  // Cola estricta (2026-12-10): la VM es el único corredor. Con el flag
  // VE_CORREDOR_VM activo (secreto del Worker, valor '1'), el Worker NO
  // dispara Actions: ni al encolar ni con el botón. La VM descarga en su
  // tick cada 5 min. El flag NO toca el cron de INTER ATC
  // (dispararPublicacion es otra función y comparte el token, no
  // este chequeo). Estado 'vm' para que la UI lo distinga del 'failed':
  // no es un fallo, es la vía normal. Sin flag, el comportamiento previo
  // (dispatch a Actions) sigue intacto.
  return ['1', 'true'].includes(String(env.VE_CORREDOR_VM || '').trim().toLowerCase())
    ? { estado: 'vm', motivo: 'Corredor VM activo: la VM descarga en su tick cada 5 min.' } : null;
}
async function dispararDescargador(env, { forzar = false } = {}) {
  const vm = corredorVm(env);
  if (vm) return vm;
  const token = env.GITHUB_DISPATCH_TOKEN;
  if (!token) return { estado: 'failed', motivo: 'Falta el secreto GITHUB_DISPATCH_TOKEN en el Worker.' };
  try {
    if (!forzar) {
      const ultimo = await env.MEDIOS.get(DISPATCH_KEY);
      if (ultimo) {
        let d = null;
        try { d = await ultimo.json(); } catch { /* marca ilegible: disparar igual */ }
        // La marca guarda la fecha en ISO; Number() de un ISO es NaN, así
        // que se parsea como fecha (y se acepta también un número por si
        // otra versión la escribió como epoch).
        const ts = d ? (typeof d.fecha === 'number' ? d.fecha : Date.parse(d.fecha)) : NaN;
        if (Number.isFinite(ts) && Date.now() - ts < DISPATCH_MIN_MS)
          return { estado: 'skipped', motivo: 'Ya se disparó hace menos de 2 minutos.' };
      }
    }
    const r = await fetch(apiGithub(env, '/dispatches'), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        // Causa raíz del 403 (2026-12-09): GitHub rechaza los fetch sin
        // User-Agent («Request forbidden by administrative rules… make
        // sure your request has a User-Agent header»). Cloudflare Workers
        // no pone uno por defecto. No era permisos: el token estaba bien.
        'User-Agent': 'videos-estudio-worker',
      },
      body: JSON.stringify({ ref: 'main' }),
      signal: AbortSignal.timeout(DISPATCH_TIMEOUT_MS),
    });
    if (r.status !== 204) {
      // Diagnóstico 403 (2026-12-09): GitHub rechaza el disparo pero el
      // motivo venía solo como código. Se lee el cuerpo (mensaje de error
      // de GitHub, sin secretos: la respuesta nunca trae el token) y se
      // incluye truncado en el motivo para que la tarjeta lo muestre.
      let cuerpo = '';
      try { cuerpo = (await r.text()).trim().slice(0, 300); } catch { /* sin cuerpo: solo el código */ }
      return { estado: 'failed', motivo: cuerpo ? `GitHub devolvió HTTP ${r.status}: ${cuerpo}` : `GitHub devolvió HTTP ${r.status}.` };
    }
    // M1 (fusión 2026-12-09): si guardar la marca falla (R2 caído) el
    // disparo YA fue aceptado por GitHub (204): se devuelve 'ok' igualmente.
    // El siguiente enqueue podrá disparar de nuevo (redundante pero inocuo:
    // el descargador es idempotente y el workflow tiene concurrency).
    try { await env.MEDIOS.put(DISPATCH_KEY, JSON.stringify({ fecha: new Date().toISOString() }), { httpMetadata: { contentType: 'application/json' } }); } catch { /* marca no guardada: el disparo sí llegó */ }
    return { estado: 'ok' };
  } catch (e) {
    // Timeout (a los 5 s), red caída, DNS: el enqueue sigue OK.
    const expiro = e?.name === 'TimeoutError' || e?.name === 'AbortError';
    return { estado: 'failed', motivo: expiro ? 'GitHub no respondió en 5 s.' : 'No se pudo contactar con GitHub.' };
  }
}
// M1 (estrés 2026-12-09): guarda el último intento de disparo en la cola
// para que /api/lista lo exponga y la tarjeta muestre «en cola desde» y
// «último intento» también tras recargar (un Pendiente con intento fallido
// ya no se ve igual que uno recién añadido). Fail-open: si R2 falla, la
// respuesta del disparo no se toca. No cambia la lógica de disparo, el
// secreto ni el freno: solo anota el resultado.
function intentoDe(d) {
  return { cuando: new Date().toISOString(), estado: d.estado, ...(d.motivo ? { motivo: String(d.motivo).slice(0, 200) } : {}) };
}
async function registrarIntentoDisparo(env, id, d) {
  const ultimoIntento = intentoDe(d);
  try { await mutarCola(env, id, (cola) => cola && { ...cola, ultimoIntento }); } catch { /* no rompe el disparo */ }
}
// ¿Hay una corrida en curso de este workflow en GitHub? (cron de INTER ATC:
// si ya hay una en cola o en curso, no se dispara otra encima.) Si la
// consulta falla, se responde false: la consulta solo evita un duplicado
// y el disparo es el objetivo.
async function workflowEnCurso(env, workflow, repo) {
  const token = env.GITHUB_DISPATCH_TOKEN;
  if (!token) return false;
  try {
    const r = await fetch(apiGithubWorkflow(env, workflow, '/runs?per_page=5', repo), {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        // Igual que el disparo: GitHub exige User-Agent (403 sin él).
        'User-Agent': 'videos-estudio-worker',
      },
      signal: AbortSignal.timeout(DISPATCH_TIMEOUT_MS),
    });
    if (!r.ok) return false;
    const d = await r.json();
    return (d.workflow_runs || []).some((x) => ['queued', 'in_progress', 'waiting', 'requested', 'pending'].includes(x.status));
  } catch { return false; }
}

// --- Varios enlaces a la vez (lote calidad 2026-12-10) --------------------
// POST /api/cola con {urls: [...], calidad}: valida cada URL con las
// mismas reglas que el alta de una sola (extraerVideo + dedupe por ID
// contra cola/índice), hace dedupe también dentro del lote, encola cada
// válida nueva con la misma calidad y responde los conteos
// {agregadas, duplicadas, invalidas, ids, dispatch}. Las líneas vacías no
// cuentan; si no queda ninguna URL válida para revisar, 400. El disparo
// inmediato se hace UNA vez si se agregó al menos un video (el freno de
// 120 s lo puede saltar igual que en el alta simple) y se anota en cada
// video agregado (ultimoIntento, como M1). Sin agregadas no se dispara.
// H3 (2026-12-12): tope de enlaces por lote admin. 200 cubre la
// siembra grande (los 105 «Me gusta», Cursos) sin dejar que un pegado
// gigante monopolice el Worker (cada enlace lee/escribe R2 en serie).
const MAX_ENLACES_LOTE = 200;
async function agregarVarios(env, body) {
  if (body.urls.length > MAX_ENLACES_LOTE)
    return error(400, `El lote trae más de ${MAX_ENLACES_LOTE} enlaces. Pega como máximo ${MAX_ENLACES_LOTE} por lote.`);
  const calidad = normalizarCalidad(body.calidad);
  // Modos (lote mejoras 2026-12-10): un modo para todo el lote — 'video'
  // (defecto), 'solo-audio' o 'guardar'. soloAudio: true sigue valiendo
  // como alias de 'solo-audio' (lote de audio).
  const modo = normalizarModo(body);
  const soloAudio = modo === 'solo-audio';
  // Carpeta del lote (override manual, una para todos los del pegado): si
  // viene válida manda para todos; si no viene, cada video va a su carpeta
  // automática por origen (lote 2026-12-10: YouTube / Instagram /
  // Facebook / Spotify). La carpeta se crea al encolar cada video (asegurarCarpeta).
  // Con modo 'guardar' la carpeta se registra como dato informativo en el
  // historial (defecto la automática por origen).
  const carpetaLote = normalizarCarpeta(body.carpeta);
  const lineas = body.urls.flatMap((u) => separarEnlaces(u));
  // Un solo elemento puede traer muchos enlaces pegados: el tope vale
  // también tras separar, no solo sobre body.urls.
  if (lineas.length > MAX_ENLACES_LOTE)
    return error(400, `El lote trae más de ${MAX_ENLACES_LOTE} enlaces. Pega como máximo ${MAX_ENLACES_LOTE} por lote.`);
  if (!lineas.length) return error(400, 'Pega al menos un enlace.');
  let agregadas = 0, duplicadas = 0, agregadasDescarga = 0, guardadasCurso = 0;
  const invalidas = [];
  const repetidos = [];
  const ids = [];
  const vistos = new Set();
  const indice = await leerIndice(env);
  // Dedupe/recuento una vez por lote (2026-12-14): el índice en Map
  // (antes find O(n) por enlace sobre 1.300+ videos) y cada carpeta se
  // asegura una sola vez por lote (antes leerCarpetas por enlace).
  const indicePorId = new Map(indice.videos.map((v) => [v.id, v]));
  const carpetasAseguradas = new Set();
  // Spotify (lote mejoras): un enlace de Spotify con modo 'video' se
  // fuerza a solo-audio; la respuesta lo avisa (forzadoSoloAudio).
  let forzadoSoloAudio = false;
  // Cursos del pegado: se guardan juntos al final (guardarCursos).
  const cursos = [];
  // Lápidas de una vez: un borrado a ciegas por enlace más el resto de
  // operaciones pasaba el tope de una petición con 200 enlaces, y los
  // últimos se quedaban sin su «último intento».
  const lapidas = new Set(modo === 'guardar' ? [] : await listarClaves(env.MEDIOS, 'borrado/'));
  // Con la VM el resultado del «disparo» se sabe de antemano: va en la misma
  // escritura en vez de leer y reescribir cada entrada al final.
  const vm = corredorVm(env);
  for (const url of lineas) {
    // Carpeta Cursos explícita en el lote: todo enlace https se guarda
    // como curso externo cu: (extraerCurso), sin descarga sea cual sea
    // el modo. Sin ella, extraerVideo de siempre.
    const v = carpetaLote === CARPETA_CURSOS ? extraerCurso(url) : extraerVideo(url);
    if (!v) { invalidas.push(url); continue; }
    const id = v.id;
    if (vistos.has(id)) { duplicadas++; continue; }
    vistos.add(id);
    // Carpeta de este video: el override del lote si lo hay; si no, la
    // automática por su origen (lote 2026-12-10).
    const carpeta = v.curso ? CARPETA_CURSOS : (carpetaLote || carpetaParaVideo(v));
    // Cursos (corrección 2026-12-12): se guardan y se ven, no
    // se descargan — sea cual sea el modo elegido en el formulario.
    if (v.curso) {
      cursos.push({ v });
      continue;
    }
    // Modo 'guardar' (lote mejoras §5a): la carpeta se registra como dato
    // informativo en el historial (defecto 'General', no la automática por
    // origen); el override manual del lote sí manda.
    if (modo === 'guardar') {
      const carpetaGuardar = carpetaLote || CARPETA_DEFECTO;
      const yaGuardado = await withLock(id, async () => {
        const enIndice = indicePorId.get(id);
        const enCola = await leerCola(env, id);
        if ((enIndice && enIndice.estado === 'listo') || (enCola && (enCola.estado === 'pendiente' || enCola.estado === 'descargando' || enCola.estado === 'listo')))
          return true;
        if (await leerHistorial(env, id)) return true;
        const ahora = new Date().toISOString();
        const titulo = v.origen === 'youtube' ? await tituloOEmbed(v.url) : null;
        await mutarHistorial(env, id, (h) => h ? null : { id, origen: v.origen, url: v.url, titulo, duracionSeg: null, tamano: null, calidad: null, carpeta: carpetaGuardar, primeraVez: ahora, ultimaVez: ahora, veces: 1, visto: true, ultimoVisto: ahora, guardado: true });
        return false;
      });
      if (yaGuardado) duplicadas++;
      else { agregadas++; ids.push(id); }
      continue;
    }
    // Spotify con modo 'video' (lote mejoras §5c): se fuerza a
    // solo-audio; con modo 'solo-audio' ya lo era (sin aviso extra).
    const soloAudioEntrada = soloAudio || esSoloAudioForzado(v.origen);
    if (esSoloAudioForzado(v.origen) && modo === 'video') forzadoSoloAudio = true;
    const duplicado = await withLock(id, async () => {
      const enIndice = indicePorId.get(id);
      let salida = false;
      await mutarCola(env, id, async (enCola) => {
        salida = false;
        // Mismas reglas que el alta simple: listo en índice o
        // pendiente/descargando/listo en cola duplica; un error se puede
        // volver a añadir (reinicia intentos a 0).
        if ((enIndice && enIndice.estado === 'listo') || (enCola && (enCola.estado === 'pendiente' || enCola.estado === 'descargando' || enCola.estado === 'listo')))
          { salida = true; return null; }
        // Historial (lote 2026-12-10): si no está en la lista pero ya se
        // descargó antes, no se encola ni se quita la lápida: se reporta
        // como repetido y el cliente pregunta. Un video en error en la
        // lista no pregunta (el error no genera historial y su reintento
        // es el camino normal). Con repetidoConfirmado se salta el chequeo.
        const enError = enCola?.estado === 'error' || enIndice?.estado === 'error';
        if (!enError && body.repetidoConfirmado !== true) {
          const h = await leerHistorial(env, id);
          // Se devuelve la entrada misma (truthy, objeto): el llamador la
          // distingue del `true` de duplicado y compone repetidos[] sin
          // releer (entre ambas lecturas podría borrarse del historial).
          if (h) { salida = h; return null; }
        }
        const entrada = { id, url: v.url, origen: v.origen, estado: 'pendiente', fecha: new Date().toISOString(), intentos: 0, calidad, carpeta, ...(soloAudioEntrada ? { soloAudio: true } : {}), ...(v.serie ? { serie: true } : {}), ...(v.historia ? { historia: true, prioridad: 'alta', ...(v.usuario ? { autorUsuario: v.usuario } : {}) } : {}), ...(v.origen === 'spotify' ? { spotifyUrl: url, intentoBusqueda: intentoBusquedaSpotify(enCola, enIndice), ...(parseSpotify(url)?.tipo ? { spotifyTipo: parseSpotify(url).tipo } : {}) } : {}), ...(vm ? { ultimoIntento: intentoDe(vm) } : {}) };
        if (enCola?.estado === 'error') { entrada.titulo = enCola.titulo; }
        // Reintentar conserva las partes ya subidas (lote partes 2026-12-10):
        // la siguiente corrida las reutiliza sin re-descargarlas; sin esto el
        // botón Reintentar tiraría el trabajo de las partes completadas.
        if (enCola?.estado === 'error' && Array.isArray(enCola.partes) && enCola.partes.length) entrada.partes = enCola.partes;
        if (enIndice?.estado === 'error') entrada.titulo = enIndice.titulo;
        if (!carpetasAseguradas.has(carpeta)) {
          carpetasAseguradas.add(carpeta);
          await asegurarCarpeta(env, carpeta);
        }
        if (lapidas.has(`borrado/${id}.json`)) await quitarLapida(env, id);
        return entrada;
      });
      return salida;
    });
    if (duplicado && typeof duplicado === 'object') {
      repetidos.push({ id, url: v.url, ...resumenHistorial(duplicado) });
    }
    else if (duplicado) duplicadas++;
    else { agregadas++; agregadasDescarga++; ids.push(id); }
  }
  if (cursos.length) {
    const guardados = await guardarCursos(env, cursos);
    guardadasCurso = guardados.length;
    agregadas += guardados.length; duplicadas += cursos.length - guardados.length;
    ids.push(...guardados);
  }
  let dispatch = null, motivo = null;
  // Con modo 'guardar' no se dispara nada: no hay descarga que correr.
  if (agregadasDescarga > 0 && modo !== 'guardar') {
    const d = await dispararDescargador(env);
    dispatch = d.estado;
    if (d.motivo) motivo = d.motivo;
    // En paralelo acotado: en serie era un leer+escribir R2 por enlace
    // al final del lote (el cajero recuentaba al cerrar).
    if (!vm) await enParalelo(ids, (id) => registrarIntentoDisparo(env, id, d), 10);
  }
  return json({ ok: true, agregadas, duplicadas, repetidos, invalidas, ids, ...(modo === 'guardar' || guardadasCurso ? { guardadas: (modo === 'guardar' ? agregadas : guardadasCurso) } : {}), ...(forzadoSoloAudio ? { forzadoSoloAudio: true } : {}), ...(dispatch ? { dispatch } : {}), ...(motivo ? { motivo } : {}) });
}

const AUDIO_MAX_INTENTOS = 3; // espejo del descargador

// --- Página ----------------------------------------------------------------
// Versión de la app (2026-12-14): va incrustada en la página y en el SW.
// Al subirla, el SW cambia byte a byte (el navegador instala el nuevo),
// la caché del shell se renueva y las viejas se borran en activate. La
// caché de medios offline NO se renombra: ahí viven los videos guardados.
// .8 (fusión «Videos y estados» 2026-12-15): incluye lo de .7 (fuera
// peso de tarjeta y línea resumen almacenamiento; vivo estaba en .6)
// y la app fusionada consume esta misma API por /ve/* en biblioteca.
// La API pública no se cierra, el reloj de datos en vivo y los bindings
// R2 no se mueven, y la caché offline de este origen no se renombra.
const VE_VERSION = '2026-12-22.4';
const PAGINA = `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#141821"><meta name="app-version" content="${VE_VERSION}"><title>Videos para estudiar</title>
<link rel="icon" href="/icon.svg">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="apple-touch-icon" href="/icon-180.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="Videos estudio">
<style>
:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;background:#101828;color:#f2f4f7;font:16px/1.5 system-ui,-apple-system,sans-serif;min-height:100svh}
header{padding:20px 16px 0;max-width:680px;margin:0 auto}h1{font-size:1.35rem;margin:0}
main{max-width:680px;margin:0 auto;padding:8px 16px 40px}
form{display:flex;flex-direction:column;gap:8px;margin:16px 0 6px}textarea{flex:1;min-width:0;min-height:132px;padding:14px;border-radius:12px;border:1px solid #344054;background:#1d2939;color:#f2f4f7;font-size:16px;line-height:1.5;resize:vertical;font-family:inherit}
#contador-links{display:none;gap:6px;flex-wrap:wrap;align-items:center}
#contador-links.ver{display:flex;animation:entrar .22s ease-out backwards}
#contador-links .chip{font-size:.82rem;padding:4px 10px}
#contador-links .chip.total{background:#344054;color:#f2f4f7}
#contador-links .chip.bien{background:#067647;color:#fff}
#contador-links .chip.duplicado{background:#b54708;color:#fedf89}
#contador-links .chip.mal{background:#b42318;color:#fecdca}
#links-detectados{display:none;flex-direction:column;gap:6px;max-height:190px;overflow:auto}
#links-detectados.ver{display:flex}
.link-detectado{display:flex;gap:8px;align-items:center;background:#1d2939;border:1px solid #344054;border-radius:10px;padding:7px 10px;font-size:.85rem;animation:entrar .22s ease-out backwards}
.link-detectado.invalido{border-color:#b42318}
.link-detectado.duplicado{border-color:#b54708}
.link-detectado .url-link{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#d0d5dd}
.link-detectado .quitar-link{padding:0;width:36px;min-height:36px;flex:none;background:transparent;border:1px solid #344054;color:#98a2b3;font-size:14px}
#anadir-todos{min-height:48px;padding:12px 20px}
.fila-form{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.fila-form label{color:#98a2b3;font-size:.85rem}
.fila-form select{padding:7px 10px;border-radius:10px;border:1px solid #344054;background:#1d2939;color:#f2f4f7;font-size:15px;min-height:38px}
.fila-form #carpeta{flex:1;min-width:0}
.fila-form button{flex:1 1 100%;min-height:52px;font-size:16px;border-radius:12px}
/* Animaciones de tu biblioteca (interfaz/css/app.css), reutilizadas tal
   cual: «entrar» .22s ease-out (entrada de vista), «asomar» .45s
   cubic-bezier(.2,.8,.2,1) (personaje junto al título), «saltito» .5s,
   botones .18s/.12s con :active scale(.97), tarjeta .15s con hover
   translateY(-2px), aviso .2s desde translateY(20px) y el deslizado
   .28s cubic-bezier(.2,.8,.2,1) del selector de sección. Sin librería. */
@keyframes entrar{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@keyframes asomar{from{transform:translateY(16px) scale(.9);opacity:0}to{transform:none;opacity:1}}
@keyframes saltito{40%{transform:translateY(-8px) rotate(-4deg)}100%{transform:none}}
@keyframes salir{to{opacity:0;transform:translateY(-4px)}}
/* Filtros por secciones (2026-12-11): una fila compacta —Todas, Me gusta
   y los toggles Redes/Géneros/Carpetas— y los chips de cada sección solo
   al abrirla. Píldora de .filtros de biblioteca (borde, radio 999,
   padding 6/14); solo la activa va morada, ya no toda la pared. */
#filtros{margin:0 0 10px}
.filtros-fila{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
#filtros button{padding:6px 12px;font-size:13.5px;min-height:44px;border-radius:999px;border:1px solid #344054;background:#1d2939;color:#f2f4f7;font-weight:600;transition:background-color .18s,border-color .18s,color .18s,transform .12s}
#filtros button:hover{border-color:#7a5af8}
#filtros button:active{transform:scale(.97)}
#filtros button.activa{background:#7a5af8;border-color:#7a5af8;color:#fff}
#filtros button.destacada{border-color:#6941c6;color:#d9d6fe}
#filtros button.destacada.activa{background:#7a5af8;color:#fff}
#filtros .chev-filtro{display:inline-block;margin-left:5px;color:#98a2b3;transition:transform .18s}
#filtros button[aria-expanded="true"] .chev-filtro{transform:rotate(90deg)}
#filtros button[aria-expanded="true"]{border-color:#7a5af8;color:#d9d6fe}
/* Panel de sección: despliega con el .28s del selector de biblioteca. */
.filtros-panel{display:grid;grid-template-rows:0fr;transition:grid-template-rows .28s cubic-bezier(.2,.8,.2,1)}
.filtros-panel.abierto{grid-template-rows:1fr}
.filtros-panel>div{overflow:hidden;min-height:0}
.filtros-chips{display:flex;gap:6px;flex-wrap:wrap;padding-top:8px}
.filtros-panel.abierto .filtros-chips button{animation:entrar .22s ease-out backwards;animation-delay:calc(var(--i,0)*30ms)}
/* Carpetas cerradas (2026-12-11): la lista se agrupa por carpeta —la
   automática es la red/tipo de descarga, la manual manda— y cada grupo
   nace cerrado; el encabezado solo lleva nombre, conteos y chevrón.
   En «Todas» los grupos viven dentro de su sección (Redes/Géneros/
   Carpetas, también cerrada) y Me gusta va destacada arriba. */
.seccion-grupo{margin:0 0 8px}
.seccion-grupo>summary{list-style:none;cursor:pointer;display:flex;gap:8px;align-items:center;padding:8px 4px;font-weight:700;font-size:.95rem;color:#d0d5dd;min-height:44px}
.seccion-grupo>summary::-webkit-details-marker{display:none}
.seccion-grupo .conteo{color:#98a2b3;font-weight:400}
.seccion-grupo .chev{margin-left:auto;color:#98a2b3;transition:transform .18s}
.seccion-grupo[open] .chev{transform:rotate(90deg)}
.seccion-cuerpo{animation:entrar .22s ease-out backwards;padding-left:2px}
.carpeta-grupo{margin:0 0 8px}
.carpeta-grupo>summary{list-style:none;cursor:pointer;display:flex;gap:8px;align-items:center;background:#1d2939;border:1px solid #344054;border-radius:12px;padding:10px 12px;font-weight:700;min-height:44px;transition:border-color .18s,background-color .18s}
.carpeta-grupo>summary:hover{border-color:#475467}
.carpeta-grupo>summary::-webkit-details-marker{display:none}
.carpeta-grupo.destacada>summary{border-color:#6941c6;background:#241a45}
.carpeta-grupo.destacada>summary:hover .corazon{animation:saltito .5s ease-out}
.carpeta-grupo .conteo{color:#98a2b3;font-weight:400}
.carpeta-grupo .chev{margin-left:auto;color:#98a2b3;transition:transform .18s}
.carpeta-grupo[open] .chev{transform:rotate(90deg)}
.carpeta-cuerpo{margin-top:10px;animation:entrar .22s ease-out backwards}
.mostrar-mas{width:100%;min-height:44px;margin:0 0 12px}
#lista.entrando{animation:entrar .22s ease-out backwards}
#historial{margin:8px 0 0}#historial summary{cursor:pointer;font-weight:700;padding:10px 0}
.fila-hist{display:flex;gap:12px;align-items:center;background:#1d2939;border:1px solid #344054;border-radius:12px;padding:10px 12px;margin:0 0 8px}
.fila-hist .hist-cuerpo{flex:1;min-width:0}.fila-hist .hist-titulo{font-weight:700;overflow-wrap:anywhere}
.fila-hist .meta{margin:2px 0 0}.fila-hist button{padding:10px 14px;font-size:14px;min-height:44px;flex:none}
#gestion-carpetas{display:flex;gap:6px;align-items:center;margin:0 0 10px}
#gestion-carpetas select{flex:1;min-width:0;padding:9px;border-radius:10px;border:1px solid #344054;background:#1d2939;color:#f2f4f7;font-size:14px;min-height:44px}
#gestion-carpetas button{padding:8px 12px;font-size:13.5px;min-height:44px;flex:none}
.chip.carpeta{background:#344054;color:#d0d5dd}
/* Insignia de origen con el color de su red (limpieza UI 2026-12-11). */
.chip.origen.youtube{background:#b42318;color:#fee4e2}
.chip.origen.instagram{background:#a11043;color:#ffd6e8}
.chip.origen.facebook{background:#175cd3;color:#d1e9ff}
.chip.origen.spotify{background:#067647;color:#d3f8df}
.chip.origen.tiktok{background:#101828;color:#f2f4f7;border:1px solid #475467}
.chip.origen.vimeo{background:#175cd3;color:#d1e9ff}
.chip.origen.dailymotion{background:#363f72;color:#d9d6fe}
.chip.origen.archive{background:#7a2e0e;color:#fee4e2}
.chip.origen.ted{background:#b42318;color:#fee4e2}
.chip.origen.x{background:#101828;color:#f2f4f7;border:1px solid #475467}
.chip.origen.reddit{background:#b54708;color:#fedf89}
.chip.origen.twitch{background:#6941c6;color:#d9d6fe}
.chip.origen.soundcloud{background:#dc6803;color:#fef0c7}
.chip.origen.bandcamp{background:#1da0c3;color:#e0f7ff}
.chip.origen.khan{background:#027a48;color:#d3f8df}
.chip.origen.coursera{background:#175cd3;color:#d1e9ff}
.chip.origen.edx{background:#363f72;color:#d9d6fe}
.chip.origen.curso{background:#027a48;color:#d3f8df}
.chip.externo{background:#027a48;color:#fff;padding:0;width:20px;height:20px;line-height:20px;text-align:center;font-size:.8rem;flex:none}
#reproductor iframe{width:100%;aspect-ratio:16/9;border:0;border-radius:10px;background:#000}
select.mover{padding:0 6px;border-radius:8px;border:1px solid #344054;background:#1d2939;color:#98a2b3;font-size:13px;min-height:44px;max-width:118px}
button{padding:12px 16px;border-radius:10px;border:0;background:#7a5af8;color:#fff;font-weight:700;font-size:15px;cursor:pointer;transition:background-color .18s,border-color .18s,transform .12s}button:active{transform:scale(.97)}
button.sec{background:#1d2939;color:#f2f4f7;border:1px solid #344054}button.peligro{background:#b42318}
.ayuda{color:#98a2b3;font-size:.85rem;margin:0 0 16px}
#aviso{background:#1d2939;border:1px solid #344054;border-radius:10px;padding:10px 12px;margin:0 0 12px;display:none}
#aviso.sinconexion{border-color:#f79009;color:#fec84b}
.tarjeta{display:flex;gap:12px;background:#1d2939;border:1px solid #344054;border-radius:14px;padding:12px;margin:0 0 12px;align-items:flex-start;transition:transform .15s,border-color .15s}.tarjeta:hover{transform:translateY(-2px);border-color:#475467}.tarjeta.entrando{animation:entrar .22s ease-out backwards}
.tarjeta img{width:112px;height:63px;object-fit:cover;border-radius:8px;background:#0b1220;flex:none}
.tarjeta .cuerpo{flex:1;min-width:0}.tarjeta h2{font-size:1rem;margin:0 0 4px;overflow-wrap:anywhere}
.meta{color:#98a2b3;font-size:.85rem;margin:0 0 8px;display:flex;gap:6px;align-items:center;flex-wrap:wrap}.chip{display:inline-block;padding:2px 8px;border-radius:999px;font-size:.78rem;font-weight:700}
.chip.pendiente{background:#6941c6;color:#d9d6fe}.chip.error{background:#b42318;color:#fecdca}
.chip.descargando{background:#b54708;color:#fedf89}
/* Sin conexión en palabras (iconos elementales 2026-12-15): no depender
   solo del relleno del ✓ para distinguirlo de «descargado». */
.chip.guardado{background:#067647;color:#fff;padding:2px 8px;flex:none}
.chip.descargado{background:transparent;border:1.5px solid #067647;color:#32d583;padding:0;width:20px;height:20px;line-height:17px;text-align:center;font-size:.8rem;flex:none}
.chip.no-cargado{background:transparent;border:1.5px solid #b42318;color:#f97066;padding:0;width:20px;height:20px;line-height:17px;text-align:center;font-size:.75rem;flex:none}
.chip.origen{padding:0;width:22px;height:22px;line-height:22px;text-align:center;font-size:.78rem;border-radius:50%;flex:none}
.meta .ico-info{font-size:.92rem;line-height:1;cursor:default}
.meta .dato{white-space:nowrap}
.tarjeta h2.sin-titulo{color:#98a2b3;font-style:italic;font-weight:600}
.acciones .principal{padding:0;width:48px;min-height:48px;border-radius:50%;font-size:19px;display:inline-flex;align-items:center;justify-content:center}
.mover-wrap{position:relative;display:inline-flex;width:44px;min-height:44px;align-items:center;justify-content:center;background:#1d2939;border:1px solid #344054;border-radius:10px;font-size:17px}
.mover-wrap select.mover{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer}
.progreso{height:6px;background:#344054;border-radius:999px;margin:8px 0 0;overflow:hidden}.progreso i{display:block;height:100%;background:#2e90fa;border-radius:999px;transition:width .28s cubic-bezier(.2,.8,.2,1)}
.acciones{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.acciones button{padding:10px 14px;font-size:14px;min-height:44px}
.acciones .principal{padding:10px 20px}
.acciones .icono{padding:0;width:44px;min-height:44px;display:inline-flex;align-items:center;justify-content:center;font-size:17px}
.thumb-ph{width:112px;height:63px;border-radius:8px;background:#0b1220;flex:none;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#667085}.thumb-ico{font-size:18px;line-height:1}.thumb-txt{font-size:10px;margin-top:2px}
.espera{color:#98a2b3;font-size:.85rem;margin:0 0 8px}
.nota{color:#98a2b3;font-size:.85rem;margin:8px 0 0}
#reproductor{display:none;background:#0b1220;border:1px solid #344054;border-radius:14px;padding:12px;margin:0 0 16px}#reproductor.entrando{animation:asomar .45s cubic-bezier(.2,.8,.2,1) both}
#reproductor h2{font-size:1rem;margin:0 0 8px}#reproductor video{width:100%;border-radius:10px;background:#000;max-height:60svh}
#reproductor audio{width:100%;border-radius:10px;background:#000}
#reproductor video::cue{background:rgba(0,0,0,.75);color:#fff;font-size:1rem}
/* Visor de historias IG (2026-12-14): 9:16 centrado, barras y anterior/siguiente. */
#reproductor video.historia{aspect-ratio:9/16;width:min(100%,calc(80svh*9/16));max-height:80svh;object-fit:contain;margin-left:auto;margin-right:auto;display:block}
#historia-nav{display:none;align-items:center;gap:10px;max-width:480px;margin:8px auto 0}
#historia-barras{display:flex;gap:4px;flex:1}
#historia-barras i{flex:1;height:3px;border-radius:2px;background:#344054}
#historia-barras i.activa{background:#f2f4f7}
#pegar-links{margin:6px 0}
#reproductor .cerrar{margin-top:8px}
#rep-aviso{background:#1d2939;border:1px solid #f79009;color:#fec84b;border-radius:10px;padding:10px 12px;margin:8px 0 0}
#rep-aviso button{margin-left:8px;padding:8px 12px;font-size:14px;min-height:40px}
.fila-modo{display:flex;gap:6px;flex-wrap:wrap;border:0;padding:0;margin:0}
.fila-modo label{display:inline-flex;align-items:center;gap:6px;padding:8px 14px;min-height:42px;border-radius:999px;border:1px solid #344054;background:#1d2939;color:#d0d5dd;font-size:.92rem;font-weight:600;cursor:pointer;transition:background-color .18s,border-color .18s,color .18s,transform .12s}
.fila-modo label:active{transform:scale(.97)}
.fila-modo label:has(input:checked){background:#7a5af8;border-color:#7a5af8;color:#fff}
.fila-modo input{position:absolute;opacity:0;width:1px;height:1px}
.fila-modo label:has(input:focus-visible){outline:2px solid #b2ddff;outline-offset:2px}
#momentos{margin-top:12px;border-top:1px solid #344054;padding-top:12px;display:none}
#momentos h3{font-size:.95rem;margin:0 0 8px}#momentos input{padding:10px;border-radius:10px;border:1px solid #344054;background:#1d2939;color:#f2f4f7;font-size:15px}
#momentos .fila-momento{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:0 0 8px}
#momentos .fila-momento label{color:#98a2b3;font-size:.9rem}
#momentos .fila-momento input.tiempo{width:76px}#momentos .fila-momento input.titulo{flex:1;min-width:120px}
.momento{display:flex;gap:8px;align-items:center;flex-wrap:wrap;background:#1d2939;border:1px solid #344054;border-radius:10px;padding:8px 10px;margin:0 0 8px}
.panel-voz{margin-top:10px;border-top:1px solid #344054;padding-top:10px}
.panel-voz .fila-voz{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:0 0 8px}
.panel-voz label{color:#98a2b3;font-size:.9rem}
.panel-voz input{padding:10px;border-radius:10px;border:1px solid #344054;background:#1d2939;color:#f2f4f7;font-size:15px}
.panel-voz input.tiempo{width:76px}.panel-voz input.nombre-voz{flex:1;min-width:140px}
.panel-voz .consent-voz{display:flex;gap:14px;flex-wrap:wrap;margin:0 0 8px}
.panel-voz .consent-voz label{color:#f2f4f7;display:flex;gap:6px;align-items:center}
.momento .mom-titulo{font-weight:700}.momento .meta{margin:0}.momento button{padding:8px 12px;font-size:14px;min-height:40px}
.acciones a{display:inline-flex;align-items:center;padding:10px 14px;font-size:14px;min-height:44px;border-radius:10px;background:#1d2939;color:#f2f4f7;border:1px solid #344054;font-weight:700;text-decoration:none;cursor:pointer}
button:disabled{opacity:.55;cursor:default}
#tostada{position:fixed;left:12px;right:12px;bottom:12px;max-width:480px;margin:0 auto;background:#067647;color:#fff;padding:12px 16px;border-radius:12px;font-weight:700;font-size:15px;line-height:1.4;z-index:10;text-align:left;box-shadow:0 4px 16px rgba(0,0,0,.45);pointer-events:none;opacity:0;visibility:hidden;transform:translateY(20px);transition:transform .2s,opacity .2s,visibility .2s}#tostada.ver{opacity:1;visibility:visible;transform:none}
#tostada.error{background:#b42318}#tostada.con-accion{pointer-events:auto;display:flex;align-items:center;gap:12px}#tostada .tostada-txt{flex:1;min-width:0}#tostada .tostada-accion{flex:none;min-height:44px;padding:8px 16px;border-radius:10px;border:1px solid rgba(255,255,255,.65);background:transparent;color:#fff;font-weight:800;font-size:15px;cursor:pointer}
.vacio{color:#98a2b3;text-align:center;padding:28px 0}
.esqueleto{padding:8px 0}.esqueleto i{display:block;height:52px;border-radius:12px;background:#1d2939;border:1px solid #344054;margin:0 0 10px;animation:ve-pulso 1.2s ease-in-out infinite alternate}
@keyframes ve-pulso{from{opacity:.45}to{opacity:1}}
#enlaces-video{margin-top:12px;border-top:1px solid #344054;padding-top:12px;display:none}
#enlaces-video h3{font-size:.95rem;margin:0 0 8px}
.enlace{display:flex;gap:8px;align-items:center;flex-wrap:wrap;background:#1d2939;border:1px solid #344054;border-radius:10px;padding:8px 10px;margin:0 0 8px}
.enlace .dom{font-weight:700;overflow-wrap:anywhere}
.enlace a{color:#b2ddff;text-decoration:none;overflow-wrap:anywhere}
.enlace button{padding:8px 12px;font-size:14px;min-height:40px}
.enlace select{padding:8px;border-radius:8px;border:1px solid #344054;background:#101828;color:#f2f4f7;font-size:14px;min-height:40px}
.enlace .apariciones{flex-basis:100%;color:#98a2b3;font-size:.85rem;display:flex;gap:6px;flex-wrap:wrap}
.enlace .apariciones button{padding:4px 10px;font-size:13px;min-height:36px}
#enlaces-global{margin:8px 0 0}#enlaces-global summary{cursor:pointer;font-weight:700;padding:10px 0}
#enlaces-global .fila-buscar{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 12px}
#enlaces-global input{flex:1;min-width:140px;padding:10px;border-radius:10px;border:1px solid #344054;background:#1d2939;color:#f2f4f7;font-size:15px}
#enlaces-global .fila-buscar button{padding:10px 14px;font-size:14px;min-height:44px}
#enlaces-global h3{font-size:.95rem;margin:14px 0 8px;color:#d0d5dd}
.enlace .videos-enlace{flex-basis:100%;color:#98a2b3;font-size:.85rem}
.enlace .videos-enlace button{padding:4px 10px;font-size:13px;min-height:36px;margin:2px 4px 2px 0}
#historial[open]>div,#enlaces-global[open]>div,#enlaces-global[open]>#lista-enlaces-global{animation:entrar .22s ease-out backwards}
.fila-hist,.momento,.enlace{animation:entrar .22s ease-out backwards}
textarea,select,input{transition:border-color .18s}textarea:focus,select:focus,input:focus{border-color:#7a5af8;outline:none}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}.tarjeta:hover,button:active{transform:none}}
footer{color:#667085;font-size:.8rem;text-align:center;padding:0 16px 24px}

/* UI suave 2026-12-14: recursos galería LifeFX (tokens sobrios, radio
   12, sombra leve, entrada rise .55s, halo cursor-luz) adaptados a
   oscuro. Elegir simple: modo segmentado 3 iguales, filtros una fila
   deslizable, gestión de carpetas plegada. */
:root{--suave-bg:#141821;--suave-card:rgba(255,255,255,.045);--suave-line:rgba(255,255,255,.09);--suave-txt:#e8eaf0;--suave-mut:#9aa3b2;--suave-acc:#8f86e8;--suave-acc2:#6fc3c7}
body{background:radial-gradient(900px 480px at 85% -10%,rgba(143,134,232,.16),transparent 60%),radial-gradient(700px 420px at -10% 0,rgba(111,195,199,.10),transparent 55%),var(--suave-bg);color:var(--suave-txt)}
header{padding-top:26px}h1{font-size:1.2rem;font-weight:650;letter-spacing:-.01em}
form{background:var(--suave-card);border:1px solid var(--suave-line);border-radius:20px;padding:14px;backdrop-filter:blur(10px) saturate(1.15);box-shadow:0 10px 30px rgba(0,0,0,.22);animation:rise .55s cubic-bezier(.2,.8,.2,1) both}
@keyframes rise{from{opacity:0;transform:translateY(14px) scale(.985)}to{opacity:1;transform:none}}
textarea{min-height:64px;border-radius:14px;border-color:transparent;background:rgba(0,0,0,.22);padding:9px 12px;line-height:1.4}
textarea::placeholder{color:var(--suave-mut)}
.fila-modo{display:grid;grid-template-columns:1fr 1fr 1fr;gap:4px;background:rgba(0,0,0,.25);border-radius:14px;padding:4px}
.fila-modo label{justify-content:center;border:0;background:transparent;color:var(--suave-mut);border-radius:11px;min-height:44px;font-weight:600}
.fila-modo label:has(input:checked){background:rgba(143,134,232,.28);color:#fff;box-shadow:inset 0 0 0 1px rgba(143,134,232,.45)}
.fila-form{gap:8px}.fila-form label{position:absolute;left:-9999px}
.fila-form select{flex:1;border-radius:12px;border-color:var(--suave-line);background:rgba(0,0,0,.22);color:var(--suave-txt);min-height:46px}
.fila-form button{background:linear-gradient(135deg,var(--suave-acc),#7a72d6);border-radius:14px;min-height:50px;font-weight:650;box-shadow:0 6px 18px rgba(122,114,214,.28)}
#filtros{margin:14px 0 4px}.filtros-fila{flex-wrap:nowrap;overflow-x:auto;padding:2px 2px 8px;scrollbar-width:none;-webkit-overflow-scrolling:touch}
.filtros-fila::-webkit-scrollbar{display:none}
#filtros button{flex:none;border-color:var(--suave-line);background:var(--suave-card);color:var(--suave-mut);font-weight:600;min-height:44px;padding:7px 14px}
#filtros button.activa{background:rgba(143,134,232,.30);border-color:rgba(143,134,232,.5);color:#fff}
#filtros button.destacada{border-color:var(--suave-line);color:var(--suave-txt)}
#filtros button.destacada.activa{background:rgba(143,134,232,.30);color:#fff}
.filtros-chips{flex-wrap:nowrap;overflow-x:auto;padding-bottom:8px;scrollbar-width:none}
#gestion-wrap{margin:0 0 8px}#gestion-wrap>summary{list-style:none;cursor:pointer;color:var(--suave-mut);font-size:.88rem;padding:8px 4px;min-height:44px;display:flex;align-items:center}
#gestion-wrap>summary::-webkit-details-marker{display:none}
#gestion-carpetas select,#gestion-carpetas button{border-color:var(--suave-line);background:var(--suave-card);color:var(--suave-txt);border-radius:12px}
.carpeta-grupo>summary{background:var(--suave-card);border-color:transparent;border-radius:16px;padding:13px 14px;font-weight:650}
.carpeta-grupo.destacada>summary{background:rgba(143,134,232,.14);border-color:rgba(143,134,232,.28)}
.seccion-grupo>summary{color:var(--suave-txt);font-weight:650}
.tarjeta,.fila-hist,.momento,.enlace,.link-detectado{background:var(--suave-card);border-color:transparent;border-radius:16px}
.tarjeta:hover{border-color:var(--suave-line);box-shadow:0 6px 18px rgba(0,0,0,.22)}
button{background:var(--suave-acc)}button.sec{background:var(--suave-card);border-color:var(--suave-line);color:var(--suave-txt)}
.chip.pendiente{background:rgba(143,134,232,.25);color:#d8d4ff}
.progreso{background:rgba(255,255,255,.10)}.progreso i{background:linear-gradient(90deg,var(--suave-acc),var(--suave-acc2))}
#historial summary,#enlaces-global summary,#ideas-ig summary{color:var(--suave-mut);font-weight:650}
#ideas-ig{margin:8px 0 0}#ideas-ig summary{cursor:pointer;padding:10px 0}
#ideas-ig .fila-buscar{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 12px}
#ideas-ig input{flex:1;min-width:0;padding:10px 12px;border-radius:12px;border:1px solid var(--suave-line);background:rgba(0,0,0,.22);color:var(--suave-txt);font-size:15px;min-height:44px}
#ideas-ig input::placeholder{color:var(--suave-mut)}
#ideas-ig[open]>div,#ideas-ig[open]>#lista-ideas-ig{animation:entrar .22s ease-out backwards}
.idea-ig{display:flex;gap:10px;align-items:flex-start;background:var(--suave-card);border:1px solid transparent;border-radius:16px;padding:12px;margin:0 0 8px;animation:entrar .22s ease-out backwards}
.idea-ig .idea-cuerpo{flex:1;min-width:0}
.idea-ig .idea-usuario{font-weight:700;color:var(--suave-txt);text-decoration:none;overflow-wrap:anywhere}
.idea-ig .idea-nombre{color:var(--suave-mut);font-size:.88rem;overflow-wrap:anywhere}
.idea-ig .idea-ejemplo{display:block;margin-top:4px;color:#b2ddff;text-decoration:none;font-size:.9rem;overflow-wrap:anywhere}
.idea-ig .idea-conteo{flex:none;background:rgba(143,134,232,.25);color:#d8d4ff;border-radius:999px;padding:2px 9px;font-size:.78rem;font-weight:700;white-space:nowrap}
footer{color:#6b7382}

/* Deslizar tarjetas (2026-12-14, orden de el dueño): opción que él
   activa con el interruptor; apagada por defecto y guardada en el
   dispositivo. Derecha = Me gusta (fondo verde ❤️ a la izquierda),
   izquierda = eliminar (fondo rojo 🗑 a la derecha). Apagada, la
   envoltura no cambia nada visual: los fondos van ocultos. */
.tarjeta-wrap{position:relative;margin:0 0 12px;border-radius:16px}
.tarjeta-wrap .tarjeta{margin:0;position:relative;z-index:1}
.deslizar-fondo{display:none;position:absolute;inset:0;border-radius:16px;align-items:center;padding:0 18px;font-weight:700;font-size:1rem;color:#fff;overflow:hidden}
.deslizar-fondo.gusta{background:#067647;justify-content:flex-start}
.deslizar-fondo.elimina{background:#b42318;justify-content:flex-end}
body.deslizar-activo .deslizar-fondo{display:flex}
body.deslizar-activo .tarjeta-wrap.hacia-derecha .deslizar-fondo.elimina{display:none}
body.deslizar-activo .tarjeta-wrap.hacia-izquierda .deslizar-fondo.gusta{display:none}
body.deslizar-activo .tarjeta{background:#202634;touch-action:pan-y;user-select:none;-webkit-user-select:none}
body.deslizar-activo .tarjeta img{-webkit-user-drag:none}
.tarjeta.deslizando{transition:none}
.tarjeta.deslizar-sale{transition:transform .22s ease-in,opacity .22s ease-in;opacity:0}
/* Visible sin buscar (2026-12-14, el dueño no la veía): va PRIMERA en
   el panel, antes del formulario — en teléfono es lo primero bajo el
   título y en PC el tope del panel lateral. Antes vivía tras el
   formulario, los filtros y «Gestionar carpetas», fuera de pantalla. */
#deslizar-opcion{display:flex;align-items:center;gap:10px;margin:8px 0 12px;padding:10px 12px;background:var(--suave-card);border:1.5px solid var(--suave-acc);border-radius:14px;cursor:pointer;min-height:56px}
#deslizar-opcion .deslizar-txt{flex:1;min-width:0}
#deslizar-opcion .deslizar-titulo{font-weight:700;color:var(--suave-txt);font-size:.95rem}
#deslizar-estado{flex:none;font-size:.8rem;font-weight:700;padding:3px 10px;border-radius:999px;background:rgba(255,255,255,.12);color:var(--suave-mut)}
body.deslizar-activo #deslizar-estado{background:#067647;color:#fff}
#deslizar-opcion input{position:absolute;opacity:0;width:1px;height:1px}
#deslizar-opcion .interruptor{flex:none;width:50px;height:30px;border-radius:999px;background:rgba(255,255,255,.14);position:relative;transition:background-color .18s}
#deslizar-opcion .interruptor::after{content:"";position:absolute;top:3px;left:3px;width:24px;height:24px;border-radius:50%;background:#fff;transition:transform .18s}
#deslizar-opcion input:checked+.interruptor{background:#067647}
#deslizar-opcion input:checked+.interruptor::after{transform:translateX(20px)}
#deslizar-opcion input:focus-visible+.interruptor{outline:2px solid var(--suave-acc);outline-offset:2px}

/* Vista PC (2026-12-14, orden de el dueño: dos vistas, telefono y
   computadora). En telefono nada cambia: el panel lateral es
   display:contents y todas las reglas de escritorio viven tras
   min-width:1024px. En PC: panel lateral fijo (pegar enlaces, modo,
   calidad/carpeta, filtros que envuelven sin deslizar, gestionar
   carpetas y estado sin conexion) + lista a la derecha con tarjetas
   en grid de 2 columnas (3 en pantallas muy anchas), reproductor a
   todo el ancho y Enlaces/Ideas IG/Historial en 2 columnas. */
#panel-lateral{display:contents}
@media (min-width:1024px){
header,main{max-width:1320px;padding-left:32px;padding-right:32px}
header{padding-top:34px}h1{font-size:1.6rem}
main{display:grid;grid-template-columns:384px minmax(0,1fr);column-gap:28px;align-items:start;padding-top:14px;padding-bottom:56px}
#aviso{grid-column:1/-1}
#reproductor{grid-column:1/-1;padding:20px 24px;border-radius:20px;margin-bottom:22px}
#reproductor h2{font-size:1.15rem;max-width:980px;margin-left:auto;margin-right:auto}
#reproductor video,#reproductor iframe,#reproductor audio{max-width:980px;margin-left:auto;margin-right:auto;display:block}
#reproductor video{max-height:64svh}
#momentos,#enlaces-video{max-width:980px;margin-left:auto;margin-right:auto}
#panel-lateral{display:block;grid-column:1;position:sticky;top:20px;min-width:0;max-height:calc(100svh - 40px);overflow-y:auto;scrollbar-width:thin;padding-right:2px}
#panel-lateral form{margin:0;padding:18px}
#panel-lateral textarea{min-height:84px}
#panel-lateral .fila-form #calidad{flex:0 0 112px}
#panel-lateral #filtros{margin:18px 0 4px}
#panel-lateral .filtros-fila{flex-wrap:wrap;overflow:visible;padding-bottom:2px}
#panel-lateral .filtros-chips{flex-wrap:wrap;overflow:visible;padding-bottom:2px}
#panel-lateral #filtros button{min-height:44px}
#panel-lateral #gestion-wrap{margin-top:6px}
#panel-lateral #offline-info{margin-top:8px}
#lista{grid-column:2;min-width:0}
#lista .esqueleto{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
#lista .esqueleto i{margin:0;height:118px}
.carpeta-cuerpo{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:start}
.carpeta-cuerpo .tarjeta{margin:0}
.carpeta-cuerpo .tarjeta-wrap{margin:0}
.carpeta-cuerpo .mostrar-mas{grid-column:1/-1;margin:0}
.carpeta-cuerpo .vacio{grid-column:1/-1}
.tarjeta img,.tarjeta .thumb-ph{width:128px;height:72px}
.carpeta-grupo>summary:hover,.seccion-grupo>summary:hover{border-color:var(--suave-line)}
#historial,#enlaces-global,#ideas-ig{grid-column:2;min-width:0}
#historial-lista,#lista-enlaces-global,#lista-ideas-ig{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;align-items:start}
#historial-lista .vacio,#lista-enlaces-global .vacio,#lista-ideas-ig .vacio{grid-column:1/-1}
#lista-enlaces-global h3{grid-column:1/-1;margin:10px 0 0}
#historial-lista .fila-hist,#lista-enlaces-global .enlace,#lista-ideas-ig .idea-ig{margin:0}
footer{max-width:1320px;margin:0 auto;padding-left:32px;padding-right:32px;text-align:left}
#tostada{left:auto;right:24px;bottom:24px;margin:0}
button:focus-visible,summary:focus-visible,a:focus-visible{outline:2px solid var(--suave-acc);outline-offset:2px}
}
@media (min-width:1600px){
header,main,footer{max-width:1560px}
main{grid-template-columns:400px minmax(0,1fr)}
.carpeta-cuerpo,#lista .esqueleto{grid-template-columns:repeat(3,minmax(0,1fr))}
#historial-lista,#lista-enlaces-global,#lista-ideas-ig{grid-template-columns:repeat(3,minmax(0,1fr))}
}
</style></head><body>
<header><h1>Videos para estudiar</h1></header>
<main>
<p id="aviso"></p>
<section id="reproductor"><h2 id="rep-titulo"></h2><video id="video" controls controlslist="nodownload" oncontextmenu="return false" playsinline preload="metadata"></video><div id="historia-nav"><button class="sec" id="historia-ant" type="button">‹ Anterior</button><div id="historia-barras" aria-hidden="true"></div><button class="sec" id="historia-sig" type="button">Siguiente ›</button></div><audio id="audio" controls controlslist="nodownload" oncontextmenu="return false" preload="metadata" style="display:none"></audio><iframe id="embed" title="Curso" style="display:none" allowfullscreen allow="autoplay; encrypted-media; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin"></iframe> <a id="rep-origen" class="icono" target="_blank" rel="noopener" style="display:none">↗ Abrir en el origen</a><p id="rep-aviso" style="display:none"><span id="rep-aviso-txt"></span><button class="sec" id="rep-reintentar" type="button">Reintentar</button></p><br><button class="sec" id="rep-solo-audio" style="display:none">Seguir solo con audio</button> <button class="sec" id="rep-subtitulos" type="button" aria-pressed="true" style="display:none">Subtítulos: sí</button> <button class="sec cerrar" id="rep-cerrar">Cerrar reproductor</button><div id="momentos"><h3>Momentos</h3><div class="fila-momento"><label for="mom-inicio">Inicio</label><input id="mom-inicio" class="tiempo" inputmode="numeric" placeholder="2:00" autocomplete="off"><label for="mom-fin">Fin</label><input id="mom-fin" class="tiempo" inputmode="numeric" placeholder="2:30" autocomplete="off"><input id="mom-titulo" class="titulo" placeholder="Título (opcional)" autocomplete="off"><button class="sec" id="mom-guardar" type="button">Guardar momento</button></div><p class="ayuda">El corte cae en el fotograma clave más cercano (±2 s). El momento se prepara en unos minutos y solo se ve y se escucha dentro de la app.</p><div id="lista-momentos"></div></div><div id="enlaces-video"><h3>Enlaces que promociona</h3><div id="lista-enlaces-video"></div></div></section>
<aside id="panel-lateral" aria-label="Añadir enlaces y filtros"><label id="deslizar-opcion"><span class="deslizar-txt"><span class="deslizar-titulo">Deslizar: → Me gusta · ← Eliminar</span></span><span id="deslizar-estado">Apagado</span><input type="checkbox" id="deslizar-check" role="switch" aria-label="Deslizar tarjetas: derecha Me gusta, izquierda eliminar"><span class="interruptor" aria-hidden="true"></span></label><form id="form-cola"><textarea id="url" rows="3" placeholder="Pega enlaces aquí: línea, espacio o coma" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" required></textarea><button type="button" id="pegar-links" class="sec">📋 Pegar enlaces</button><div id="contador-links" aria-live="polite"></div><div id="links-detectados"></div><fieldset class="fila-modo" aria-label="Qué hacer con el enlace"><label title="Descargar video"><input type="radio" name="modo" value="video" checked>⬇ Video</label><label title="Solo audio (MP3)"><input type="radio" name="modo" value="solo-audio">🎧 Audio MP3</label><label title="Solo guardar (ya lo vi)"><input type="radio" name="modo" value="guardar">🔖 Guardar</label></fieldset><div class="fila-form"><label for="calidad">Calidad</label><select id="calidad"><option value="360p">360p</option><option value="480p">480p</option><option value="720p" selected>720p</option><option value="1080p">1080p</option><option value="mejor">Mejor</option></select><label for="carpeta">Carpeta</label><select id="carpeta"><option value="" selected>Automática (por red)</option><option value="General">General</option><option value="__nueva__">＋ Nueva carpeta…</option></select><button type="submit" id="anadir-todos">Añadir a la cola</button></div></form>
<div id="filtros"></div>
<details id="gestion-wrap"><summary>Gestionar carpetas</summary><div id="gestion-carpetas"><select id="gestion-select" title="Carpeta a gestionar"></select><button class="sec" id="renombrar-carpeta" type="button">Renombrar</button><button class="sec" id="eliminar-carpeta" type="button">Eliminar</button></div></details>
<details id="diagnostico-almacenamiento"><summary>Diagnóstico de almacenamiento (solo lectura)</summary><div id="diagnostico-almacenamiento-cuerpo"></div></details>
<div id="offline-info" class="ayuda" style="display:none"><span id="offline-info-txt"></span> <button class="sec" id="offline-despierto" type="button" style="display:none">Mantener despierto</button></div>
</aside>
<div id="lista"><div class="esqueleto" role="status" aria-label="Cargando la lista"><i></i><i></i><i></i><i></i></div></div>
<details id="historial"><summary>Historial</summary><div id="historial-lista"><p class="vacio">Sin historial todavía.</p></div></details>
<details id="enlaces-global"><summary>Enlaces promocionados</summary><div class="fila-buscar"><input id="buscar-enlaces" placeholder="Buscar por sitio…" autocomplete="off"><button class="sec" id="editar-categorias" type="button">Editar categorías</button></div><div id="lista-enlaces-global"><p class="vacio">Cargando…</p></div></details>
<details id="ideas-ig"><summary>Ideas IG</summary><div class="fila-buscar"><input id="buscar-ideas-ig" placeholder="Buscar por usuario…" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"></div><div id="lista-ideas-ig"><p class="vacio">Cargando…</p></div></details>
</main>
<div id="tostada" role="status"></div>
<footer>Uso personal de estudio. Los términos de YouTube, Instagram, Facebook y Spotify solo permiten descargar por sus funciones oficiales offline.</footer>
<script>
const $=(s)=>document.querySelector(s);
const LLAVE='videos-estudio-llave';
let llave=localStorage.getItem(LLAVE)||'';
function pedirLlave(){llave=prompt('Llave de Videos para estudiar (una sola vez, se guarda en este dispositivo):')||'';if(llave)localStorage.setItem(LLAVE,llave);return llave;}
let tostadaTimer=null;
// Papelera temporal del deslizado a la izquierda (Claude 2026-12-15): el
// video se oculta y el borrado permanente (R2) espera 7 s con «Deshacer».
// Si se cierra la pagina en la ventana, NO se borra: el lado seguro.
const borradoPendienteDeshacer=new Set();let papeleraDeshacer=null;
function tostada(t,tipo,accion){const e=$('#tostada');e.classList.toggle('error',tipo==='error');e.classList.toggle('con-accion',Boolean(accion));e.textContent='';const txt=document.createElement('span');txt.className='tostada-txt';txt.textContent=t;e.appendChild(txt);if(accion){const b=document.createElement('button');b.type='button';b.className='tostada-accion';b.textContent=accion.texto;b.onclick=()=>{clearTimeout(tostadaTimer);e.classList.remove('ver');accion.fn();};e.appendChild(b);}e.classList.add('ver');clearTimeout(tostadaTimer);tostadaTimer=setTimeout(()=>{e.classList.remove('ver');},accion?7000:4000);}
// Reproductor: entra con «asomar» de biblioteca solo al aparecer.
function mostrarReproductor(){const sec=$('#reproductor');if(sec.style.display!=='block'){cerrarTodasCarpetas();sec.style.display='block';sec.classList.remove('entrando');void sec.offsetWidth;sec.classList.add('entrando');}return sec;}
// B6 (estrés 2026-12-09): una sola frase de fallo de disparo para la nota y
// la tostada (antes la nota decía «ahora.» y la tostada «;»). Las ramas con
// motivo exacto no cambian: nota «No se pudo disparar: <motivo> Se
// descargará en la próxima corrida.» y tostada «No se pudo disparar:
// <motivo>».
const FALLO_DISPARO='No se pudo disparar la descarga. Se descargará en la próxima corrida.';
// Escapar HTML: el motivo de error viene del stderr de yt-dlp (puede traer el
// título del video) y se inserta en innerHTML; sin escapar, un título-trampa
// con <img onerror=…> se ejecutaría al abrir la lista (O-1).
function esc(s){return String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');}
// Borrados pendientes: si Borrar falla por falta de red o de llave, el borrado
// del servidor queda en cola en este dispositivo y se reintenta solo en el
// siguiente cargar() con conexión (O-2). La copia en caché se borra igual.
// (Antes el reintento usaba POST /visto; ese endpoint ya no existe: el
// reintento usa DELETE, el único borrado que queda.)
const PENDIENTES='videos-estudio-pendiente-borrar';
function leerPendientes(){try{const a=JSON.parse(localStorage.getItem(PENDIENTES)||'[]');return Array.isArray(a)?a.filter(x=>x&&x.id):[];}catch(e){return [];}}
function guardarPendientes(a){try{localStorage.setItem(PENDIENTES,JSON.stringify(a));}catch(e){}}
function encolarBorrado(id){const a=leerPendientes();if(!a.some(x=>x.id===id))a.push({id,fecha:new Date().toISOString()});guardarPendientes(a);}
function quitarPendiente(id){guardarPendientes(leerPendientes().filter(x=>x.id!==id));}
async function reintentarBorrados(){
  // Si la llave se vació por un 401 y luego se arregló (otro intento, otra
  // pestaña), releerla de localStorage: sin esto el reintento no corría
  // nunca hasta recargar la página y el borrado quedaba en cola para siempre.
  if(!llave)llave=localStorage.getItem(LLAVE)||'';
  const pendientes=leerPendientes();if(!pendientes.length||!llave)return;
  for(const p of pendientes){
    // Si el video se volvió a añadir después de quedar pendiente, no borrarlo.
    const enLista=(actual||[]).find(v=>v.id===p.id);
    if(enLista&&String(enLista.fecha||'')>p.fecha){quitarPendiente(p.id);continue;}
    try{
      const r=await fetch('/api/videos/'+p.id,{method:'DELETE',headers:{'content-type':'application/json','x-admin-key':llave}});
      if(r.ok||r.status===404)quitarPendiente(p.id);
      // 401 o sin red: se queda en cola, en silencio.
    }catch(e){/* sin red: se queda en cola */}
  }
}
// Vistos pendientes (lote historial 2026-12-10): si marcar visto falla por
// falta de red, queda en cola en este dispositivo y se reintenta solo en el
// siguiente cargar() con conexión (mismo patrón que los borrados
// pendientes). No usa api(): un fallo aquí no debe mostrar tostada ni
// bloquear el reproductor. 404 = el video ya no está ni en lista ni en
// historial: se descarta. 401 = llave mala: se descarta (nunca pasaría).
const PENDIENTES_VISTO='videos-estudio-pendiente-visto';
function leerPendientesVisto(){try{const a=JSON.parse(localStorage.getItem(PENDIENTES_VISTO)||'[]');return Array.isArray(a)?a.filter(x=>x&&x.id):[];}catch(e){return [];}}
function guardarPendientesVisto(a){try{localStorage.setItem(PENDIENTES_VISTO,JSON.stringify(a));}catch(e){}}
function encolarVisto(id){const a=leerPendientesVisto();if(!a.some(x=>x.id===id))a.push({id,fecha:new Date().toISOString()});guardarPendientesVisto(a);}
function quitarPendienteVisto(id){guardarPendientesVisto(leerPendientesVisto().filter(x=>x.id!==id));}
async function marcarVisto(id){
  if(!llave)llave=localStorage.getItem(LLAVE)||'';
  if(!llave){encolarVisto(id);return;}
  try{
    const r=await fetch('/api/historial/'+id+'/visto',{method:'POST',headers:{'content-type':'application/json','x-admin-key':llave}});
    if(!r.ok&&r.status!==404&&r.status!==401)encolarVisto(id);
  }catch(e){encolarVisto(id);}
}
async function reintentarVistos(){
  if(!llave)llave=localStorage.getItem(LLAVE)||'';
  const pendientes=leerPendientesVisto();if(!pendientes.length||!llave)return;
  for(const p of pendientes){
    // Si el video se volvió a añadir después de quedar pendiente, no
    // marcarlo (mismo criterio de fecha que reintentarBorrados).
    const enLista=(actual||[]).find(v=>v.id===p.id);
    if(enLista&&String(enLista.fecha||'')>p.fecha){quitarPendienteVisto(p.id);continue;}
    try{
      const r=await fetch('/api/historial/'+p.id+'/visto',{method:'POST',headers:{'content-type':'application/json','x-admin-key':llave}});
      if(r.ok||r.status===404||r.status===401)quitarPendienteVisto(p.id);
      // Sin red: se queda en cola, en silencio.
    }catch(e){/* sin red: se queda en cola */}
  }
}
function fmt(s){s=Math.max(0,Math.round(s||0));const h=Math.floor(s/3600),m=Math.floor(s%3600/60),r=s%60;return h?h+':'+String(m).padStart(2,'0')+':'+String(r).padStart(2,'0'):m+':'+String(r).padStart(2,'0');}
function fmtHora(iso){try{const d=new Date(iso);if(!Number.isFinite(d.getTime()))return '';return d.toLocaleTimeString('es-MX',{hour:'2-digit',minute:'2-digit'});}catch(e){return '';}}
function hace(iso){try{const ms=Date.now()-new Date(iso).getTime();if(!Number.isFinite(ms)||ms<0)return '';const min=Math.floor(ms/60000);if(min<1)return 'ahora mismo';if(min<60)return 'hace '+min+' min';const h=Math.floor(min/60);return 'hace '+h+' h'+(min%60?' '+(min%60)+' min':'');}catch(e){return '';}}
// M1 (estrés 2026-12-09): línea persistente del Pendiente — «en cola desde»
// + último intento de disparo. Los datos vienen del Worker en /api/lista
// (ultimoIntento), así que sobreviven a recargar: un Pendiente con intento
// fallido ya no se ve igual que uno recién añadido.
function lineaEspera(v){
  const desde=fmtHora(v.fecha);if(!desde)return '';
  let t='En cola desde '+desde;
  const h=hace(v.fecha);if(h)t+=' ('+h+')';
  const u=v.ultimoIntento;
  if(u&&u.cuando){
    const hu=fmtHora(u.cuando);
    t+=' · Último intento '+(hu||'');
    if(u.estado==='ok')t+=': disparado';
    else if(u.estado==='vm')t+=': en cola para la VM';
    else if(u.estado==='skipped')t+=': ya en curso';
    else if(u.motivo)t+=': '+u.motivo;
    else t+=': fallido';
  }
  return '<p class="espera">'+esc(t)+'</p>';
}
let actual=null,viendo=null,escuchando=null;
let panelVoz=null; // {videoId,inicio,fin,nombre,consentimiento} del panel «Guardar voz» abierto (sobrevive al repintado de cargar())
// Parte en reproducción (lote partes 2026-12-10): viendo es el video y
// viendoParte su parte actual (1..M). Un video sin partes en la lista
// es de una sola parte (videos/<id>.mp4, antes de este lote).
let viendoParte=1;
// Audio (lote 2026-12-10): URL del mp3 de un video y nombre del archivo
// que baja el botón «Audio» (título limpio + .mp3).
function urlAudio(v){return '/video/'+v.id+'/audio';}
// Subtítulos (lote 2026-12-11): VTT por parte (tiempos relativos a la
// parte en un video partido; el completo en una sola parte). La
// preferencia prende/apaga se guarda en el dispositivo y vale para
// todos los videos; por defecto vienen prendidos.
const SUBTITULOS_PREF='videos-estudio-subtitulos';
let subtitulosPrendidos=localStorage.getItem(SUBTITULOS_PREF)!=='no';
// Deslizar tarjetas (2026-12-14, orden de el dueño): opción que él
// activa con el interruptor del panel; apagada por defecto y guardada
// en este dispositivo. Derecha = Me gusta (mueve a la carpeta
// «Me gusta»), izquierda = eliminar con papelera temporal de 7 s y
// «Deshacer» (borrarConDeshacer; el borrado permanente espera). El gesto no
// nace sobre botones/enlaces/selectores y el scroll vertical manda:
// si el dedo va más vertical que horizontal, no hay deslizado.
const DESLIZAR_PREF='videos-estudio-deslizar';
let deslizarActivo=false;
try{deslizarActivo=localStorage.getItem(DESLIZAR_PREF)==='si';}catch(e){}
function aplicarDeslizar(){
  document.body.classList.toggle('deslizar-activo',deslizarActivo);
  const c=$('#deslizar-check');if(c)c.checked=deslizarActivo;
  const e=$('#deslizar-estado');if(e)e.textContent=deslizarActivo?'Activado':'Apagado';
}
const deslizarCheck=$('#deslizar-check');
if(deslizarCheck)deslizarCheck.addEventListener('change',()=>{
  deslizarActivo=deslizarCheck.checked;
  try{localStorage.setItem(DESLIZAR_PREF,deslizarActivo?'si':'no');}catch(e){}
  aplicarDeslizar();
  tostada(deslizarActivo?'Deslizar activado: → Me gusta · ← Eliminar':'Deslizar desactivado.');
});
aplicarDeslizar();
async function deslizarMeGusta(v){
  const r=await api('/api/videos/'+v.id+'/carpeta','POST',{carpeta:'Me gusta'});
  if(!r)return false;
  const datos=await r.json().catch(()=>({}));
  if(!r.ok){tostada(datos.error||'No se pudo mover a Me gusta.','error');return false;}
  tostada('❤️ Me gusta');cargar();return true;
}
function conectarDeslizar(v,d){
  let inicio=null;
  d.addEventListener('pointerdown',(e)=>{
    if(!deslizarActivo||inicio)return;
    if(e.button!==undefined&&e.button!==0)return;
    if(e.target.closest('button,a,select,input,textarea,label'))return;
    inicio={id:e.pointerId,x:e.clientX,y:e.clientY,dx:0,horizontal:false};
  });
  d.addEventListener('pointermove',(e)=>{
    if(!inicio||e.pointerId!==inicio.id)return;
    const dx=e.clientX-inicio.x,dy=e.clientY-inicio.y;
    if(!inicio.horizontal){
      if(Math.abs(dy)>Math.abs(dx)&&Math.abs(dy)>10){inicio=null;return;}
      if(Math.abs(dx)<10)return;
      inicio.horizontal=true;d.classList.add('deslizando');
      try{d.setPointerCapture(e.pointerId);}catch(err){}
    }
    inicio.dx=dx;
    const wrap=d.parentElement;
    if(wrap){wrap.classList.toggle('hacia-derecha',dx>0);wrap.classList.toggle('hacia-izquierda',dx<0);}
    const tope=d.offsetWidth||320;
    d.style.transform='translateX('+Math.max(-tope,Math.min(tope,dx))+'px)';
  });
  const terminar=async(e,cancelado)=>{
    if(!inicio||e.pointerId!==inicio.id)return;
    const dx=inicio.dx,horizontal=inicio.horizontal;inicio=null;
    d.classList.remove('deslizando');
    const limpiar=()=>{d.style.transform='';const wrap=d.parentElement;if(wrap)wrap.classList.remove('hacia-derecha','hacia-izquierda');};
    if(!horizontal||cancelado){limpiar();return;}
    const suprimir=(ev)=>{ev.preventDefault();ev.stopPropagation();};
    d.addEventListener('click',suprimir,{capture:true,once:true});
    setTimeout(()=>d.removeEventListener('click',suprimir,true),350);
    const umbral=Math.min(110,Math.max(64,(d.offsetWidth||320)*0.32));
    if(Math.abs(dx)<umbral){limpiar();return;}
    const derecha=dx>0;
    if(derecha&&(v.carpeta||'General')==='Me gusta'){limpiar();tostada('Ya está en Me gusta ❤️');return;}
    d.classList.add('deslizar-sale');
    d.style.transform='translateX('+((derecha?1:-1)*((d.offsetWidth||320)+24))+'px)';
    let ok=false;
    try{ok=derecha?await deslizarMeGusta(v):borrarConDeshacer(v);}catch(err){ok=false;}
    if(!ok){d.classList.remove('deslizar-sale');limpiar();}
  };
  d.addEventListener('pointerup',(e)=>{terminar(e,false);});
  d.addEventListener('pointercancel',(e)=>{terminar(e,true);});
}
function urlSubtitulos(v,parte){
  return partesDe(v).length>1?'/video/'+v.id+'/parte/'+parte+'/subtitulos':'/video/'+v.id+'/subtitulos';
}
function tieneSubtitulosParte(v,parte){
  if(!v||v.soloAudio)return false;
  // sinVoz es por parte: esa parte no muestra track, las demás sí.
  const sinVoz=Array.isArray(v.subtitulosSinVozPartes)?v.subtitulosSinVozPartes:(v.subtitulosSinVoz?(v.subtitulosPartes||[]):[]);
  if(sinVoz.includes(parte))return false;
  if(v.tieneSubtitulos)return true;
  return Array.isArray(v.subtitulosPartes)&&v.subtitulosPartes.includes(parte);
}
function pintarBotonSubtitulos(){
  const b=$('#rep-subtitulos');if(!b)return;
  b.textContent='Subtítulos: '+(subtitulosPrendidos?'sí':'no');
  b.setAttribute('aria-pressed',subtitulosPrendidos?'true':'false');
}
function quitarSubtitulos(){
  const video=$('#video');
  for(const t of [...video.querySelectorAll('track')])t.remove();
  const b=$('#rep-subtitulos');if(b)b.style.display='none';
}
// Pone (o quita) el <track> de la parte que se está viendo y muestra el
// botón solo si esa parte ya tiene VTT. El modo se reaplica al cargar la
// pista: un <track> recién creado nace en 'disabled' hasta que el
// navegador lo carga, y en iOS hace falta 'showing' explícito.
function aplicarSubtitulos(v,parte){
  quitarSubtitulos();
  if(!tieneSubtitulosParte(v,parte))return;
  const video=$('#video');
  const track=document.createElement('track');
  track.kind='subtitles';
  track.label='Subtítulos';
  track.srclang=v.subtitulosIdioma||'es';
  track.src=urlSubtitulos(v,parte);
  track.default=subtitulosPrendidos;
  video.appendChild(track);
  const aplicarModo=()=>{try{if(track.track)track.track.mode=subtitulosPrendidos?'showing':'hidden';}catch(e){}};
  track.addEventListener('load',aplicarModo);
  aplicarModo();
  const b=$('#rep-subtitulos');if(b){b.style.display='';pintarBotonSubtitulos();}
  // Sin conexión: el VTT se guarda en la caché del SW como el video
  // (clave propia, ver videosGuardados/clavesAutoCache).
  programarGuardadoClave(location.origin+urlSubtitulos(v,parte));
}
function nombreArchivoAudio(v){return String(v.titulo||('Audio '+v.id)).replace(/[\\/:*?"<>|]/g,'_').replace(/\\s+/g,' ').trim().slice(0,80)+'.mp3';}
function partesDe(v){
  // Un ítem solo-audio no tiene partes de video (partes [] en el índice):
  // su único archivo es el mp3 (urlAudio). Sin esto, el reproductor y el
  // auto-cacheo tratarían /video/<id> como su parte 1.
  if(v&&v.soloAudio)return [];
  if(v&&Array.isArray(v.partes)&&v.partes.length)return v.partes;
  return [{n:1,archivo:'videos/'+(v?v.id:'')+'.mp4',duracionSeg:v?v.duracionSeg:null,tamano:v?v.tamano:null,inicioSeg:0}];
}
function urlParte(v,n){
  const partes=partesDe(v);
  if(partes.length<=1)return '/video/'+v.id;
  return '/video/'+v.id+'/parte/'+n;
}
function tituloParte(v,n){
  const partes=partesDe(v);
  const base=v.titulo||('Video '+v.id);
  return partes.length>1?base+' — Parte '+n+' de '+partes.length:base;
}
function textoParteProgreso(){
  const video=$('#video');
  const partes=partesDe(viendo);
  if(!viendo||partes.length<=1)return '';
  const pct=video&&video.duration>0?Math.min(100,Math.round(video.currentTime/video.duration*100)):null;
  return 'Parte '+viendoParte+' de '+partes.length+(pct!=null?' · '+pct+'%':'');
}
// ¿Están TODAS las partes en la caché del SW? El chip «Sin conexión» solo
// sale cuando están todas (lote partes 2026-12-10): con 2 de 3 partes el
// video no se puede ver entero sin red.
function todasGuardadas(v,guardados){
  const set=guardados.get(v.id);
  if(!set)return false;
  // Solo-audio (lote 2026-12-10): lo guardado es el mp3, no las partes
  // de video (partesDe devuelve [] y every([]) daría true siempre).
  if(v.soloAudio)return set.has('audio');
  // Audio de un video normal (arreglo ALTA 2, 2026-12-11): el mp3 es una
  // pseudo-parte 'audio' más del conjunto sin conexión. Antes el
  // auto-cacheo solo guardaba las partes de video y el chip «Sin
  // conexión» salía sin el audio: offline, el botón Audio colgaba. Si el
  // mp3 existe (tieneAudio) el chip exige también la clave /audio; si
  // aún no se generó (backfill) o no hay pista (audioSinAudio), no.
  if(v.tieneAudio&&!set.has('audio'))return false;
  // Subtítulos (lote 2026-12-11): si el video ya tiene VTT, el chip
  // exige también su copia en caché (pesa KB: el auto-cacheo lo trae
  // enseguida y el chip vuelve).
  for(const p of partesDe(v))if(tieneSubtitulosParte(v,p.n)&&!set.has('subtitulos-'+p.n))return false;
  return partesDe(v).every((p)=>set.has(p.n));
}
// Carpetas (lote cola-carpetas 2026-12-10): la carpeta es metadato del
// video (defecto 'General'). La lista trae «carpetas» con conteos; el
// filtro es solo de vista (la cola estricta sigue siendo global: la VM
// descarga uno a la vez en orden, sin mirar la carpeta).
let carpetaFiltro='Todas',soloOffline=true,conteoOffline=null,carpetasActuales=[{nombre:'General',conteo:0}];
// Carpetas cerradas (2026-12-11): acordeón de una sola abierta y sin
// memoria entre vistas (ver carpetaAbiertaActual en pintarFiltros).
// Secciones de carpetas (2026-12-11): la pared de botones morados se
// acomoda en Redes / Géneros / Carpetas, con Me gusta destacada y Todas.
// Género = nombre de género conocido o carpeta donde la mayoría es de
// Spotify / solo-audio (así un género nuevo cae solo en Géneros). Las
// carpetas en 0 no salen en filtros ni en la lista —siguen en los
// selectores de destino y gestión, que es donde se usan vacías—.
const REDES_CARPETAS=['YouTube','Instagram','Facebook','Spotify','TikTok','Vimeo','Dailymotion','Archive.org','TED','X','Reddit','Twitch','SoundCloud','Bandcamp','General'];
const GENEROS_CARPETAS=new Set(['Pop','Electrónica','Electronica','Otros','Bachata','Urbano-Reguetón','Urbano','Reguetón','Reggaeton','Brasileño','Rap','Regional','Lo-fi','Balada','Cumbia','Rock','Salsa','Merengue','Vallenato','Banda','Norteño','Mariachi','Ranchera','Bolero','Jazz','Blues','Metal','Punk','Indie','Alternativo','Reggae','Funk','Soul','Country','Folk','Clásica','Infantil','Cristiana','K-pop','Hip hop','Trap','Dembow','Corridos','Tumbados','Sierreño','Duranguense','Grupero','Romántica','Navideña']);
// Mapa carpeta->{total,spotify} precomputado una vez por lista
// (2026-12-14): seccionDeCarpeta filtraba actual[] entero por cada
// carpeta en pintarFiltros/pintarLista, O(carpetas x videos). La
// clave es la referencia de actual: pintarLista la reemplaza y el
// mapa se rehace; la actualización de % en sitio no toca conteos.
let mapaCarpetasPara=null,mapaCarpetasCache=null;
function mapaCarpetas(){
  if(mapaCarpetasCache&&mapaCarpetasPara===actual)return mapaCarpetasCache;
  const mapa=new Map();
  for(const v of (actual||[])){
    const nombre=v.carpeta||'General';
    let e=mapa.get(nombre);
    if(!e){e={total:0,spotify:0};mapa.set(nombre,e);}
    e.total++;
    if(v.origen==='spotify'||v.soloAudio)e.spotify++;
  }
  mapaCarpetasPara=actual;mapaCarpetasCache=mapa;
  return mapa;
}
function seccionDeCarpeta(nombre){
  if(nombre==='Me gusta')return 'destacada';
  if(nombre==='Cursos')return 'Cursos';
  if(REDES_CARPETAS.includes(nombre)||nombre==='Historias'||nombre.startsWith('Historias · '))return 'Redes';
  if(GENEROS_CARPETAS.has(nombre))return 'Géneros';
  const e=mapaCarpetas().get(nombre);
  if(e&&e.total&&e.spotify*2>=e.total)return 'Géneros';
  return 'Carpetas';
}
// Acordeón (2026-12-11, orden nueva): una sola carpeta/sección abierta
// a la vez y nada se recuerda entre vistas — al cambiar de filtro,
// sección o vista, y al volver a la lista, todo nace cerrado. El estado
// vive solo en memoria para que el refresco de la lista no cierre la
// carpeta que se está mirando.
let carpetaAbiertaActual=null,seccionAbiertaActual=null,seccionFiltroAbierta=null;
function cerrarConAnimacion(det){
  if(!det||!det.open)return;
  const cuerpo=det.querySelector(':scope>div');
  if(!cuerpo||matchMedia('(prefers-reduced-motion: reduce)').matches){det.open=false;return;}
  cuerpo.style.animation='salir .16s ease-in both';
  setTimeout(()=>{det.open=false;cuerpo.style.animation='';},160);
}
function cerrarTodasCarpetas(){
  carpetaAbiertaActual=null;seccionAbiertaActual=null;
  document.querySelectorAll('details.carpeta-grupo[open],details.seccion-grupo[open]').forEach(cerrarConAnimacion);
}
function cambiarFiltro(nombre){
  soloOffline=false;carpetaFiltro=nombre;seccionFiltroAbierta=null;cerrarTodasCarpetas();pintarFiltros();cargar();
}
function pintarFiltros(){
  const el=$('#filtros');if(!el)return;
  const total=carpetasActuales.reduce((a,c)=>a+c.conteo,0);
  el.innerHTML='';
  const fila=document.createElement('div');fila.className='filtros-fila';el.appendChild(fila);
  const chip=(texto,activa,alPulsar,clase)=>{
    const b=document.createElement('button');b.type='button';b.textContent=texto;
    if(clase)b.classList.add(clase);
    if(activa){b.classList.add('activa');b.setAttribute('aria-pressed','true');}
    b.onclick=alPulsar;return b;
  };
  fila.appendChild(chip('✓ Sin conexión'+(conteoOffline!=null?' ('+conteoOffline+')':''),soloOffline,()=>{soloOffline=true;cerrarTodasCarpetas();pintarFiltros();cargar();},'destacada'));
  fila.appendChild(chip('Todas ('+total+')',!soloOffline&&carpetaFiltro==='Todas',()=>cambiarFiltro('Todas')));
  const meGusta=carpetasActuales.find((c)=>c.nombre==='Me gusta');
  if(meGusta&&(meGusta.conteo>0||carpetaFiltro==='Me gusta')){
    const c=meGusta;
    fila.appendChild(chip('❤️ Me gusta ('+c.conteo+')',!soloOffline&&carpetaFiltro===c.nombre,()=>cambiarFiltro(c.nombre),'destacada'));
  }
  for(const seccion of ['Redes','Cursos','Géneros','Carpetas']){
    const deSeccion=carpetasActuales.filter((c)=>seccionDeCarpeta(c.nombre)===seccion&&(c.conteo>0||carpetaFiltro===c.nombre));
    if(!deSeccion.length)continue;
    const suma=deSeccion.reduce((a,c)=>a+c.conteo,0);
    // Sin listas duplicadas (2026-12-15): una sección con una sola
    // carpeta (Cursos, o Redes con solo YouTube) es doble envoltorio
    // del mismo contenido/conteo; va como chip directo de la carpeta,
    // una sola vez y sin chevrón de sección.
    if(deSeccion.length===1){
      const c=deSeccion[0];
      fila.appendChild(chip(c.nombre+' ('+c.conteo+')',!soloOffline&&carpetaFiltro===c.nombre,()=>cambiarFiltro(c.nombre)));
      continue;
    }
    const abierta=seccionFiltroAbierta===seccion;
    const toggle=document.createElement('button');toggle.type='button';
    toggle.innerHTML=esc(seccion)+' ('+suma+')<span class="chev-filtro" aria-hidden="true">▸</span>';
    toggle.setAttribute('aria-expanded',abierta?'true':'false');
    const panel=document.createElement('div');panel.className='filtros-panel'+(abierta?' abierto':'');
    const dentro=document.createElement('div');panel.appendChild(dentro);
    const chips=document.createElement('div');chips.className='filtros-chips';dentro.appendChild(chips);
    deSeccion.forEach((c,i)=>{
      const b=chip(c.nombre+' ('+c.conteo+')',!soloOffline&&carpetaFiltro===c.nombre,()=>cambiarFiltro(c.nombre));
      b.style.setProperty('--i',Math.min(i,12));
      chips.appendChild(b);
    });
    toggle.onclick=()=>{
      const ahora=!panel.classList.contains('abierto');
      // Acordeón de secciones del filtro: abrir una cierra la otra.
      el.querySelectorAll('.filtros-panel.abierto').forEach((p)=>{if(p!==panel)p.classList.remove('abierto');});
      el.querySelectorAll('button[aria-expanded="true"]').forEach((b)=>{if(b!==toggle)b.setAttribute('aria-expanded','false');});
      panel.classList.toggle('abierto',ahora);
      toggle.setAttribute('aria-expanded',ahora?'true':'false');
      seccionFiltroAbierta=ahora?seccion:null;
    };
    fila.appendChild(toggle);
    el.appendChild(panel);
  }
}
function pintarSelectorCarpeta(){
  const sel=$('#carpeta');if(!sel)return;
  const previo=sel.value;
  sel.innerHTML='';
  // «Automática (por red)» (valor '') es el defecto (lote 2026-12-10):
  // el Worker asigna la carpeta por origen; cualquier otra elegida es
  // el override manual y manda sobre la automática.
  const auto=document.createElement('option');auto.value='';auto.textContent='Automática (por red)';sel.appendChild(auto);
  for(const c of carpetasActuales){
    const o=document.createElement('option');o.value=c.nombre;o.textContent=c.nombre;sel.appendChild(o);
  }
  const nueva=document.createElement('option');nueva.value='__nueva__';nueva.textContent='＋ Nueva carpeta…';sel.appendChild(nueva);
  sel.value=previo===''?'':(carpetasActuales.some((c)=>c.nombre===previo)?previo:'');
}
function pintarGestion(){
  const sel=$('#gestion-select');if(!sel)return;
  const previo=sel.value;
  sel.innerHTML='';
  for(const c of carpetasActuales){
    if(c.nombre==='General')continue;
    const o=document.createElement('option');o.value=c.nombre;o.textContent=c.nombre+' ('+c.conteo+')';sel.appendChild(o);
  }
  if([...sel.options].some((o)=>o.value===previo))sel.value=previo;
}
async function moverVideo(id,carpeta,select){
  if(select)select.disabled=true;
  const r=await api('/api/videos/'+id+'/carpeta','POST',{carpeta});
  if(!r){if(select)select.disabled=false;return;}
  const d=await r.json().catch(()=>({}));
  if(!r.ok){tostada(d.error||'No se pudo mover el video.','error');}
  else{tostada('Video movido a «'+carpeta+'».');}
  cargar();
}
// Con muchos videos el servidor los mueve por tandas y dice cuántos faltan:
// se repite la misma petición hasta terminar. Si se corta a la mitad, la
// carpeta sigue en la lista y volver a hacerlo continúa donde iba.
async function cambiarCarpeta(ruta,metodo,datos){
  let faltaban=Infinity;
  for(;;){
    const r=await api(ruta,metodo,datos);
    if(!r)return null;
    const d=await r.json().catch(()=>({}));
    if(!r.ok||!d.pendientes)return {ok:r.ok,d};
    if(d.pendientes>=faltaban)return {ok:false,d:{error:'Faltan '+d.pendientes+' videos por mover. Vuelve a intentarlo.'}};
    faltaban=d.pendientes;
    tostada('Moviendo videos… faltan '+faltaban+'.');
  }
}
async function renombrarCarpeta(){
  const sel=$('#gestion-select');const actual=sel.value;
  if(!actual){tostada('No hay carpetas para renombrar.','error');return;}
  const nuevo=prompt('Nuevo nombre para «'+actual+'»:');
  if(nuevo===null)return;
  const r=await cambiarCarpeta('/api/carpetas/renombrar','POST',{actual,nuevo});
  if(!r)return;
  const d=r.d;
  if(!r.ok){tostada(d.error||'No se pudo renombrar.','error');}
  else{tostada('Carpeta renombrada a «'+nuevo+'».');if(carpetaFiltro===actual)carpetaFiltro=nuevo;if(carpetaAbiertaActual===actual)carpetaAbiertaActual=nuevo;}
  cargar();
}
async function eliminarCarpeta(){
  const sel=$('#gestion-select');const nombre=sel.value;
  if(!nombre){tostada('No hay carpetas para eliminar.','error');return;}
  if(!confirm('¿Eliminar la carpeta «'+nombre+'»? Sus videos pasan a General.'))return;
  const r=await cambiarCarpeta('/api/carpetas/'+encodeURIComponent(nombre),'DELETE');
  if(!r)return;
  const d=r.d;
  if(!r.ok){tostada(d.error||'No se pudo eliminar.','error');}
  else{tostada('Carpeta eliminada. Sus videos pasaron a General.');if(carpetaFiltro===nombre)carpetaFiltro='Todas';if(carpetaAbiertaActual===nombre)carpetaAbiertaActual=null;}
  cargar();
}
// Notas del disparo del descargador por video («Descarga disparada»,
// «Ya hay una descarga en curso», …): las pone el alta en la cola y el
// botón «Descargar ahora», y cargar() las pinta bajo cada tarjeta.
const notasDescarga=new Map();
// Timeout de lista (2026-12-10): sin él, un fetch a /api/lista colgado
// dejaba «Cargando…» para siempre (el catch solo cubre el rechazo, no el
// cuelgue). 15 s: la API responde en ~1–3,7 s en condiciones normales
// (repro 2026-12-10, peor observado 3,7 s), así que 15 s es ~4× ese peor
// y queda por debajo del refresco de 30 s, para que el siguiente ciclo
// pueda recuperar la lista solo. AbortController clásico (no
// AbortSignal.timeout) para que funcione también en Safari del iPhone.
const LISTA_TIMEOUT_MS=15000;
// Precarga (2026-12-11, «se queda parado»): la última lista conocida se
// guarda en localStorage y se pinta al instante al abrir, sin esperar la
// red; cargar() refresca en fondo y repinta si cambió. Sin conexión, la
// precargada ES la lista (metadatos offline). Nunca «Cargando…» parado:
// sin caché se ve el esqueleto y en cuanto llega la red, la lista.
const LISTA_CACHE='videos-estudio-lista-cache-v1';
function leerCacheLista(){
  try{
    const d=JSON.parse(localStorage.getItem(LISTA_CACHE)||'null');
    return d&&Array.isArray(d.videos)?d:null;
  }catch(e){return null;}
}
function guardarCacheLista(lista){
  try{localStorage.setItem(LISTA_CACHE,JSON.stringify({cuando:Date.now(),videos:lista.videos,carpetas:lista.carpetas||[]}));}
  catch(e){
    // Cuota llena (listas de miles): se guarda sin los motivos largos,
    // que es lo que más pesa y lo que menos se echa en falta precargado.
    try{
      const ligeros=lista.videos.map((v)=>{const c={...v};if(c.ultimoIntento)c.ultimoIntento={cuando:c.ultimoIntento.cuando,estado:c.ultimoIntento.estado};delete c.motivo;return c;});
      localStorage.setItem(LISTA_CACHE,JSON.stringify({cuando:Date.now(),videos:ligeros,carpetas:lista.carpetas||[]}));
    }catch(e2){/* sin precarga esta vez: la red sigue mandando */}
  }
}
// Guardado de precarga diferido (2026-12-14): stringify de la lista
// entera (~800 KB con 1261 ítems, más con 5000) fuera del camino de
// pintado, en idle (o al siguiente tick sin requestIdleCallback,
// p. ej. Safari viejo) y coalescido: si llegan varias listas antes
// de que corra, solo se guarda la última.
let cacheListaProgramada=false,listaPendienteCache=null;
function programarGuardarCacheLista(lista){
  listaPendienteCache=lista;
  if(cacheListaProgramada)return;
  cacheListaProgramada=true;
  const guardar=()=>{
    cacheListaProgramada=false;
    const pendiente=listaPendienteCache;listaPendienteCache=null;
    if(pendiente)guardarCacheLista(pendiente);
  };
  if(window.requestIdleCallback)requestIdleCallback(guardar,{timeout:2000});
  else setTimeout(guardar,0);
}
let generacionPintado=0;
// Firma de la última lista aplicada (2026-12-14): el refresco de
// 5 s/30 s no repinta si nada cambió. ultimaListaTexto es el cuerpo
// crudo; ultimaFirmaEstructural es ese mismo JSON sin porcentaje ni
// actualizado (lo único que avanza solo mientras algo descarga).
// El atajo solo vale para el refresco automático: una acción del
// usuario (filtro, nota de descarga, chip sin conexión tras
// guardarse un video) puede necesitar repintar con la misma lista.
let ultimaListaTexto=null,ultimaFirmaEstructural=null,ultimoFiltroAplicado=null;
let seqCargar=0,seqCargarAplicada=0;
function firmaEstructural(lista){
  return JSON.stringify(lista,(clave,valor)=>(clave==='porcentaje'||clave==='actualizado')?undefined:valor);
}
// Solo cambió el % de lo que descarga: se actualiza en sitio la
// barra y el chip de las tarjetas visibles y porcentaje/actualizado
// en actual (misma referencia: viendo y el mapa de carpetas no se
// invalidan), sin pintarLista, sin escanear la caché del SW y sin
// reescribir localStorage.
function actualizarPorcentajes(videos){
  const porId=new Map();
  for(const v of videos)porId.set(v.id,v);
  for(const v of (actual||[])){
    const nuevo=porId.get(v.id);
    if(!nuevo)continue;
    if('porcentaje' in nuevo)v.porcentaje=nuevo.porcentaje;else delete v.porcentaje;
    if('actualizado' in nuevo)v.actualizado=nuevo.actualizado;else delete v.actualizado;
  }
  document.querySelectorAll('.tarjeta[data-id]').forEach((tarjeta)=>{
    const v=porId.get(tarjeta.dataset.id);
    if(!v||v.estado!=='descargando')return;
    const pct=Number.isFinite(Number(v.porcentaje))?Math.min(100,Math.max(0,Number(v.porcentaje))):null;
    let barra=tarjeta.querySelector('.progreso-descarga');
    if(pct!=null&&!barra){
      barra=document.createElement('div');barra.className='progreso progreso-descarga';
      barra.innerHTML='<i></i>';
      const acciones=tarjeta.querySelector('.acciones');
      if(acciones)acciones.before(barra);else tarjeta.querySelector('.cuerpo').appendChild(barra);
    }
    if(barra){
      if(pct==null)barra.remove();
      else barra.querySelector('i').style.width=pct+'%';
    }
    const chip=tarjeta.querySelector('.chip.no-cargado');
    if(chip){
      const texto='Descargando'+(pct!=null?' '+pct+' %':'');
      chip.title=texto;chip.setAttribute('aria-label',texto);
    }
  });
  ajustarRefresco((actual||[]).some((v)=>v.estado==='descargando'));
}
async function cargar(esRefresco){
  const miSeq=++seqCargar;
  let texto,lista;
  const ctrl=new AbortController();
  const temporizador=setTimeout(()=>ctrl.abort(),LISTA_TIMEOUT_MS);
  try{
    const r=await fetch('/api/lista',{signal:ctrl.signal});
    texto=await r.text();
    // Un 503 del SW sin caché o un JSON con otra forma no es una lista
    // vacía: es un fallo, y se trata como tal (abajo se conserva la
    // lista anterior en vez de pintar 0 tarjetas). El parseo va
    // después del atajo de texto idéntico.
    if(!r.ok)throw new Error('lista no válida');
    // Refresco con una respuesta más vieja que la ya aplicada (un
    // cargar() del usuario ganó la carrera): se descarta.
    if(esRefresco&&miSeq<seqCargarAplicada)return;
    // Cuerpo idéntico al aplicado y mismo filtro: ni parsear, ni
    // pintar, ni guardar caché.
    if(esRefresco&&texto===ultimaListaTexto&&carpetaFiltro===ultimoFiltroAplicado){avisoConexion();autoCachear();return;}
    lista=JSON.parse(texto);
    if(!lista||!Array.isArray(lista.videos))throw new Error('lista no válida');
  }
  catch(e){
    avisoConexion(true);
    // Fallo de /api/lista (arreglo MEDIA, 2026-12-11): si ya había una
    // lista pintada se conserva tal cual; antes un solo fallo borraba
    // todas las tarjetas. Solo sin lista previa se pinta el aviso.
    if(!actual||!actual.length)$('#lista').innerHTML='<p class="vacio">Sin conexión: abre un video ya visto para verlo sin conexión.</p>';
    return;
  }
  finally{clearTimeout(temporizador);}
  // Lista recuperada: el aviso «Sin conexión» no queda pegado (si el
  // navegador sigue offline y la lista vino de la caché del SW,
  // avisoConexion() sin forzar lo mantiene).
  avisoConexion();
  const firma=firmaEstructural(lista);
  const cambioTexto=texto!==ultimaListaTexto;
  // Misma estructura (id/estado/título/carpeta/conteos y todo lo
  // demás salvo porcentaje/actualizado): solo avanzó el % de lo que
  // descarga. Se actualiza en sitio y la precarga no se reescribe.
  if(esRefresco&&actual&&firma===ultimaFirmaEstructural&&carpetaFiltro===ultimoFiltroAplicado){
    ultimaListaTexto=texto;
    seqCargarAplicada=Math.max(seqCargarAplicada,miSeq);
    actualizarPorcentajes(lista.videos);
    autoCachear();
    return;
  }
  ultimaListaTexto=texto;ultimaFirmaEstructural=firma;ultimoFiltroAplicado=carpetaFiltro;
  seqCargarAplicada=Math.max(seqCargarAplicada,miSeq);
  if(cambioTexto)programarGuardarCacheLista(lista);
  await pintarLista(lista);
}
let ultimoFiltroPintado=null;
async function pintarLista(lista){
  const miGeneracion=++generacionPintado;
  actual=lista.videos||[];
  carpetasActuales=(lista.carpetas||[{nombre:'General',conteo:actual.length}]).filter((c)=>c&&c.nombre);
  if(!carpetasActuales.some((c)=>c.nombre==='General'))carpetasActuales.unshift({nombre:'General',conteo:0});
  pintarFiltros();pintarSelectorCarpeta();pintarGestion();pintarContadorLinks();
  reintentarBorrados();reintentarVistos();
  const guardados=await videosGuardados();
  if(miGeneracion!==generacionPintado)return;
  const el=$('#lista');
  if(!actual.length){el.innerHTML='<p class="vacio">Aún no hay videos. Pega un enlace arriba.</p>';ajustarRefresco(false);return;}
  const esOffline=(v)=>v.estado==='listo'&&todasGuardadas(v,guardados);
  conteoOffline=actual.filter(esOffline).length;pintarFiltros();
  const base=(soloOffline?actual.filter(esOffline):actual).filter((v)=>!borradoPendienteDeshacer.has(v.id));
  const visibles=carpetaFiltro==='Todas'||soloOffline?base:base.filter((v)=>(v.carpeta||'General')===carpetaFiltro);
  el.innerHTML='';
  if(ultimoFiltroPintado!==null&&ultimoFiltroPintado!==carpetaFiltro){el.classList.remove('entrando');void el.offsetWidth;el.classList.add('entrando');}
  ultimoFiltroPintado=carpetaFiltro;
  if(!visibles.length){el.innerHTML=soloOffline?'<p class="vacio">Aún nada guardado sin conexión en este dispositivo.<br><button class="sec" type="button" onclick="soloOffline=false;pintarFiltros();cargar()">Ver todo</button></p>':'<p class="vacio">No hay videos en «'+esc(carpetaFiltro)+'».</p>';ajustarRefresco(false);autoCachear();return;}
  // Agrupado por carpeta (2026-12-11): la carpeta automática es la red
  // (YouTube/Instagram/Facebook/Spotify, el tipo de descarga) y la
  // asignada a mano manda como grupo propio. Cada grupo nace cerrado
  // salvo que el usuario lo dejara abierto (localStorage); el
  // encabezado lleva solo nombre y (N) —iconos elementales
  // 2026-12-15: fuera ✓N sin conexión y 🎧N solo-audio, conteos
  // repetidos— y «N en cola» si hay no listos (estado accionable).
  const grupos=new Map();
  for(const v of visibles){const nombre=v.carpeta||'General';if(!grupos.has(nombre))grupos.set(nombre,[]);grupos.get(nombre).push(v);}
  const ordenCarpeta=(nombre)=>{const i=carpetasActuales.findIndex((c)=>c.nombre===nombre);return i<0?carpetasActuales.length:i;};
  const crearGrupo=(nombre,destino)=>{
    const videos=grupos.get(nombre);
    const noListos=videos.filter((v)=>v.estado!=='listo'&&v.estado!=='externo'&&v.estado!=='error').length;
    const grupo=document.createElement('details');grupo.className='carpeta-grupo';grupo.dataset.carpeta=nombre;
    if(nombre==='Me gusta')grupo.classList.add('destacada');
    grupo.open=carpetaAbiertaActual===nombre;grupo.dataset.inicial='1';
    const cabecera=document.createElement('summary');
    cabecera.innerHTML=(nombre==='Me gusta'?'<span class="corazon" aria-hidden="true">❤️</span>':'')+'<span class="nombre-carpeta"></span><span class="conteo">('+videos.length+')</span>'
      +(noListos?'<span class="chip pendiente">'+noListos+' en cola</span>':'')
      +'<span class="chev" aria-hidden="true">▸</span>';
    cabecera.querySelector('.nombre-carpeta').textContent=nombre;
    grupo.appendChild(cabecera);
    const cuerpoGrupo=document.createElement('div');cuerpoGrupo.className='carpeta-cuerpo';
    grupo.appendChild(cuerpoGrupo);
    // Render perezoso (precarga 2026-12-11): las tarjetas de una carpeta
    // cerrada no se crean hasta abrirla (con miles de ítems, crearlas
    // todas dejaba la app parada aunque las carpetas nacieran cerradas).
    // Virtualización (2026-12-14): al abrir solo se crean las primeras
    // 60 tarjetas; el resto entra en tandas de 60 al acercarse el
    // botón «Mostrar más» a la vista (IntersectionObserver) o al
    // tocarlo. Antes las tandas por frame terminaban creando TODAS
    // las tarjetas de la carpeta (DOM de miles de nodos aunque no se
    // hiciera scroll).
    let pintadas=false;
    const pintarTarjetas=(animar)=>{
      if(pintadas)return;pintadas=true;
      let i=0,observador=null;
      const boton=document.createElement('button');
      boton.type='button';boton.className='sec mostrar-mas';
      const tanda=()=>{
        if(!cuerpoGrupo.isConnected){if(observador)observador.disconnect();return;}
        const fin=Math.min(i+60,videos.length);
        const fragmento=document.createDocumentFragment();
        for(;i<fin;i++){const idx=i;const tarjeta=crearTarjeta(videos[i],guardados);if(animar&&idx<12){tarjeta.classList.add('entrando');tarjeta.style.animationDelay=(idx*30)+'ms';}fragmento.appendChild(tarjeta);}
        if(i<videos.length){
          boton.textContent='Mostrar más ('+(videos.length-i)+' restantes)';
          fragmento.appendChild(boton);
        }else{
          if(observador)observador.disconnect();
          boton.remove();
        }
        cuerpoGrupo.appendChild(fragmento);
      };
      boton.onclick=tanda;
      if(videos.length>60&&window.IntersectionObserver){
        observador=new IntersectionObserver((entradas)=>{
          if(entradas.some((e)=>e.isIntersecting))tanda();
        },{rootMargin:'600px'});
        observador.observe(boton);
      }
      tanda();
    };
    grupo.addEventListener('toggle',()=>{
      const inicial=grupo.dataset.inicial==='1';
      if(grupo.open){
        // Acordeón: abrir esta cierra cualquier otra carpeta abierta
        // (y las secciones ajenas si esta es Me gusta).
        if(!inicial){
          carpetaAbiertaActual=nombre;
          document.querySelectorAll('details.carpeta-grupo[open]').forEach((g)=>{if(g!==grupo)cerrarConAnimacion(g);});
          if(nombre==='Me gusta'){seccionAbiertaActual=null;document.querySelectorAll('details.seccion-grupo[open]').forEach(cerrarConAnimacion);}
        }
        pintarTarjetas(!inicial);
      }else if(carpetaAbiertaActual===nombre&&!inicial){
        carpetaAbiertaActual=null;
      }
    });
    destino.appendChild(grupo);
    requestAnimationFrame(()=>{delete grupo.dataset.inicial;});
    if(grupo.open)pintarTarjetas(false);
    return grupo;
  };
  // Acomodo (2026-12-11): con un filtro puesto, su carpeta sola; en
  // «Todas», Me gusta destacada y el resto en secciones cerradas
  // Redes/Géneros/Carpetas (las carpetas en 0 no existen como grupo:
  // solo se agrupa lo visible, así que nunca salen vacías).
  const nombres=[...grupos.keys()].sort((a,b)=>ordenCarpeta(a)-ordenCarpeta(b)||a.localeCompare(b));
  if(carpetaFiltro!=='Todas'){
    for(const nombre of nombres)crearGrupo(nombre,el);
  }else{
    if(grupos.has('Me gusta'))crearGrupo('Me gusta',el);
    for(const seccion of ['Redes','Cursos','Géneros','Carpetas']){
      const deSeccion=nombres.filter((nombre)=>seccionDeCarpeta(nombre)===seccion);
      if(!deSeccion.length)continue;
      if(deSeccion.length===1){crearGrupo(deSeccion[0],el);continue;}
      const videosSeccion=deSeccion.flatMap((nombre)=>grupos.get(nombre));
      const noListos=videosSeccion.filter((v)=>v.estado!=='listo'&&v.estado!=='externo'&&v.estado!=='error').length;
      const det=document.createElement('details');det.className='seccion-grupo';det.dataset.seccion=seccion;
      det.open=seccionAbiertaActual===seccion;det.dataset.inicial='1';
      const cabecera=document.createElement('summary');
      cabecera.innerHTML='<span class="nombre-seccion"></span><span class="conteo">('+videosSeccion.length+')</span>'
        +(noListos?'<span class="chip pendiente">'+noListos+' en cola</span>':'')
        +'<span class="chev" aria-hidden="true">▸</span>';
      cabecera.querySelector('.nombre-seccion').textContent=seccion;
      det.addEventListener('toggle',()=>{
        const inicial=det.dataset.inicial==='1';
        if(inicial)return;
        if(det.open){
          // Cambiar de sección cierra las demás y la carpeta destacada.
          seccionAbiertaActual=seccion;
          document.querySelectorAll('details.seccion-grupo[open]').forEach((d)=>{if(d!==det)cerrarConAnimacion(d);});
          document.querySelectorAll('details.carpeta-grupo[open]').forEach((g)=>{if(!det.contains(g)){cerrarConAnimacion(g);if(carpetaAbiertaActual===g.dataset.carpeta)carpetaAbiertaActual=null;}});
        }else if(seccionAbiertaActual===seccion){
          seccionAbiertaActual=null;
          det.querySelectorAll('details.carpeta-grupo[open]').forEach(cerrarConAnimacion);
          if(carpetaAbiertaActual&&deSeccion.includes(carpetaAbiertaActual))carpetaAbiertaActual=null;
        }
      });
      det.appendChild(cabecera);
      const cuerpo=document.createElement('div');cuerpo.className='seccion-cuerpo';det.appendChild(cuerpo);
      el.appendChild(det);
      requestAnimationFrame(()=>{delete det.dataset.inicial;});
      for(const nombre of deSeccion)crearGrupo(nombre,cuerpo);
    }
  }
  function crearTarjeta(v,guardados){
    const d=document.createElement('div');d.className='tarjeta';d.dataset.id=v.id;
    // % saneado antes de interpolarlo en el HTML: Number() + tope 0–100, para
    // que un porcentaje raro de la cola no rompa el estilo ni el texto.
    const pct=v.estado==='descargando'&&Number.isFinite(Number(v.porcentaje))?Math.min(100,Math.max(0,Number(v.porcentaje))):null;
    // Iconos elementales (2026-12-15): la meta pinta datos en texto
    // corto (720p) en vez de iconos con el dato solo en title;
    // «sin conexión» va en palabras, no solo en el relleno del ✓.
    // ✓ a secas = descargado, ✕ = no cargado. Quite 2026-12-15:
    // fuera el peso de la tarjeta (el dato interno se conserva).
    const enOffline=todasGuardadas(v,guardados);
    const textoEstado=v.estado==='externo'?'Curso guardado: se ve en el origen':v.estado==='listo'?(enOffline?'Descargado · sin conexión':'Descargado'):v.estado==='error'?('Error'+(v.motivo?': '+v.motivo:'')):v.estado==='descargando'?('Descargando'+(pct!=null?' '+pct+' %':'')):'Pendiente';
    // Quites 2026-12-15: fuera el badge «✓ sin conexión» de la
    // tarjeta en toda lista; en Sin conexión todo ya está
    // descargado y reproducible, y en Todas el ✓ elemental basta
    // (el detalle offline queda en title/aria).
    const chip=v.estado==='externo'
      ?'<span class="chip externo" title="'+esc(textoEstado)+'" aria-label="'+esc(textoEstado)+'">🎓</span>'
      :v.estado==='listo'
      ?(soloOffline&&enOffline?'':'<span class="chip descargado" title="'+esc(textoEstado)+'" aria-label="'+esc(textoEstado)+'">✓</span>')
      :'<span class="chip no-cargado" title="'+esc(textoEstado)+'" aria-label="'+esc(textoEstado)+'">✕</span>';
    const barra=pct!=null?'<div class="progreso progreso-descarga"><i style="width:'+pct+'%"></i></div>':'';
    // Sin conexión automática: tarjeta en curso de guardado y tarjeta
    // demasiado grande para el auto-cacheo (guarda de 500 MB).
    const partes=partesDe(v);
    // Sin conexión automática: tarjeta en curso de guardado y tarjeta
    // demasiado grande para el auto-cacheo (guarda de 500 MB).
    const demasiadoGrande=v.estado==='listo'&&autoCacheDemasiadoGrande(v);
    const guardandoAuto=autoCache.enCurso&&autoCache.enCurso.id===v.id;
    const barraAuto=guardandoAuto?'<div class="progreso" title="Guardando sin conexión" aria-label="Guardando sin conexión"><i style="width:100%"></i></div>':'';
    const notaGrande=demasiadoGrande&&!enOffline?'⚠ grande|Demasiado grande para guardar automático':'';
    const guardado='';
    // Progreso por parte en reproducción (lote partes 2026-12-10):
    // «Parte 2 de 4 · 45%» en la tarjeta del video que se está viendo.
    const viendoEste=viendo&&viendo.id===v.id;
    const lineaParte=viendoEste&&partes.length>1?textoParteProgreso()+'|'+textoParteProgreso():'';
    const espera=v.estado==='pendiente'?lineaEspera(v).replace(/<[^>]+>/g,''):'';
    // Sin 🎧 chico solo-audio: el botón Escuchar ya lo dice. Cada dato
    // se pinta corto y su explicación queda en title/aria.
    const datosMeta=[
      partes.length>1?partes.length+' partes|'+partes.length+' partes':'',
      v.soloAudio?'':(v.calidad||'720p')+'|Calidad '+(v.calidad||'720p'),
      v.tieneSubtitulos?'CC|Subtítulos':'',
      espera?espera+'|'+espera:'',
      notaGrande,lineaParte,
      notasDescarga.has(v.id)?'ℹ|'+notasDescarga.get(v.id):'',
    ].filter(Boolean).map((x)=>{const i=x.indexOf('|');const texto=x.slice(i+1);return '<span class="dato" title="'+esc(texto)+'" aria-label="'+esc(texto)+'">'+esc(x.slice(0,i))+'</span>';}).join('<span aria-hidden="true">·</span>');
    // B3: sin miniatura no se renderiza <img> sin src (quedaba la caja oscura
    // 112×63 vacía): placeholder con icono y título. Si la miniatura existe
    // pero falla al cargar, el onerror la sustituye por el mismo placeholder.
    const miniatura=(v.miniatura||v.miniaturaUrl)?'<img alt="">':'<div class="thumb-ph" aria-hidden="true"><span class="thumb-ico">'+(v.estado==='externo'?'🎓':'▶')+'</span></div>';
    // Quites 2026-12-15: fuera insignia de origen y duración de la
    // meta (el ▶ rojo + 5:05); la carpeta ya agrupa y el tiempo
    // se ve al reproducir.
    // Sin género/carpeta en la tarjeta: eso solo filtra y agrupa.
    d.innerHTML=miniatura+'<div class="cuerpo"><h2></h2><p class="meta">'+chip+datosMeta+'</p>'+barra+barraAuto+'<div class="acciones"></div></div>';
    const img=d.querySelector('img');
    if(img){img.onerror=()=>{const ph=document.createElement('div');ph.className='thumb-ph';ph.setAttribute('aria-hidden','true');ph.innerHTML='<span class="thumb-ico">▶</span>';img.replaceWith(ph);};img.loading='lazy';img.decoding='async';img.src=v.miniaturaUrl||('/miniatura/'+v.id);}
    const tituloCrudo=String(v.titulo||'').trim();
    const sinTitulo=!tituloCrudo||tituloCrudo===v.id||tituloCrudo==='Video '+v.id||/^(sp|ig|fb|tt|vm|dm|ar|ted|x|rd|tw|sc|ka|co|ex|pl|cu):[A-Za-z0-9_-]+$/.test(tituloCrudo);
    const h2=d.querySelector('h2');
    h2.textContent=sinTitulo?'Sin título':tituloCrudo;
    if(sinTitulo){h2.classList.add('sin-titulo');h2.title=v.id;}
    const acc=d.querySelector('.acciones');
    if(v.estado==='listo'&&v.soloAudio){
      const b=document.createElement('button');b.className='principal';b.textContent='🎧';b.title='Escuchar';b.setAttribute('aria-label','Escuchar');b.onclick=()=>escucharAudio(v);acc.appendChild(b);
    }
    if(v.estado==='listo'&&!v.soloAudio){
      const b=document.createElement('button');b.className='principal';b.textContent='▶';b.title='Ver';b.setAttribute('aria-label','Ver');b.onclick=()=>ver(v);acc.appendChild(b);
    }
    if(v.estado==='externo'){
      const b=document.createElement('button');b.className='principal';b.textContent='🎓';b.title='Ver curso';b.setAttribute('aria-label','Ver curso');b.onclick=()=>verExterno(v);acc.appendChild(b);
    }
    // Audio (lote 2026-12-10): el mp3 baja como archivo con download —
    // es la ÚNICA descarga de archivo de la página (el video nunca se
    // baja como archivo). Solo aparece cuando el audio existe; si el
    // video está listo y el audio aún no se generó (backfill en camino),
    // botón deshabilitado; si el video no tiene pista de audio
    // (audioSinAudio), no aparece nunca.
    if(v.estado==='listo'){
      if(v.tieneAudio){
        const a=document.createElement('a');a.className='icono';a.textContent='⬇';a.title='Descargar MP3';a.setAttribute('aria-label','Descargar MP3');a.href=urlAudio(v);a.setAttribute('download',nombreArchivoAudio(v));acc.appendChild(a);
      } else if(!v.audioSinAudio){
        const ab=document.createElement('button');ab.className='sec icono';ab.textContent='⬇';ab.disabled=true;ab.title='El audio se está generando';ab.setAttribute('aria-label','El audio se está generando');acc.appendChild(ab);
      } else {
        const n=document.createElement('span');n.className='dato';n.textContent='sin audio';n.title='Sin pista de audio';n.setAttribute('aria-label','Sin pista de audio');d.querySelector('.meta').appendChild(n);
      }
    }
    if(v.estado==='listo'&&v.tieneAudio){
      const vb=document.createElement('button');vb.className='sec icono';vb.textContent='🎙';vb.title='Guardar voz';vb.setAttribute('aria-label','Guardar voz');vb.onclick=()=>alternarPanelVoz(v,d);acc.appendChild(vb);
    }
    if(panelVoz&&panelVoz.videoId===v.id)d.querySelector('.cuerpo').appendChild(crearPanelVoz(v));
    if(v.estado==='pendiente'){
      // «Descargar ahora» lo encola para la VM (próximo tick): no dispara
      // Actions ni baja el archivo a este dispositivo.
      const db=document.createElement('button');db.className='sec icono';db.textContent='⬇';db.title='Descargar';db.setAttribute('aria-label','Descargar');db.onclick=()=>descargarAhora(v.id,db);acc.appendChild(db);
    }
    if(v.estado==='error'){
      // «Reintentar» lo vuelve a poner en cola por el alta normal (POST
      // /api/cola de un video en error: pendiente, intentos 0, conservando
      // su calidad y su carpeta). Entra a la cola estricta como cualquier
      // pendiente: en orden, uno a la vez, sin saltarse la fila.
      const rb=document.createElement('button');rb.className='sec icono';rb.textContent='↻';rb.title='Reintentar';rb.setAttribute('aria-label','Reintentar');rb.onclick=()=>reintentar(v,rb);acc.appendChild(rb);
    }
    // Mover a otra carpeta: solo icono 📁 (el selector va encima,
    // invisible; el nombre de la carpeta no se pinta en la tarjeta).
    const moverWrap=document.createElement('span');moverWrap.className='mover-wrap';moverWrap.title='Mover a carpeta';
    const moverIco=document.createElement('span');moverIco.setAttribute('aria-hidden','true');moverIco.textContent='📁';
    const mover=document.createElement('select');mover.className='mover';mover.title='Mover a carpeta';mover.setAttribute('aria-label','Mover a carpeta');
    // Opciones perezosas (2026-12-14): al crear la tarjeta solo viaja
    // la carpeta actual (valor correcto); las ~40 opciones se pueblan
    // al enfocar/tocar, con la lista de carpetas de ese momento.
    // Antes cada tarjeta creaba todas las opciones aunque nunca se
    // abriera el selector.
    // Listado completo desde el inicio: en iPhone el selector nativo
    // abre antes de poblar al tocar y solo se veía la carpeta actual.
    const carpetaActual=v.carpeta||'General';
    const carpetasMover=[...carpetasActuales].sort((a,b)=>a.nombre.localeCompare(b.nombre,'es'));
    if(!carpetasMover.some((c)=>c.nombre===carpetaActual))carpetasMover.push({nombre:carpetaActual,total:null});
    for(const c of carpetasMover){const o=document.createElement('option');o.value=c.nombre;o.textContent=c.total==null?c.nombre:c.nombre+' ('+c.total+')';if(c.nombre===carpetaActual)o.selected=true;mover.appendChild(o);}
    mover.onchange=()=>moverVideo(v.id,mover.value,mover);
    moverWrap.append(moverIco,mover);
    acc.appendChild(moverWrap);
    const del=document.createElement('button');del.className='sec icono';del.textContent='🗑';del.title='Borrar';del.setAttribute('aria-label','Borrar');del.onclick=()=>borrar(v.id);acc.appendChild(del);
    // Envoltura del deslizado: fondos ❤️/🗑 tras la tarjeta (solo se
    // ven con la opción activa; apagada, nada cambia visualmente).
    const wrap=document.createElement('div');wrap.className='tarjeta-wrap';
    const fondoGusta=document.createElement('div');fondoGusta.className='deslizar-fondo gusta';fondoGusta.setAttribute('aria-hidden','true');fondoGusta.textContent='❤️ Me gusta';
    const fondoElimina=document.createElement('div');fondoElimina.className='deslizar-fondo elimina';fondoElimina.setAttribute('aria-hidden','true');fondoElimina.textContent='🗑 Eliminar';
    wrap.append(fondoGusta,fondoElimina,d);
    conectarDeslizar(v,d);
    return wrap;
  }
  ajustarRefresco(actual.some((v)=>v.estado==='descargando'));
  pedirPersistencia();actualizarOfflineInfo();
  // Momentos (lote mejoras): refrescar la lista del vídeo en el
  // reproductor (su estado cambia de pendiente a listo sin recargar).
  if(viendo&&!viendo.soloAudio)cargarMomentos(viendo.id);
  autoCachear();
}
// Vista de historial (lote 2026-12-10): <details> colapsado debajo de la
// lista; se carga solo al abrirlo, no en cada cargar(). Sin reproductor ni
// re-descarga desde la vista: para bajarlo de nuevo se vuelve a pegar el
// enlace (y se confirma). Quitar saca el video del historial: el re-pegado
// ya no preguntará.
async function cargarHistorial(){
  const el=$('#historial-lista');if(!el)return;
  // Paginado (2026-12-21): el historial pasó de ~2,900 entradas y leerlas
  // en una petición reventaba el Worker (500/timeout). Se acumulan
  // páginas de 250 hasta que siguiente sea null y se ordena al final.
  const lista=[];let cursor=null;
  for(let pagina=0;pagina<60;pagina++){
    const r=await api('/api/historial?limite=250'+(cursor?'&cursor='+encodeURIComponent(cursor):''),'GET');
    if(!r){el.innerHTML='<p class="vacio">No se pudo cargar el historial.</p>';return;}
    const d=await r.json().catch(()=>({}));
    if(!r.ok||!Array.isArray(d.historial)){el.innerHTML='<p class="vacio">No se pudo cargar el historial.</p>';return;}
    lista.push(...d.historial);
    if(!d.siguiente||d.siguiente===cursor)break;
    cursor=d.siguiente;
  }
  lista.sort((a,b)=>String(b.ultimaVez||'').localeCompare(String(a.ultimaVez||'')));
  if(!lista.length){el.innerHTML='<p class="vacio">Sin historial todavía.</p>';return;}
  el.innerHTML='';
  for(const h of lista){
    const fila=document.createElement('div');fila.className='fila-hist';
    const cuerpo=document.createElement('div');cuerpo.className='hist-cuerpo';
    const t=document.createElement('div');t.className='hist-titulo';t.textContent=h.titulo||('Video '+h.id);
    const m=document.createElement('p');m.className='meta';m.textContent=[hace(h.ultimaVez),h.veces>1?h.veces+' veces':'1 vez',h.guardado?'Guardado · Visto':(h.visto?'Visto':'No visto'),h.soloAudio?'Solo audio':'',h.carpeta||''].filter(Boolean).join(' · ');
    cuerpo.appendChild(t);cuerpo.appendChild(m);
    const q=document.createElement('button');q.className='sec';q.textContent='Quitar';q.onclick=()=>quitarHistorial(h.id);
    fila.appendChild(cuerpo);fila.appendChild(q);
    el.appendChild(fila);
  }
}
async function quitarHistorial(id){
  if(!confirm('¿Quitar este video del historial? Ya no se preguntará si lo vuelves a pegar.'))return;
  const r=await api('/api/historial/'+id,'DELETE');
  if(!r)return;
  const d=await r.json().catch(()=>({}));
  if(!r.ok){tostada(d.error||'No se pudo quitar del historial.','error');}
  else{tostada('Quitado del historial.');cargarHistorial();}
}
let periodoRefresco=30000,intervaloRefresco=null;
function ajustarRefresco(hayDescargando){
  // Mientras algún video se está descargando, la lista se refresca cada 5 s
  // para que el % avance; si no, cada 30 s. Solo se recrea el intervalo
  // cuando cambia el periodo, para no retrasar el siguiente tick en cada
  // cargar().
  const periodo=hayDescargando?5000:30000;
  if(periodo===periodoRefresco&&intervaloRefresco)return;
  periodoRefresco=periodo;
  if(intervaloRefresco)clearInterval(intervaloRefresco);
  intervaloRefresco=setInterval(()=>cargar(true),periodo);
}

// --- Sin conexión automática (lote offline-auto 2026-12-10) ----------------
// Auto-cacheo: al abrir con red, guarda en la caché del SW los videos
// listos que aún no están guardados, del más viejo al más nuevo (la lista
// viene fecha-desc, se recorre al revés), de uno en uno, reutilizando el
// mensaje ve-guardar y esperando el ve-guardado de cada uno. Solo con red
// y tras serviceWorker.ready. El estado se deriva de videosGuardados():
// no se persiste progreso; al reabrir o al volver la red, el bucle retoma
// donde quedó (los ya guardados se saltan). Idempotente ante el refresco
// de lista cada 30 s: si ya está corriendo, cargar() no lo reinicia.
// Guarda de tamaño: solo auto-cachea hasta 500 MB (AUTO_CACHE_MAX_BYTES)
// por archivo. El guardado va en flujo directo a cache.put en el SW
// (streaming 2026-12-15, sin arrayBuffer del archivo entero en RAM);
// el tope se conserva por cuota/tiempo en iPhone, no por memoria.
const AUTO_CACHE_MAX_BYTES=500*1024*1024; // 500 MB por archivo guardado
// El tope es por ARCHIVO (parte/audio), no por video total: un video de
// 1,09 GB en 4 partes de ~260 MB se guarda parte a parte sin cargar
// 1 GB en RAM. Antes el total >500 MB lo excluía para siempre y el
// conteo sin conexión se quedaba corto sin explicación (PC 2026-12-14:
// 1.362 de 1.363 listos, el único faltante era ese).
function autoCacheDemasiadoGrande(v){
  if(!v)return false;
  if(v.soloAudio)return Number(v.tamano||0)>AUTO_CACHE_MAX_BYTES;
  const partes=partesDe(v);
  if(partes.some((pt)=>Number(pt.tamano||0)>AUTO_CACHE_MAX_BYTES))return true;
  if(partes.length<=1&&Number(v.tamano||0)>AUTO_CACHE_MAX_BYTES)return true;
  return Boolean(v.tieneAudio&&Number(v.tamanoAudio||0)>AUTO_CACHE_MAX_BYTES);
}
const autoCache={activo:false,enCurso:null,hechos:0,total:0,sinEspacio:false};
// Guarda anti-bucle (arreglo ALTA 5, 2026-12-11): si un guardado offline
// falla, autoCachear() terminaba llamando a cargar() y cargar() volvía a
// llamar a autoCachear() con el mismo pendiente: bucle infinito (81×
// /api/lista en 60 s y la lista desaparecía). Cada clave que falla queda
// en espera AUTO_CACHE_REINTENTO_MS antes de reintentarse sola (al volver
// la red, el evento online limpia la espera) y al terminar sin progreso
// no se re-dispara cargar().
const AUTO_CACHE_REINTENTO_MS=5*60*1000;
const autoCacheFallos=new Map(); // clave (url) -> ms del último fallo
function autoCacheEnEspera(clave){
  const t=autoCacheFallos.get(clave);
  return Boolean(t&&Date.now()-t<AUTO_CACHE_REINTENTO_MS);
}
// Claves del conjunto sin conexión de un video: sus partes y, si el mp3
// existe, la pseudo-parte 'audio' (/video/<id>/audio, arreglo ALTA 2).
// Un solo-audio solo tiene la clave del mp3.
function clavesAutoCache(v){
  if(v.soloAudio)return [{n:'audio',url:urlAudio(v),tamano:v.tamano||null}];
  const claves=partesDe(v).map((p)=>({n:p.n,url:urlParte(v,p.n),tamano:p.tamano||v.tamano||null}));
  if(v.tieneAudio)claves.push({n:'audio',url:urlAudio(v),tamano:v.tamanoAudio||null});
  // Subtítulos (lote 2026-12-11): el VTT de cada parte ya transcrita es
  // parte del conjunto sin conexión (pseudo-parte 'subtitulos-<n>').
  for(const p of partesDe(v))if(tieneSubtitulosParte(v,p.n))claves.push({n:'subtitulos-'+p.n,url:urlSubtitulos(v,p.n)});
  return claves;
}
const esperaGuardado=new Map(); // key (url) -> resolver del ve-guardado
let persistenciaPedida=false;
function pintarProgresoAuto(){
  const el=document.querySelector('#offline-info');const txt=document.querySelector('#offline-info-txt');if(!el||!txt)return;
  if(autoCache.activo&&autoCache.total>0){el.style.display='block';txt.textContent='Guardando sin conexión… '+autoCache.hechos+' de '+autoCache.total+' videos.';pintarBotonDespierto();}
}
// iPhone (2026-12-14): iOS no tiene Background Fetch/Sync para PWA, así
// que el guardado offline solo avanza con la app abierta. Lo máximo
// honesto: Wake Lock (iOS 18.4+ en app de pantalla principal) para que la
// pantalla no se apague mientras guarda, solo si el dueño lo toca.
let despiertoPedido=false,despiertoLock=null;
function pintarBotonDespierto(){
  const b=document.querySelector('#offline-despierto');if(!b)return;
  const puede=Boolean(navigator.wakeLock&&navigator.wakeLock.request);
  b.style.display=(puede&&autoCache.activo)?'':'none';
  b.textContent=despiertoPedido?'Pantalla despierta ✓':'Mantener despierto';
  b.setAttribute('aria-pressed',despiertoPedido?'true':'false');
}
async function pedirDespierto(){
  if(!despiertoPedido||document.visibilityState!=='visible'||despiertoLock)return;
  try{
    despiertoLock=await navigator.wakeLock.request('screen');
    despiertoLock.addEventListener('release',()=>{despiertoLock=null;});
  }catch(e){despiertoLock=null;}
}
async function soltarDespierto(){
  const lock=despiertoLock;despiertoLock=null;
  if(lock)try{await lock.release();}catch(e){}
}
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='visible'){
    // Al volver a la app se retoma el guardado donde quedó y, si el
    // Wake Lock estaba pedido, se vuelve a tomar (iOS lo suelta al salir).
    pedirDespierto();
    // Volver a la pestaña reintenta aunque un QuotaExceededError hubiera
    // parado el guardado: el latch sinEspacio no es permanente (con
    // 6,1/16 GB libres en PC dejaba de agregar hasta recargar).
    autoCache.sinEspacio=false;
    if(navigator.onLine)cargar(true);
  }
});
const botonDespierto=document.querySelector('#offline-despierto');
if(botonDespierto)botonDespierto.addEventListener('click',async()=>{
  despiertoPedido=!despiertoPedido;
  if(despiertoPedido)await pedirDespierto();else await soltarDespierto();
  pintarBotonDespierto();
});
async function pedirPersistencia(){
  // Una sola vez al abrir con red, sin insistir: si iOS lo niega, la
  // caché sigue funcionando (best-effort, purgable por presión).
  if(persistenciaPedida||!navigator.onLine)return;
  persistenciaPedida=true;
  try{
    if(navigator.storage&&navigator.storage.persist){
      const ya=await navigator.storage.persisted().catch(()=>false);
      if(!ya)await navigator.storage.persist().catch(()=>{});
    }
  }catch(e){/* sin persistencia la caché sigue funcionando */}
}
// Quite 2026-12-15 (el dueño): fuera la línea resumen en reposo
// (listos sin conexión, GB, completo y almacenamiento), no aporta
// valor. El div solo aparece mientras guarda, con
// «Guardando sin conexión…» y el botón Mantener despierto.
function actualizarOfflineInfo(){
  const el=document.querySelector('#offline-info');if(!el)return;
  if(autoCache.activo&&autoCache.total>0){pintarProgresoAuto();return;}
  el.style.display='none';
  const txt=document.querySelector('#offline-info-txt');
  if(txt)txt.textContent='';
  pintarBotonDespierto();
}
// Clave de caché por parte (lote partes 2026-12-10): la página pide
// ve-guardar con la URL completa de la parte (o la del video de una sola
// parte) y el SW la guarda bajo esa misma clave.
const promesasVeGuardar=new Map();
function enviarVeGuardar(clave){
  if(promesasVeGuardar.has(clave))return promesasVeGuardar.get(clave);
  const promesa=new Promise((resolve)=>{
    navigator.serviceWorker.ready.then((reg)=>{
      if(!reg.active){resolve(false);return;}
      const key=clave;
      let hecho=false;
      const fin=(ok)=>{if(hecho)return;hecho=true;clearTimeout(tiempo);esperaGuardado.delete(key);resolve(ok);};
      esperaGuardado.set(key,fin);
      // Si el SW no responde (guardado colgado), no bloquear el bucle
      // para siempre: a los 15 min se pasa al siguiente video.
      const tiempo=setTimeout(()=>fin(false),900000);
      try{reg.active.postMessage({type:'ve-guardar',key});}catch(e){fin(false);}
    }).catch(()=>resolve(false));
  });
  promesasVeGuardar.set(clave,promesa);
  promesa.finally(()=>{if(promesasVeGuardar.get(clave)===promesa)promesasVeGuardar.delete(clave);});
  return promesa;
}
// Streaming (2026-12-15): mientras algo reproduce, el auto-cacheo
// general se pausa —las 6 vías competían con el reproductor y el
// primer frame tardaba— y solo avanzan, de una en una y con prioridad
// baja en el SW, las claves del ítem que se está viendo/oyendo. Al
// dar play se cortan en el SW los guardados en vuelo que no sean de
// ese ítem (ve-pausar-guardado; el abort no deja entrada parcial).
const reproduciendoEls=new Set();
const esperasGuardado=new Set();
let prioritarioId=null,prioritarioTimer=null;
function clavesPrioritarias(){
  const v=viendo||escuchando;
  return v?clavesAutoCache(v).map((c)=>location.origin+c.url):[];
}
function despertarGuardado(){for(const res of esperasGuardado)res();esperasGuardado.clear();}
async function esperarTurnoGuardado(clave){
  while(reproduciendoEls.size&&!clavesPrioritarias().includes(clave)){
    await new Promise((res)=>esperasGuardado.add(res));
  }
}
async function guardarPrioritario(v){
  if(!v||prioritarioId!==v.id||!reproduciendoEls.size||!navigator.onLine)return;
  if(autoCacheDemasiadoGrande(v))return;
  const guardados=await videosGuardados();
  for(const c of clavesAutoCache(v)){
    if(prioritarioId!==v.id||!reproduciendoEls.size)return;
    if((guardados.get(v.id)||new Set()).has(c.n))continue;
    await enviarVeGuardar(location.origin+c.url);
  }
}
document.addEventListener('play',(e)=>{
  if(!(e.target instanceof HTMLMediaElement))return;
  reproduciendoEls.add(e.target);
  const prioritarias=clavesPrioritarias();
  if('serviceWorker' in navigator)navigator.serviceWorker.ready.then((reg)=>{
    try{if(reg.active)reg.active.postMessage({type:'ve-pausar-guardado',excepto:prioritarias});}catch(err){}
  }).catch(()=>{});
  despertarGuardado();
  const v=viendo||escuchando;
  if(v&&prioritarioId!==v.id){
    prioritarioId=v.id;
    clearTimeout(prioritarioTimer);
    // Tras el arranque (5 s): primero el frame, luego su copia offline.
    prioritarioTimer=setTimeout(()=>guardarPrioritario(v),5000);
  }
},true);
const alPararReproduccion=(e)=>{
  if(!(e.target instanceof HTMLMediaElement))return;
  reproduciendoEls.delete(e.target);
  if(!reproduciendoEls.size){prioritarioId=null;clearTimeout(prioritarioTimer);despertarGuardado();}
};
document.addEventListener('pause',alPararReproduccion,true);
document.addEventListener('ended',alPararReproduccion,true);
async function autoCachear(){
  if(autoCache.activo)return;
  if(!actual||!actual.length)return;
  // Primero dedupe definitivo (también sin red / sin espacio:
  // liberar duplicados puede desbloquear el guardado).
  await limpiarDuplicadosOffline();
  if(autoCache.sinEspacio)return; // parado por falta de espacio: no reintentar solo
  if(!navigator.onLine)return;
  if(!('serviceWorker' in navigator))return;
  const guardados=await videosGuardados();
  // Del más viejo al más nuevo: actual viene fecha-desc, se recorre al revés.
  const pendientes=[];
  for(let i=actual.length-1;i>=0;i--){
    const v=actual[i];
    if(v.estado!=='listo')continue;
    if(todasGuardadas(v,guardados))continue;
    if(viendo&&viendo.id===v.id)continue;
    if(escuchando&&escuchando.id===v.id)continue;
    if(autoCacheDemasiadoGrande(v))continue; // guarda de 500 MB por parte/archivo
    // Anti-bucle (ALTA 5): si todo lo que le falta falló hace poco, no
    // entra en esta pasada; el refresco de 30 s lo reintenta pasada la
    // espera, sin martillar /api/lista ni repintar la lista en bucle.
    const setGuardado=guardados.get(v.id)||new Set();
    const faltan=clavesAutoCache(v).filter((c)=>!setGuardado.has(c.n));
    if(faltan.length&&faltan.every((c)=>autoCacheEnEspera(location.origin+c.url)))continue;
    pendientes.push(v);
  }
  if(!pendientes.length)return;
  autoCache.activo=true;autoCache.hechos=0;autoCache.total=pendientes.length;
  pintarProgresoAuto();
  pedirDespierto();
  // Rapidez (2026-12-14, «muy lento»): casi todo es solo-audio de ~3 MB
  // (1.322 de 1.334 listos ≤40 MB), así que manda el costo POR ARCHIVO,
  // no el ancho de banda. Antes cada clave disparaba cargar() —descargar
  // /api/lista (~0,5 MB), parsear 1.300+ videos y repintar la lista
  // entera— más 4 enumeraciones completas de la caché (videosGuardados)
  // y actualizarOfflineInfo por video: ese trabajo competía con la
  // propia descarga. Ahora el mapa guardados se mantiene en memoria
  // durante la pasada, el progreso se pinta como mucho cada 500 ms y la
  // lista se repinta una sola vez al terminar (abajo).
  let ultimoPintadoProgreso=0;
  const pintarProgresoThrottled=()=>{
    const ahoraMs=Date.now();
    if(ahoraMs-ultimoPintadoProgreso<500)return;
    ultimoPintadoProgreso=ahoraMs;pintarProgresoAuto();
  };
  const guardarUno=async(v)=>{
    if(!navigator.onLine||autoCache.sinEspacio)return;
    if(todasGuardadas(v,guardados)){autoCache.hechos++;pintarProgresoThrottled();return;}
    if(viendo&&viendo.id===v.id)return;
    if(escuchando&&escuchando.id===v.id)return;
    const claves=clavesAutoCache(v);
    for(const c of claves){
      if(!navigator.onLine||autoCache.sinEspacio)break;
      if(viendo&&viendo.id===v.id)break;
      if(escuchando&&escuchando.id===v.id)break;
      const clave=location.origin+c.url;
      if(guardadosCancelados.has(clave))continue;
      if(autoCacheEnEspera(clave))continue;
      if((guardados.get(v.id)||new Set()).has(c.n))continue;
      // Puerta streaming: con reproducción en curso, esta clave espera
      // sin gastar red; si el SW la cortó al dar play ('pausado'), se
      // reintenta al parar, sin contar como fallo ni espera de 5 min.
      let ok='pausado';
      while(ok==='pausado'){
        await esperarTurnoGuardado(clave);
        if(!navigator.onLine||autoCache.sinEspacio)break;
        if(viendo&&viendo.id===v.id)break;
        if(escuchando&&escuchando.id===v.id)break;
        autoCache.enCurso={id:v.id,parte:c.n,total:claves.length};
        ok=await enviarVeGuardar(clave);
      }
      if(ok===true){
        autoCacheFallos.delete(clave);
        if(!guardados.has(v.id))guardados.set(v.id,new Set());
        guardados.get(v.id).add(c.n);
      }else if(ok===false)autoCacheFallos.set(clave,Date.now());
      if(autoCache.sinEspacio)break;
    }
    if(todasGuardadas(v,guardados))autoCache.hechos++;
    pintarProgresoThrottled();
  };
  // iPhone (2026-12-14): guardados a la vez solo con archivos chicos;
  // los grandes van de uno en uno. 6 vías (antes 3): por conexión el
  // servidor entrega poco (medido: x12 rinde ~4x que x3 en archivos de
  // 3 MB); el cuello es la latencia por archivo, no el total de bytes.
  // Con reproducción en curso las 6 se pausan en la puerta de arriba.
  const tamanoDe=(v)=>Number(v.tamano||0)+(v.tieneAudio&&!v.soloAudio?Number(v.tamanoAudio||0):0);
  const chicos=pendientes.filter((v)=>tamanoDe(v)<=40*1024*1024);
  const grandes=pendientes.filter((v)=>tamanoDe(v)>40*1024*1024);
  let indice=0;
  const trabajador=async()=>{while(indice<chicos.length&&navigator.onLine&&!autoCache.sinEspacio){const v=chicos[indice++];await guardarUno(v);}};
  await Promise.all([trabajador(),trabajador(),trabajador(),trabajador(),trabajador(),trabajador()]);
  for(const v of grandes){
    if(!navigator.onLine||autoCache.sinEspacio)break;
    await guardarUno(v);
  }
  autoCache.enCurso=null;
  const hechos=autoCache.hechos;
  autoCache.activo=false;autoCache.enCurso=null;autoCache.total=0;autoCache.hechos=0;
  despiertoPedido=false;soltarDespierto();pintarBotonDespierto();
  actualizarOfflineInfo();
  if(hechos>0)tostada(hechos===1?'1 video listo sin conexión.':hechos+' videos listos sin conexión.');
  // Anti-bucle (ALTA 5): solo se repinta si hubo progreso. Sin progreso
  // (todo falló o está en espera) cargar() volvería a disparar
  // autoCachear() con los mismos pendientes, en bucle; el refresco de
  // 30 s y el evento online ya reintentan cuando toca.
  if(hechos>0)cargar();
}
async function videosGuardados(){
  // Mapa id → Set de partes guardadas (lote partes 2026-12-10): la clave
  // de caché de una parte es /video/<id>/parte/<n>; la de un video de una
  // sola parte es /video/<id> y vale como parte 1. El id puede llevar el
  // prefijo ig: (lote IG 2026-12-10). Audio (lote 2026-12-10): la clave
  // /video/<id>/audio vale como pseudo-parte 'audio' (un ítem solo-audio
  // solo se guarda así); sin la rama /audio, esa clave caería en parte 1
  // y un solo-audio se marcaría guardado sin estarlo.
  const mapa=new Map();
  try{if(!('caches' in window))return mapa;const c=await caches.open('videos-estudio-offline-v1');const ks=await c.keys();for(const k of ks){const m=/\\/video\\/((?:igs:|bc:|ig:|fb:|sp:|tt:|vm:|dm:|ar:|ted:|x:|rd:|tw:|sc:|ka:|co:|ex:|pl:|cu:)?[A-Za-z0-9_-]{1,64})(?:\\/parte\\/(\\d+)(\\/subtitulos)?|\\/audio|\\/subtitulos)?$/.exec(k.url);if(m){const n=k.url.endsWith('/subtitulos')?'subtitulos-'+(m[2]?Number(m[2]):1):k.url.endsWith('/audio')?'audio':(m[2]?Number(m[2]):1);if(!mapa.has(m[1]))mapa.set(m[1],new Set());mapa.get(m[1]).add(n);}}}catch(e){}
  return mapa;
}

// Dedupe offline 2026-12-16 (Safari 61,68 GB; cada entrada se
// descargaba la música): agrupar TODO medio de TODAS las cachés de
// este origen por identidad canónica (id+parte/audio/subtítulos/
// miniatura/momento, sin query ni variante de codificación),
// conservar UNA copia buena en videos-estudio-offline-v1 y borrar
// las demás definitivo. Nunca se borra un único: si la única copia
// vive en otra caché/clave, primero se rescata a la clave canónica
// y solo tras verificar su tamaño se borra la vieja. Una vez por
// carga de página (autoCachear se llama en cada refresco).
let dedupeHecho=false,dedupePromesa=null;
// Limpieza DESACTIVADA hasta re-verificación Claude (NO APTO
// 2026-12-16 #1-#4). Correcciones en este lote; reactivar solo tras APTO.
const LIMPIEZA_DUPLICADOS_ACTIVA=false;
function identidadVe(pathname){
  if(pathname==='/api/lista')return{grupo:'lista',canonica:'/api/lista'};
  let m=/^\\/miniatura\\/([^/]+)$/.exec(pathname);
  if(m){let id=m[1];try{id=decodeURIComponent(id);}catch(e){}return{grupo:'miniatura|'+id,canonica:'/miniatura/'+id};}
  m=/^\\/momento\\/([^/]+)\\/([^/]+)(\\/audio)?$/.exec(pathname);
  if(m){let id=m[1];try{id=decodeURIComponent(id);}catch(e){}const base='/momento/'+id+'/'+m[2];return{grupo:(m[3]?'momento-audio|':'momento|')+id+'|'+m[2],canonica:m[3]?base+'/audio':base};}
  m=/^\\/video\\/([^/]+)(?:\\/parte\\/(\\d+)(\\/subtitulos)?|\\/audio|\\/subtitulos)?$/.exec(pathname);
  if(!m)return null;
  let id=m[1];try{id=decodeURIComponent(id);}catch(e){}
  const base='/video/'+id;
  if(pathname.endsWith('/audio'))return{grupo:'audio|'+id,canonica:base+'/audio'};
  // #3 NO APTO Claude 2026-12-16: /video/<id> completo y /parte/1 de
  // un partido son contenido distinto; igual subtítulos. No agrupar.
  if(pathname.endsWith('/subtitulos')){if(!m[2])return{grupo:'subtitulos|'+id,canonica:base+'/subtitulos'};const n=Number(m[2]);return{grupo:'subtitulos-parte-'+n+'|'+id,canonica:base+'/parte/'+n+'/subtitulos'};}
  if(!m[2])return{grupo:'video|'+id,canonica:base};
  const n=Number(m[2]);
  return{grupo:'parte-'+n+'|'+id,canonica:base+'/parte/'+n};
}
async function limpiarDuplicadosOffline(){
  if(!LIMPIEZA_DUPLICADOS_ACTIVA)return{borrados:0,bytes:0};
  if(dedupeHecho||!('caches' in window)||!actual||!actual.length)return{borrados:0,bytes:0};
  if(dedupePromesa)return dedupePromesa;
  dedupePromesa=(async()=>{
    const esperado=new Map();
    for(const v of actual){
      if(v.estado!=='listo'||autoCacheDemasiadoGrande(v))continue;
      for(const c of clavesAutoCache(v)){
        const idn=identidadVe(c.url);
        if(idn)esperado.set(idn.grupo,{url:c.url,tamano:Number(c.tamano||0)});
      }
      esperado.set('miniatura|'+v.id,{url:'/miniatura/'+v.id,tamano:0});
    }
    esperado.set('lista',{url:'/api/lista',tamano:0});
    const grupos=new Map();
    for(const nombre of await caches.keys()){
      const cache=await caches.open(nombre);
      for(const req of await cache.keys()){
        let u;try{u=new URL(req.url);}catch(e){continue;}
        if(u.origin!==location.origin)continue;
        const idn=identidadVe(u.pathname);
        if(!idn)continue;
        if(!grupos.has(idn.grupo))grupos.set(idn.grupo,[]);
        grupos.get(idn.grupo).push({nombre,cache,req,u,idn});
      }
    }
    let borrados=0,bytesLiberados=0;
    const offlineCache=await caches.open('videos-estudio-offline-v1');
    for(const [grupo,entradas] of grupos){
      const esp=esperado.get(grupo);
      const canonica=(esp&&esp.url)||entradas[0].idn.canonica;
      const esCanonica=(e)=>e.nombre==='videos-estudio-offline-v1'&&e.u.pathname===canonica&&!e.u.search&&!e.u.hash;
      if(entradas.length===1&&esCanonica(entradas[0]))continue;
      for(const e of entradas){
        try{
          const hit=await e.cache.match(e.req);
          e.blob=hit?await hit.blob():null; // una sola lectura
          e.bytes=e.blob?e.blob.size:0;
          e.largo=Number((hit&&hit.headers.get('content-length'))||0);
          e.tipo=(hit&&hit.headers.get('content-type'))||'application/octet-stream';
          e.hit=hit;
        }catch(err){e.bytes=0;e.largo=0;e.hit=null;}
        // #1/#2: buena solo si coincide el tamaño esperado (lista);
        // sin esperado manda el tamaño. content-length guardado no
        // prueba completo (rescate viejo lo escribía desde el blob).
        e.buena=e.bytes>0&&!!(esp&&esp.tamano)&&e.bytes===esp.tamano;
      }
      // #1: buena, luego bytes; canónica/offline solo desempate.
      const ordenadas=[...entradas].sort((a,b)=>(b.buena-a.buena)||b.bytes-a.bytes||(esCanonica(b)-esCanonica(a))||((b.nombre==='videos-estudio-offline-v1')-(a.nombre==='videos-estudio-offline-v1')));
      const mejor=ordenadas[0];
      if(!mejor||!mejor.bytes||!mejor.hit)continue;
      let conservada=null;
      if(esCanonica(mejor)){conservada=mejor;}
      else{
        try{
          const blob=mejor.blob;
          // #2: content-length solo tamaño esperado que coincide.
          await offlineCache.put(location.origin+canonica,new Response(blob,{headers:{'content-type':mejor.tipo,'accept-ranges':'bytes',...(mejor.buena?{'content-length':String(esp.tamano)}:{})}}));
          const ver=await offlineCache.match(location.origin+canonica);
          const verBytes=ver?(await ver.blob()).size:0;
          if(verBytes!==mejor.bytes){await offlineCache.delete(location.origin+canonica).catch(()=>{});continue;}
          conservada={nombre:'videos-estudio-offline-v1',req:{url:location.origin+canonica}};
        }catch(err){continue;}
      }
      for(const e of entradas){
        if(conservada&&e.nombre===conservada.nombre&&e.req.url===conservada.req.url)continue;
        if(e.bytes>mejor.bytes)continue; // media #3 Claude: nunca borrar copia mas grande que la conservada (lista vieja: la mayor puede ser la nueva)
        try{if(await e.cache.delete(e.req)){borrados++;if(e!==mejor||conservada===mejor)bytesLiberados+=e.bytes||0;}}catch(err){}
      }
    }
    // #4: solo cachés propias VE; vacías de otras apps del origen no
    // se tocan. Shell solo si es de versión MENOR que la actual (una
    // página vieja no borra el shell nuevo, observación #5).
    // #5 Claude 2026-12-16: comparar fecha y luego sufijo NUMÉRICO,
    // nunca como texto ('2026-12-16.13' < '2026-12-16.9' en texto:
    // una página .9 borraba el shell .13 y una .13 nunca limpiaba
    // el .9). Versión no reconocida: no se borra (lo hace activate).
    const version=document.querySelector('meta[name="app-version"]')?.content||'';
    const partesVersion=(v)=>{const m=/^(\\d{4}-\\d{2}-\\d{2})(?:\\.(\\d+))?$/.exec(v||'');return m?[m[1],Number(m[2]||0)]:null;};
    const esVersionMenor=(a,b)=>{const pa=partesVersion(a),pb=partesVersion(b);if(!pa||!pb)return false;return pa[0]<pb[0]||(pa[0]===pb[0]&&pa[1]<pb[1]);};
    for(const nombre of await caches.keys()){
      if(nombre==='videos-estudio-offline-v1'||!nombre.startsWith('videos-estudio-'))continue;
      try{
        if(nombre.startsWith('videos-estudio-shell-')){
          const vShell=nombre.slice('videos-estudio-shell-'.length);
          if(esVersionMenor(vShell,version))await caches.delete(nombre);
          continue;
        }
        const c=await caches.open(nombre);
        if(!(await c.keys()).length)await caches.delete(nombre);
      }catch(err){}
    }
    dedupeHecho=true;
    if(borrados>0){
      autoCache.sinEspacio=false;
      const gb=bytesLiberados/1e9;
      tostada('Duplicados sin conexión borrados: '+borrados.toLocaleString('es-MX')+(gb>=0.01?' · '+gb.toFixed(2)+' GB liberados':''));
    }
    return{borrados,bytes:bytesLiberados};
  })();
  try{return await dedupePromesa;}
  catch(e){return{borrados:0,bytes:0};}
  finally{dedupePromesa=null;}
}
async function api(ruta,metodo,datos){
  if(!llave&&!pedirLlave())return null;
  let r;
  try{r=await fetch(ruta,{method:metodo||'GET',headers:{'content-type':'application/json','x-admin-key':llave},body:datos?JSON.stringify(datos):undefined});}
  catch(e){tostada('Sin conexión. Inténtalo cuando vuelva la red.','error');return null;}
  if(r.status===401){localStorage.removeItem(LLAVE);llave='';tostada('Llave incorrecta. Inténtalo de nuevo.','error');return null;}
  return r;
}
// Modos (lote mejoras 2026-12-10): deshabilitar calidad/carpeta según el
// modo (sin texto de ayuda en pantalla, limpieza UI 2026-12-11). Con
// 'guardar' no hay descarga (ni calidad ni carpeta: la carpeta se
// registra solo como dato informativo en el historial); con
// 'solo-audio' no hay vídeo (el mp3 es siempre 128k, la calidad no aplica).
function actualizarAyudaModo(){
  const modo=(document.querySelector('input[name="modo"]:checked')||{}).value||'video';
  const cal=$('#calidad'),car=$('#carpeta');
  if(cal)cal.disabled=modo!=='video';
  if(car)car.disabled=modo==='guardar';
}
document.querySelectorAll('input[name="modo"]').forEach((r)=>r.addEventListener('change',actualizarAyudaModo));
actualizarAyudaModo();

// Varios enlaces (2026-12-11): pegar el bloque completo —líneas,
// espacios o comas— y ver al momento cuántos valen, cuántos ya están y
// cuántos no valen. Espejo cliente de separarEnlaces/extraerVideo del
// Worker (la validación que manda sigue siendo la del servidor).
function clasificarEnlace(token){
  const limpio=String(token||'').replace(/[<>"'()\\[\\]{}.!?…“”‘’«»]+$/,'');
  const uri=/^spotify:(track|album|playlist|episode|show):([A-Za-z0-9]{22})$/.exec(limpio);
  if(uri)return {token:limpio,url:limpio,id:'sp:'+uri[2],red:'Spotify',estado:'valido',motivo:'Spotify'};
  let texto=limpio;
  if(/^(www\\.)?(youtube\\.com|youtu\\.be|music\\.youtube\\.com|instagram\\.com|instagr\\.am|facebook\\.com|fb\\.watch|open\\.spotify\\.com|tiktok\\.com|vm\\.tiktok\\.com|vt\\.tiktok\\.com|vimeo\\.com|player\\.vimeo\\.com|dailymotion\\.com|dai\\.ly|archive\\.org|ted\\.com|ed\\.ted\\.com|x\\.com|twitter\\.com|reddit\\.com|redd\\.it|v\\.redd\\.it|twitch\\.tv|clips\\.twitch\\.tv|soundcloud\\.com|on\\.soundcloud\\.com|(?:[a-z0-9-]+\\.)?bandcamp\\.com|khanacademy\\.org|es\\.khanacademy\\.org|coursera\\.org|edx\\.org|courses\\.edx\\.org)\\//i.test(texto))texto='https://'+texto;
  let u;try{u=new URL(texto);}catch(e){return {token:limpio,url:limpio,id:null,red:null,estado:'invalido',motivo:'No válido'};}
  const host=u.hostname.replace(/^www\\./,'').replace(/^m\\./,'').replace(/^web\\./,'');
  const seg=u.pathname.split('/').filter(Boolean);
  const mal={token:limpio,url:limpio,id:null,red:null,estado:'invalido',motivo:'No válido'};
  if(host==='youtu.be'&&/^[A-Za-z0-9_-]{11}$/.test(seg[0]||''))return {token:limpio,url:texto,id:seg[0],red:'YouTube',estado:'valido',motivo:'YouTube'};
  if(host==='youtube.com'||host==='music.youtube.com'||host==='youtube-nocookie.com'){
    if(u.pathname==='/playlist'&&host!=='youtube-nocookie.com'){
      const lista=u.searchParams.get('list');
      if(lista&&/^[A-Za-z0-9_-]{8,80}$/.test(lista)){
        const hashPl=(texto)=>{let h1=0xdeadbeef,h2=0x41c6ce57;for(let i=0;i<texto.length;i++){const c=texto.charCodeAt(i);h1=Math.imul(h1^c,2654435761);h2=Math.imul(h2^c,1597334677);}h1=Math.imul(h1^(h1>>>16),2246822507)^Math.imul(h2^(h2>>>13),3266489909);h2=Math.imul(h2^(h2>>>16),2246822507)^Math.imul(h1^(h1>>>13),3266489909);return (h2>>>0).toString(16).padStart(8,'0')+(h1>>>0).toString(16).padStart(8,'0');};
        const idPl=/^[A-Za-z0-9_-]{1,64}$/.test(lista)?lista:hashPl('https://www.youtube.com/playlist?list='+lista);
        return {token:limpio,url:texto,id:'pl:'+idPl,red:'Cursos',estado:'valido',motivo:'Cursos'};
      }
      return mal;
    }
    const id=u.pathname.replace(/\\/$/,'')==='/watch'?u.searchParams.get('v'):((/^\\/(shorts|embed|live|v)\\/([A-Za-z0-9_-]{11})(?:\\/|$)/.exec(u.pathname)||[])[2]);
    if(/^[A-Za-z0-9_-]{11}$/.test(id||''))return {token:limpio,url:texto,id:id,red:'YouTube',estado:'valido',motivo:'YouTube'};
    return mal;
  }
  const formasIg=['reel','p','tv'];
  if(host==='instagram.com'&&formasIg.includes(seg[1])&&seg.length>=3&&!formasIg.includes(seg[0])&&seg[0]!=='share'&&/^[A-Za-z0-9._]{1,30}$/.test(seg[0]))seg.shift();
  if(host==='instagram.com'&&seg[0]==='reels'&&seg[1]!=='audio')seg[0]='reel';
  if((host==='instagram.com'&&(seg[0]==='reel'||seg[0]==='p'||seg[0]==='tv'))||(host==='instagr.am'&&(seg[0]==='p'||seg[0]==='reel'))){
    if(/^[A-Za-z0-9_-]{1,64}$/.test(seg[1]||''))return {token:limpio,url:texto,id:'ig:'+seg[1],red:'Instagram',estado:'valido',motivo:'Instagram'};
    return mal;
  }
  if(host==='fb.watch'&&seg.length===1&&/^[A-Za-z0-9_-]{1,64}$/.test(seg[0]))return {token:limpio,url:texto,id:'fb:'+seg[0],red:'Facebook',estado:'valido',motivo:'Facebook'};
  if(host==='facebook.com'){
    const num=(x)=>/^\\d{5,25}$/.test(x||'');
    const id=seg[0]==='watch'?u.searchParams.get('v'):(seg[0]==='reel'||seg[0]==='videos'?seg[1]:(seg[0]==='video.php'?u.searchParams.get('v'):(seg.length>=3&&seg[1]==='videos'?seg.slice(2).reverse().find(num):null)));
    if(num(id))return {token:limpio,url:texto,id:'fb:'+id,red:'Facebook',estado:'valido',motivo:'Facebook'};
    if(seg[0]==='share')return {...mal,motivo:'Enlace corto: ábrelo y pega el completo'};
    return mal;
  }
  if(host==='open.spotify.com'||host==='spotify.com'){
    const s2=seg.slice();if(/^intl-[a-z]{2}(-[a-z]{2})?$/.test(s2[0]||''))s2.shift();if(s2[0]==='embed')s2.shift();
    if(['track','album','playlist','episode','show'].includes(s2[0])&&/^[A-Za-z0-9]{22}$/.test(s2[1]||''))return {token:limpio,url:texto,id:'sp:'+s2[1],red:'Spotify',estado:'valido',motivo:'Spotify'};
    return mal;
  }
  // Fuentes nuevas + Cursos (lote 2026-12-12): espejo cliente de los
  // parsers de util.js (mismos ids, incluido el hash cyrb53, para que
  // el dedupe contra la lista acierte). Los cursos se marcan red
  // «Cursos»: se guardan y se ven, no se descargan.
  const hashCliente=(texto)=>{let h1=0xdeadbeef,h2=0x41c6ce57;const s=String(texto||'');for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);h1=Math.imul(h1^c,2654435761);h2=Math.imul(h2^c,1597334677);}h1=Math.imul(h1^(h1>>>16),2246822507)^Math.imul(h2^(h2>>>13),3266489909);h2=Math.imul(h2^(h2>>>16),2246822507)^Math.imul(h1^(h1>>>13),3266489909);return (h2>>>0).toString(16).padStart(8,'0')+(h1>>>0).toString(16).padStart(8,'0');};
  const idOk=/^[A-Za-z0-9_-]{1,64}$/;
  const idOHash=(prefijo,natural,canonica)=>prefijo+(idOk.test(natural||'')?natural:hashCliente(canonica));
  const bien=(id,red)=>({token:limpio,url:texto,id:id,red:red,estado:'valido',motivo:red});
  if(host==='instagram.com'&&seg[0]==='stories'){
    if(seg[1]==='highlights'&&/^\\d{5,25}$/.test(seg[2]||''))return bien('igs:h'+seg[2],'Instagram');
    if(/^[A-Za-z0-9._]{1,30}$/.test(seg[1]||'')&&/^\\d{5,25}$/.test(seg[2]||''))return bien('igs:'+seg[2],'Instagram');
    if(/^[A-Za-z0-9._]{1,30}$/.test(seg[1]||'')&&seg.length===2)return bien('igs:u'+hashCliente('https://www.instagram.com/stories/'+seg[1]+'/'),'Instagram');
    return {token:limpio,url:limpio,id:null,red:null,estado:'invalido',motivo:'Historia: /stories/<usuario>/'};
  }
  const bcHost=/^([a-z0-9][a-z0-9-]*)\\.bandcamp\\.com$/.exec(host);
  if(bcHost&&bcHost[1]!=='www'){
    if((seg[0]==='track'||seg[0]==='album')&&/^[A-Za-z0-9_-]{1,120}$/.test(seg[1]||''))return bien('bc:'+hashCliente('https://'+host+'/'+seg[0]+'/'+seg[1]),'Bandcamp');
    return {token:limpio,url:limpio,id:null,red:null,estado:'invalido',motivo:'Bandcamp: pista o álbum'};
  }
  if((host==='instagram.com'&&seg[0]==='share')||host==='spotify.link'||host==='spotify.app.link')return {...mal,motivo:'Enlace corto: ábrelo y pega el completo'};
  if(host==='t.co')return {token:limpio,url:limpio,id:null,red:null,estado:'invalido',motivo:'Pega el enlace completo de X'};
  if(host==='vm.tiktok.com'||host==='vt.tiktok.com'){
    if(seg.length===1&&idOk.test(seg[0]))return bien('tt:'+seg[0],'TikTok');
    return mal;
  }
  if(host==='tiktok.com'){
    if(seg[0]==='t'&&idOk.test(seg[1]||''))return bien('tt:'+seg[1],'TikTok');
    if(seg.length>=3&&seg[0].startsWith('@')&&seg[1]==='video'&&/^\\d{5,25}$/.test(seg[2]))return bien('tt:'+seg[2],'TikTok');
    if(seg.includes('live'))return {token:limpio,url:limpio,id:null,red:null,estado:'invalido',motivo:'En vivo de TikTok: no'};
    if(seg.includes('photo'))return {token:limpio,url:limpio,id:null,red:null,estado:'invalido',motivo:'Foto de TikTok: no'};
    return mal;
  }
  if(host==='player.vimeo.com'){
    if(seg[0]==='video'&&/^\\d{5,15}$/.test(seg[1]||''))return bien('vm:'+seg[1],'Vimeo');
    return mal;
  }
  if(host==='vimeo.com'){
    if(seg[0]==='showcase'&&/^\\d{5,15}$/.test(seg[1]||''))return bien('vm:'+hashCliente('showcase/'+seg[1]),'Cursos');
    if(/^\\d{5,15}$/.test(seg[0]||''))return bien('vm:'+seg[0],'Vimeo');
    const ultimo=seg[seg.length-1];
    if(seg.length>=3&&/^\\d{5,15}$/.test(ultimo||'')&&(seg[0]==='channels'||seg[0]==='groups'||seg.includes('videos')))return bien('vm:'+ultimo,'Vimeo');
    return mal;
  }
  if(host==='dai.ly'){
    if(seg.length===1&&/^[A-Za-z0-9]{4,16}$/.test(seg[0]))return bien('dm:'+seg[0],'Dailymotion');
    return mal;
  }
  if(host==='dailymotion.com'){
    const crudo=seg[0]==='video'?seg[1]:(seg[0]==='embed'&&seg[1]==='video'?seg[2]:null);
    const idDm=String(crudo||'').split('_')[0];
    if(/^[A-Za-z0-9]{4,16}$/.test(idDm))return bien('dm:'+idDm,'Dailymotion');
    return mal;
  }
  if(host==='archive.org'){
    if((seg[0]==='details'||seg[0]==='embed')&&seg[1]){
      const canonica='https://archive.org/details/'+seg[1];
      return bien(idOHash('ar:',seg[1],canonica),/(curso|course|lecture|clase|tutorial|seminar|workshop)/i.test(seg[1])?'Cursos':'Archive.org');
    }
    if(seg[0]==='download'&&seg[1]&&seg[2])return bien('ar:'+hashCliente('https://archive.org/download/'+seg.slice(1).join('/')),'Archive.org');
    return mal;
  }
  if(host==='ted.com'){
    if(seg[0]==='talks'&&seg[1])return bien(idOHash('ted:',seg[1],'https://www.ted.com/talks/'+seg[1]),'TED');
    return mal;
  }
  if(host==='ed.ted.com'){
    if(seg[0]==='lessons'&&seg[1])return bien('ted:'+hashCliente('https://ed.ted.com/lessons/'+seg[1]),'Cursos');
    return mal;
  }
  if(host==='x.com'||host==='twitter.com'||host==='mobile.twitter.com'){
    if(seg.length>=3&&seg[1]==='status'&&/^\\d{5,25}$/.test(seg[2]))return bien('x:'+seg[2],'X');
    if(seg[0]==='i'&&seg[1]==='status'&&/^\\d{5,25}$/.test(seg[2]||''))return bien('x:'+seg[2],'X');
    return mal;
  }
  if(host==='redd.it'||host==='v.redd.it'){
    if(seg.length===1&&idOk.test(seg[0]))return bien('rd:'+seg[0],'Reddit');
    return mal;
  }
  if(host==='reddit.com'||host==='old.reddit.com'){
    if(seg[0]==='r'&&seg[2]==='comments'&&/^[A-Za-z0-9]{4,16}$/.test(seg[3]||''))return bien('rd:'+seg[3],'Reddit');
    if(seg[0]==='r'&&seg[2]==='s'&&idOk.test(seg[3]||''))return bien('rd:'+seg[3],'Reddit');
    if(seg[0]==='comments'&&/^[A-Za-z0-9]{4,16}$/.test(seg[1]||''))return bien('rd:'+seg[1],'Reddit');
    return mal;
  }
  if(host==='clips.twitch.tv'){
    if(seg.length===1&&idOk.test(seg[0]))return bien('tw:'+seg[0],'Twitch');
    return mal;
  }
  if(host==='twitch.tv'){
    if(seg[0]==='videos'&&/^\\d{5,15}$/.test(seg[1]||''))return bien('tw:'+seg[1],'Twitch');
    if(seg.length>=3&&seg[1]==='clip'&&idOk.test(seg[2]))return bien('tw:'+seg[2],'Twitch');
    if(seg.length===1)return {token:limpio,url:limpio,id:null,red:null,estado:'invalido',motivo:'Canal en vivo: pega VOD o clip'};
    return mal;
  }
  if(host==='on.soundcloud.com'){
    if(seg.length===1&&idOk.test(seg[0]))return bien('sc:'+seg[0],'SoundCloud');
    return mal;
  }
  if(host==='soundcloud.com'){
    const reservados=['discover','stream','upload','you','search','charts','pages','settings','notifications','messages','people','tags','stations','popular','pro','terms-of-use','imprint','cookies','mobile','jobs','press','help','blog'];
    if(seg.length>=3&&seg[1]==='sets'&&!reservados.includes(seg[0]))return bien('sc:'+hashCliente('https://soundcloud.com/'+seg[0]+'/sets/'+seg[2]),'SoundCloud');
    if(seg.length>=2&&!reservados.includes(seg[0])&&!['sets','likes','followers','following','tracks','albums','reposts'].includes(seg[1]))return bien('sc:'+hashCliente('https://soundcloud.com/'+seg[0]+'/'+seg[1]),'SoundCloud');
    return mal;
  }
  if(host==='khanacademy.org'||host==='es.khanacademy.org'){
    if(!seg.length)return mal;
    return bien('ka:'+hashCliente('https://'+host+'/'+seg.join('/')),'Cursos');
  }
  if(host==='coursera.org'){
    if(['learn','specializations','professional-certificates','projects','mastertrack'].includes(seg[0])&&seg[1])
      return bien(idOHash('co:',seg[1],'https://www.coursera.org/'+seg.join('/')),'Cursos');
    return mal;
  }
  if(host==='courses.edx.org'){
    if(!seg.length)return mal;
    return bien('ex:'+hashCliente('https://courses.edx.org/'+seg.join('/')),'Cursos');
  }
  if(host==='edx.org'){
    if(['course','learn','professional-certificate','micromasters','xseries'].includes(seg[0])&&seg[1])
      return bien('ex:'+hashCliente('https://www.edx.org/'+seg.join('/')),'Cursos');
    return mal;
  }
  return mal;
}
// Carpeta Cursos elegida en el formulario (siembra 2026-12-12): todo
// enlace https vale como curso guardado (chip 🎓 Cursos), igual que en
// el servidor (extraerCurso): web genérica incluida y watch de YouTube
// sin descargar. El id cu: espeja el hash del servidor sobre la URL
// canónica para que el dedupe contra la lista acierte. Sin carpeta
// Cursos, la clasificación de siempre no se toca.
function comoCurso(c){
  const sel=document.querySelector('#carpeta');
  if(!sel||sel.value!=='Cursos')return c;
  if(c.estado==='valido'&&c.red==='Cursos')return c;
  let u;try{u=new URL(c.url);}catch(e){return c;}
  if(c.estado!=='valido'&&u.protocol!=='https:')return c;
  if(u.username||u.password)return {token:c.token,url:c.url,id:null,red:null,estado:'invalido',motivo:'Sin credenciales en la URL'};
  const host=u.hostname.replace(/^www\\./,'').replace(/^m\\./,'').replace(/^web\\./,'');
  const seg=u.pathname.split('/').filter(Boolean);
  let canonica=null;
  if(c.estado==='valido'&&c.red==='YouTube'&&/^[A-Za-z0-9_-]{11}$/.test(c.id||''))canonica='https://www.youtube.com/watch?v='+c.id;
  else if(host==='ted.com'&&seg[0]==='talks'&&seg[1])canonica='https://www.ted.com/talks/'+seg[1];
  else if(host==='vimeo.com'&&/^\\d{5,15}$/.test(seg[0]||''))canonica='https://vimeo.com/'+seg[0]+(seg[1]&&/^[A-Za-z0-9_-]{1,64}$/.test(seg[1])?'/'+seg[1]:'');
  else if(host==='archive.org'&&(seg[0]==='details'||seg[0]==='embed')&&seg[1])canonica='https://archive.org/details/'+seg[1];
  else{
    if(u.protocol!=='https:')return c;
    const hostCanon=u.hostname.toLowerCase().replace(/^www\\./,'');
    if(hostCanon.split('.').length<2)return c;
    const params=new URLSearchParams();
    for(const [k,v] of u.searchParams)if(!/^(utm_|fbclid$|gclid$|dclid$|igshid$|igsh$|mc_cid$|mc_eid$|vero_id$|ref$|referrer$|si$|feature$|_ga$|yclid$|msclkid$|twclid$|li_fat_id$|hsa_|pk_|mtm_)/i.test(k))params.append(k,v);
    let ruta=u.pathname||'';if(ruta==='/')ruta='';else if(ruta.length>1&&ruta.endsWith('/'))ruta=ruta.slice(0,-1);
    const qs=params.toString();
    canonica='https://'+hostCanon+ruta+(qs?'?'+qs:'');
  }
  const hashCurso=(texto)=>{let h1=0xdeadbeef,h2=0x41c6ce57;for(let i=0;i<texto.length;i++){const ch=texto.charCodeAt(i);h1=Math.imul(h1^ch,2654435761);h2=Math.imul(h2^ch,1597334677);}h1=Math.imul(h1^(h1>>>16),2246822507)^Math.imul(h2^(h2>>>13),3266489909);h2=Math.imul(h2^(h2>>>16),2246822507)^Math.imul(h1^(h1>>>13),3266489909);return (h2>>>0).toString(16).padStart(8,'0')+(h1>>>0).toString(16).padStart(8,'0');};
  return {token:c.token,url:c.url,id:'cu:'+hashCurso(canonica),red:'Cursos',estado:'valido',motivo:'Cursos'};
}
function detectarEnlaces(texto){
  const re=/(?:https?:\\/\\/|spotify:(?:track|album|playlist|episode|show):|(?:www\\.)?(?:youtube\\.com|youtu\\.be|music\\.youtube\\.com|instagram\\.com|instagr\\.am|facebook\\.com|fb\\.watch|open\\.spotify\\.com|tiktok\\.com|vm\\.tiktok\\.com|vt\\.tiktok\\.com|vimeo\\.com|player\\.vimeo\\.com|dailymotion\\.com|dai\\.ly|archive\\.org|ted\\.com|ed\\.ted\\.com|x\\.com|twitter\\.com|reddit\\.com|redd\\.it|v\\.redd\\.it|twitch\\.tv|clips\\.twitch\\.tv|soundcloud\\.com|on\\.soundcloud\\.com|(?:[a-z0-9-]+\\.)?bandcamp\\.com|khanacademy\\.org|es\\.khanacademy\\.org|coursera\\.org|edx\\.org|courses\\.edx\\.org)\\/)[^\\s,;]+/gi;
  const encontrados=String(texto||'').match(re)||[];
  const tokens=encontrados.length?encontrados:String(texto||'').split(/[\\s,;]+/).filter(Boolean);
  const vistos=new Set();
  return tokens.map((t)=>{
    const c=comoCurso(clasificarEnlace(t));
    if(c.estado==='valido'){
      if(vistos.has(c.id)){c.estado='duplicado';c.motivo='Repetido';}
      else{
        vistos.add(c.id);
        const ya=(actual||[]).find((v)=>v.id===c.id);
        if(ya&&ya.estado!=='error'){c.estado='duplicado';c.motivo='Ya está en la lista';}
      }
    }
    return c;
  });
}
function pintarContadorLinks(){
  const campo=$('#url'),contador=$('#contador-links'),lista=$('#links-detectados'),boton=$('#anadir-todos');
  if(!campo||!contador||!lista)return;
  const deteccion=detectarEnlaces(campo.value);
  const validos=deteccion.filter((x)=>x.estado==='valido').length;
  const duplicados=deteccion.filter((x)=>x.estado==='duplicado').length;
  const invalidos=deteccion.filter((x)=>x.estado==='invalido').length;
  if(boton)boton.textContent=validos?'Añadir todos ('+validos+')':'Añadir a la cola';
  contador.innerHTML='';lista.innerHTML='';
  contador.classList.toggle('ver',deteccion.length>0);
  lista.classList.toggle('ver',deteccion.length>0);
  if(!deteccion.length)return;
  const chipC=(clase,texto)=>{const e=document.createElement('span');e.className='chip '+clase;e.textContent=texto;contador.appendChild(e);};
  chipC('total',deteccion.length+(deteccion.length===1?' enlace':' enlaces'));
  if(validos)chipC('bien',validos+(validos===1?' válido':' válidos'));
  if(duplicados)chipC('duplicado',duplicados+(duplicados===1?' duplicado':' duplicados'));
  if(invalidos)chipC('mal',invalidos+(invalidos===1?' inválido':' inválidos'));
  const icono={YouTube:'▶',Instagram:'📷',Facebook:'f',Spotify:'♫',TikTok:'♪',Vimeo:'v',Dailymotion:'d','Archive.org':'🏛',TED:'T',X:'𝕏',Reddit:'r',Twitch:'t',SoundCloud:'☁',Cursos:'🎓'};
  deteccion.forEach((c,i)=>{
    const fila=document.createElement('div');
    fila.className='link-detectado'+(c.estado!=='valido'?' '+c.estado:'');
    fila.style.animationDelay=(Math.min(i,12)*30)+'ms';
    const ico=document.createElement('span');ico.setAttribute('aria-hidden','true');
    ico.textContent=c.estado==='invalido'?'⚠':(icono[c.red]||'🔗');
    const url=document.createElement('span');url.className='url-link';url.textContent=c.token;url.title=c.token;
    const estado=document.createElement('span');
    estado.className='chip '+(c.estado==='valido'?'bien':(c.estado==='duplicado'?'duplicado':'mal'));
    estado.textContent=c.estado==='valido'?c.red:c.motivo;
    const quitar=document.createElement('button');
    quitar.type='button';quitar.className='quitar-link';quitar.textContent='✕';
    quitar.title='Quitar';quitar.setAttribute('aria-label','Quitar enlace');
    quitar.onclick=()=>{
      const resto=detectarEnlaces(campo.value).filter((_,j)=>j!==i).map((x)=>x.token);
      campo.value=resto.join('\\n');pintarContadorLinks();campo.focus();
    };
    fila.append(ico,url,estado,quitar);
    lista.appendChild(fila);
  });
}
$('#url').addEventListener('input',pintarContadorLinks);
$('#carpeta').addEventListener('change',pintarContadorLinks);
$('#url').addEventListener('paste',()=>{
  // Al pegar un bloque, cada enlace queda en su línea: se ve y se edita
  // uno a uno sin pelear con el campo.
  setTimeout(()=>{
    const campo=$('#url');
    const deteccion=detectarEnlaces(campo.value);
    if(deteccion.length>1)campo.value=deteccion.map((x)=>x.token).join('\\n');
    pintarContadorLinks();
  },0);
});
// Botón Pegar (2026-12-14): lee el portapapeles si el navegador deja
// (permiso/gesto); si no, aviso claro y foco al campo para pegar a mano.
$('#pegar-links').addEventListener('click',async()=>{
  const campo=$('#url');
  try{
    if(!navigator.clipboard||!navigator.clipboard.readText)throw new Error('sin portapapeles');
    const texto=await navigator.clipboard.readText();
    if(!texto||!texto.trim()){tostada('El portapapeles está vacío.','error');campo.focus();return;}
    campo.value=campo.value.trim()?campo.value.replace(/\\s+$/,'')+'\\n'+texto.trim():texto.trim();
    const deteccion=detectarEnlaces(campo.value);
    if(deteccion.length>1)campo.value=deteccion.map((x)=>x.token).join('\\n');
    pintarContadorLinks();campo.focus();
  }catch(e){tostada('No se pudo leer el portapapeles: pega con el dedo o Ctrl+V.','error');campo.focus();}
});
// Un envío a la vez: con el servidor lento, el segundo toque mandaba el mismo
// lote otra vez (dos confirmaciones y «ya estaba en la lista» tapando el
// «añadido»), y lo que se escribía mientras tanto se borraba al responder.
let enviandoCola=false;
$('#form-cola').addEventListener('submit',async(e)=>{
  e.preventDefault();
  if(enviandoCola)return;
  enviandoCola=true;
  const boton=$('#anadir-todos'),campo=$('#url');
  boton.disabled=true;campo.readOnly=true;
  try{await enviarCola();}
  catch(err){tostada('El servidor respondió algo que no se entiende. Tus enlaces siguen en el campo: inténtalo de nuevo.','error');}
  finally{enviandoCola=false;boton.disabled=false;campo.readOnly=false;}
});
async function enviarCola(){
  // Varios enlaces a la vez (lote calidad 2026-12-10): el textarea acepta
  // uno por línea y el Worker responde los conteos {agregadas, duplicadas,
  // invalidas, ids, dispatch}. Una sola URL pasa por el mismo camino.
  const deteccion=detectarEnlaces($('#url').value);
  const urls=deteccion.filter((x)=>x.estado==='valido').map((x)=>x.url);
  const quedan=deteccion.filter((x)=>x.estado==='invalido').map((x)=>x.token);
  const duplicadosCliente=deteccion.filter((x)=>x.estado==='duplicado').length;
  if(!urls.length){
    if(deteccion.length)tostada(deteccion.every((x)=>x.estado==='duplicado')?'Ya están en la lista.':'Ningún enlace válido: revisa los marcados ⚠.','error');
    return;
  }
  const calidad=$('#calidad').value;
  // Modos (lote mejoras 2026-12-10): el radio vale para todo el lote.
  const modo=(document.querySelector('input[name="modo"]:checked')||{}).value||'video';
  // Carpeta elegida en el formulario; «＋ Nueva carpeta…» pide el nombre
  // (cancelar aborta el alta; vacío vale 'General'). «Automática (por
  // red)» (valor '') NO se manda: el Worker asigna la carpeta por origen
  // (lote 2026-12-10); cualquier otra elegida es el override manual.
  let carpeta=$('#carpeta').value;
  if(carpeta==='__nueva__'){
    const nombre=prompt('Nombre de la carpeta nueva:');
    if(nombre===null)return;
    carpeta=nombre.trim()||'General';
  }
  const datosCola={urls,calidad,modo,...(carpeta?{carpeta}:{}),...(modo==='solo-audio'?{soloAudio:true}:{})};
  const r=await api('/api/cola','POST',datosCola);if(!r)return;
  const d=r.ok?await r.json():await r.json().catch(()=>({}));
  if(!r.ok){tostada(d.error||'No se pudo añadir.','error');}
  else{
    // Los buenos entraron; los inválidos quedan en el campo, marcados,
    // para corregirlos y reintentar sin perderlos.
    const quedanServidor=(d.invalidas||[]).filter((x)=>!quedan.includes(x));
    $('#url').value=[...quedan,...quedanServidor].join('\\n');
    pintarContadorLinks();
    const partes=[];
    if(d.agregadas)partes.push(d.guardadas!==undefined?(d.agregadas===1?'1 video guardado en el historial':d.agregadas+' videos guardados en el historial'):(d.agregadas===1?'1 video añadido':d.agregadas+' videos añadidos'));
    const nDuplicadas=(d.duplicadas||0)+duplicadosCliente;
    if(nDuplicadas)partes.push(nDuplicadas===1?'1 ya estaba en la lista':nDuplicadas+' ya estaban en la lista');
    if(d.repetidos&&d.repetidos.length)partes.push(d.repetidos.length===1?'1 ya lo descargaste antes':d.repetidos.length+' ya los descargaste antes');
    const nInvalidas=(d.invalidas?d.invalidas.length:0)+quedan.length;
    if(nInvalidas)partes.push(nInvalidas===1?'1 enlace no válido (queda en el campo)':nInvalidas+' enlaces no válidos (quedan en el campo)');
    const resumen=partes.join('. ')+'.'+(d.forzadoSoloAudio?' De esa fuente solo se trae el audio.':'');
    // La respuesta trae dispatch: ok|skipped|failed. En los dos últimos el
    // video queda en cola y la corrida de 30 min lo toma como respaldo.
    // Si viene d.motivo (el Worker explica el fallo), la nota y la tostada
    // muestran el motivo exacto en vez del texto genérico.
    const anotar=(nota)=>{for(const id of (d.ids||[])){notasDescarga.set(id,nota);quitarPendiente(id);}};
    // Historial (lote 2026-12-10): si el lote trae repetidos (videos ya
    // descargados antes y borrados de la lista), UN solo confirm() con
    // todos, todo o nada. Los nuevos del lote ya quedaron en cola y no
    // esperan la confirmación; solo los repetidos esperan. Si se confirma,
    // se reenvían solo las URLs repetidas con repetidoConfirmado:true y la
    // tostada es la del segundo envío; si se cancela, nada se añade.
    let avisadoRepetidos=false;
    if(d.repetidos&&d.repetidos.length){
      const uno=d.repetidos.length===1;
      const texto=uno
        ?'Ya descargaste este video antes: «'+(d.repetidos[0].titulo||'')+'»'+(d.repetidos[0].visto?' (ya lo viste)':'')+(d.repetidos[0].veces>1?' ('+d.repetidos[0].veces+' veces)':'')+(d.repetidos[0].ultimaVez&&hace(d.repetidos[0].ultimaVez)?' '+hace(d.repetidos[0].ultimaVez):'')+'. ¿Lo bajo de nuevo?'
        :'Ya descargaste estos '+d.repetidos.length+' videos antes:\\n'+d.repetidos.map((x)=>'• '+(x.titulo||('Video '+x.id))+(x.visto?' (ya lo viste)':'')).join('\\n')+'\\n¿Los bajo de nuevo?';
      if(confirm(texto)){
        const r2=await api('/api/cola','POST',{...datosCola,urls:d.repetidos.map((x)=>x.url),repetidoConfirmado:true});
        if(r2){
          const d2=await r2.json().catch(()=>({}));
          avisadoRepetidos=true;
          if(r2.ok){
            // Si aquí quedaba pendiente borrarlo, ya no: sin esto el video recién
            // añadido se borraba en el siguiente refresco.
            for(const id of (d2.ids||[])){notasDescarga.set(id,'Descarga disparada. El video se descargará en unos minutos.');quitarPendiente(id);}
            tostada(d2.agregadas===1?'1 video añadido de nuevo.':(d2.agregadas||0)+' videos añadidos de nuevo.');
          } else tostada(d2.error||'No se pudo añadir.','error');
        }
      } else {
        avisadoRepetidos=true;
        const campo=$('#url');
        campo.value=[campo.value,...d.repetidos.map((x)=>x.url)].filter(Boolean).join('\\n');
        pintarContadorLinks();
        tostada(uno?'1 video ya descargado antes: no se añadió.':d.repetidos.length+' videos ya descargados antes: no se añadieron.','error');
      }
    }
    if(d.dispatch==='vm'){anotar('En cola para la VM: se descargará en el próximo tick.');if(!avisadoRepetidos)tostada(resumen+' En cola para la VM.');}
    else if(d.guardadas!==undefined){if(!avisadoRepetidos)tostada(resumen);}
    else if(d.dispatch==='ok'){anotar('Descarga disparada. El video se descargará en unos minutos.');if(!avisadoRepetidos)tostada(resumen+' Descarga disparada.');}
    else if(d.dispatch==='skipped'){anotar('Se descargará en la próxima corrida (ya se disparó hace poco).');if(!avisadoRepetidos)tostada(resumen+' Se descargará en la próxima corrida.');}
    else if(d.motivo){anotar('No se pudo disparar: '+esc(d.motivo)+' Se descargará en la próxima corrida.');if(!avisadoRepetidos)tostada(resumen+' No se pudo disparar: '+esc(d.motivo),'error');}
    else if(d.agregadas){anotar(FALLO_DISPARO);if(!avisadoRepetidos)tostada(resumen+' '+FALLO_DISPARO,'error');}
    else if(!avisadoRepetidos){tostada(resumen,'error');}
  }
  cargar();
}
$('#renombrar-carpeta').addEventListener('click',renombrarCarpeta);
$('#eliminar-carpeta').addEventListener('click',eliminarCarpeta);
$('#historial').addEventListener('toggle',()=>{if($('#historial').open){cerrarTodasCarpetas();cargarHistorial();}});
$('#enlaces-global').addEventListener('toggle',()=>{if($('#enlaces-global').open){cerrarTodasCarpetas();cargarEnlacesGlobal();}});
$('#buscar-enlaces').addEventListener('input',pintarEnlacesGlobal);
$('#ideas-ig').addEventListener('toggle',()=>{if($('#ideas-ig').open){cerrarTodasCarpetas();cargarIdeasIg();}});
$('#buscar-ideas-ig').addEventListener('input',pintarIdeasIg);
$('#editar-categorias').addEventListener('click',async()=>{
  const texto=prompt('Categorías en orden, separadas por comas:',categoriasEnlaces.join(', '));
  if(texto===null)return;
  const categorias=texto.split(',').map((x)=>x.trim()).filter(Boolean);
  const r=await api('/api/enlaces/categorias','PUT',{categorias});
  if(!r)return;
  const d=await r.json().catch(()=>({}));
  if(!r.ok){tostada(d.error||'No se pudieron guardar las categorías.','error');return;}
  categoriasEnlaces=d.categorias;enlacesGlobales=d.enlaces||[];
  tostada('Categorías guardadas.');pintarEnlacesGlobal();
  if(viendo||escuchando)cargarEnlacesVideo(viendo||escuchando);
});
// URL por defecto para reintentar cuando la tarjeta no trae url guardada
// (entradas viejas): YouTube, Instagram, Facebook o Spotify según el
// origen (lote IG 2026-12-10, lote FB 2026-12-10, lote mejoras Spotify).
// La página no puede importar util.js, así que va aquí.
function urlPorDefecto(v){
  if(v.url)return v.url;
  const limpio=String(v.id||'').replace(/^(igs:|bc:|ig:|fb:|sp:|tt:|vm:|dm:|ar:|ted:|x:|rd:|tw:|sc:|ka:|co:|ex:|pl:|cu:)/,'');
  if(v.origen==='instagram')return 'https://www.instagram.com/reel/'+limpio+'/';
  if(v.origen==='facebook')return 'https://www.facebook.com/watch/?v='+limpio;
  if(v.origen==='spotify')return 'https://open.spotify.com/track/'+limpio;
  if(v.origen==='tiktok')return /^\\d+$/.test(limpio)?'https://www.tiktok.com/@_/video/'+limpio:'https://vm.tiktok.com/'+limpio+'/';
  if(v.origen==='vimeo')return 'https://vimeo.com/'+limpio;
  if(v.origen==='dailymotion')return 'https://www.dailymotion.com/video/'+limpio;
  if(v.origen==='archive')return 'https://archive.org/details/'+limpio;
  if(v.origen==='x')return 'https://x.com/i/status/'+limpio;
  if(v.origen==='reddit')return 'https://www.reddit.com/comments/'+limpio+'/';
  if(v.origen==='twitch')return /^\\d+$/.test(limpio)?'https://www.twitch.tv/videos/'+limpio:'https://clips.twitch.tv/'+limpio;
  if(v.origen==='curso')return v.url||'#';
  if(String(v.id||'').startsWith('pl:'))return 'https://www.youtube.com/playlist?list='+limpio;
  return 'https://www.youtube.com/watch?v='+v.id;
}
async function reintentar(v,boton){
  if(boton){boton.disabled=true;boton.textContent='…';}
  // Re-añadir por el alta normal: un video en error no duplica (POST
  // /api/cola lo vuelve a pendiente con intentos 0, conservando su
  // calidad y su carpeta). Entra a la cola estricta en orden, uno a la
  // vez, sin saltarse la fila ni arrancar una descarga en paralelo.
  // La url guardada manda; sin ella se reconstruye según el origen
  // (lote IG 2026-12-10): antes el fallback siempre era de YouTube.
  // Solo-audio (lote 2026-12-10): el reintento conserva el soloAudio.
  const r=await api('/api/cola','POST',{url:v.url||urlPorDefecto(v),calidad:v.calidad||'720p',carpeta:v.carpeta||'General',soloAudio:v.soloAudio===true});
  if(!r){if(boton){boton.disabled=false;boton.textContent='↻';}return;}
  const d=await r.json().catch(()=>({}));
  if(!r.ok){tostada(d.error||'No se pudo reintentar.','error');}
  else{tostada('De nuevo en cola: la VM lo descargará en el próximo tick.');}
  cargar();
}
async function descargarAhora(id,boton){
  if(boton){boton.disabled=true;boton.textContent='…';}
  const r=await api('/api/videos/'+id+'/descargar','POST');
  if(!r){if(boton){boton.disabled=false;boton.textContent='⬇';}return;}
  const d=await r.json().catch(()=>({}));
  if(!r.ok){tostada(d.error||'No se pudo encolar la descarga.','error');}
  else if(d.dispatch==='vm'){notasDescarga.set(id,'En cola para la VM: se descargará en el próximo tick.');tostada('En cola para la VM.');}
  else if(d.dispatch==='ok'){notasDescarga.set(id,'Descarga disparada. El video se descargará en unos minutos.');tostada('Descarga disparada.');}
  else if(d.dispatch==='skipped'){notasDescarga.set(id,'Se descargará en la próxima corrida (ya se disparó hace poco).');tostada('Se descargará en la próxima corrida.');}
  else if(d.motivo){notasDescarga.set(id,'No se pudo disparar: '+esc(d.motivo)+' Se descargará en la próxima corrida.');tostada('No se pudo disparar: '+esc(d.motivo),'error');}
  else{notasDescarga.set(id,FALLO_DISPARO);tostada(FALLO_DISPARO,'error');}
  cargar();
}
// H2 (carrera ve-guardar/ve-borrar, 2026-12-09): guardados en caché
// pendientes, por clave de caché (la URL de la parte). Si se pulsa Borrar
// antes de los 5 s, el guardado pendiente se cancela: sin esto el ve-guardar
// tardío re-metía el video en la caché del SW después de borrarlo, y el
// reintento posterior del DELETE no tocaba la caché (huérfano de hasta 4 GB,
// invisible).
const temporizadoresGuardado=new Map();
const guardadosCancelados=new Set();
// Programa el guardado en caché de una parte a los 5 s de verla (el mismo
// mecanismo de siempre, con la clave de la parte en vez del id).
function programarGuardado(v,parte){
  if(!navigator.serviceWorker)return;
  const clave=location.origin+urlParte(v,parte);
  // H2: un visionado nuevo rearma el guardado de esta parte (p. ej. se
  // volvió a añadir tras borrarlo): el borrado anterior ya no lo cancela.
  guardadosCancelados.delete(clave);
  navigator.serviceWorker.ready.then((reg)=>{
    // Si ya había un guardado pendiente para esta parte (doble Ver), el
    // viejo se cancela: solo queda el último.
    if(temporizadoresGuardado.has(clave))clearTimeout(temporizadoresGuardado.get(clave));
    // Si se pulsó Borrar mientras el SW no estaba listo, el guardado no
    // se programa: el borrado ya avisó con ve-borrar.
    if(guardadosCancelados.has(clave))return;
    const t=setTimeout(()=>{temporizadoresGuardado.delete(clave);try{if(reg.active)reg.active.postMessage({type:'ve-guardar',key:clave});}catch(e){}},5000);
    temporizadoresGuardado.set(clave,t);
  }).catch(()=>{});
}
// Guardado sin conexión del mp3 (lote audio 2026-12-10): igual que
// programarGuardado pero con la clave del audio (/video/<id>/audio).
function programarGuardadoAudio(v){
  if(!navigator.serviceWorker)return;
  const clave=location.origin+urlAudio(v);
  guardadosCancelados.delete(clave);
  navigator.serviceWorker.ready.then((reg)=>{
    if(temporizadoresGuardado.has(clave))clearTimeout(temporizadoresGuardado.get(clave));
    if(guardadosCancelados.has(clave))return;
    const t=setTimeout(()=>{temporizadoresGuardado.delete(clave);try{if(reg.active)reg.active.postMessage({type:'ve-guardar',key:clave});}catch(e){}},5000);
    temporizadoresGuardado.set(clave,t);
  }).catch(()=>{});
}
// Curso guardado (corrección 2026-12-12): se ve con el embed
// del origen dentro del reproductor; sin embed viable, el botón ↗ abre
// el enlace original. Nada se descarga.
function verExterno(v){
  const sec=mostrarReproductor();
  viendo=null;escuchando=null;enAudio=false;momentoViendo=null;momentoEscuchando=null;
  $('#rep-titulo').textContent=v.titulo||'Curso';
  const video=$('#video');video.pause();video.removeAttribute('src');video.load();video.style.display='none';
  const audioEl=$('#audio');audioEl.pause();audioEl.removeAttribute('src');audioEl.style.display='none';
  const emb=$('#embed'),origen=$('#rep-origen');
  if(v.embedUrl){emb.src=v.embedUrl;emb.style.display='block';}else{emb.removeAttribute('src');emb.style.display='none';}
  if(v.url){origen.href=v.url;origen.style.display='inline-flex';}else origen.style.display='none';
  const ms=$('#momentos');if(ms)ms.style.display='none';
  const ev=$('#enlaces-video');if(ev)ev.style.display='none';
  actualizarBotonSoloAudio();ocultarRepAviso();
  sec.scrollIntoView({behavior:'smooth',block:'start'});
  marcarVisto(v.id);
}
// Visor de historias IG (2026-12-14): las historias listas de la misma
// carpeta, en orden de llegada, con barras y anterior/siguiente; al
// terminar una pasa sola a la siguiente. El vídeo va en 9:16 (CSS).
function historiasDeCarpeta(v){return (actual||[]).filter((x)=>x.estado==='listo'&&!x.soloAudio&&String(x.id||'').startsWith('igs:')&&(x.carpeta||'General')===(v.carpeta||'General')).sort((a,b)=>String(a.fecha||'').localeCompare(String(b.fecha||'')));}
function pintarHistoria(v){
  const nav=$('#historia-nav'),video=$('#video');
  const esHistoria=!!v&&(v.historia===true||String(v.id||'').startsWith('igs:'));
  if(video)video.classList.toggle('historia',esHistoria);
  if(!nav)return;
  if(!esHistoria){nav.style.display='none';return;}
  const lista=historiasDeCarpeta(v);const i=lista.findIndex((x)=>x.id===v.id);
  nav.style.display='flex';
  $('#historia-barras').innerHTML=lista.map((x,j)=>'<i class="'+(j===i?'activa':'')+'"></i>').join('');
  const ant=$('#historia-ant'),sig=$('#historia-sig');
  ant.disabled=i<=0;sig.disabled=i<0||i>=lista.length-1;
  ant.onclick=()=>{if(i>0)ver(lista[i-1]);};
  sig.onclick=()=>{if(i>=0&&i<lista.length-1)ver(lista[i+1]);};
}
$('#video').addEventListener('ended',()=>{if(viendo&&(viendo.historia||String(viendo.id||'').startsWith('igs:'))){const lista=historiasDeCarpeta(viendo);const i=lista.findIndex((x)=>x.id===viendo.id);if(i>=0&&i<lista.length-1)ver(lista[i+1]);}});
async function ver(v,parte,desplazar){
  if(v.soloAudio)return; // un solo-audio no tiene video: se escucha con escucharAudio()
  const sec=mostrarReproductor();
  viendo=v;viendoParte=parte||1;escuchando=null;
  // Segundo plano / Momentos (lote mejoras): al abrir otro video se sale
  // del modo solo-audio y del momento que se estuviera viendo.
  enAudio=false;momentoViendo=null;momentoEscuchando=null;
  const mi=$('#mom-inicio'),mf=$('#mom-fin');if(mi)mi.value='';if(mf)mf.value='';
  $('#rep-titulo').textContent=tituloParte(v,viendoParte);
  const audioEl=$('#audio');audioEl.pause();audioEl.removeAttribute('src');audioEl.style.display='none';
  const emb=$('#embed');emb.removeAttribute('src');emb.style.display='none';$('#rep-origen').style.display='none';
  const video=$('#video');video.style.display='block';video.src=urlParte(v,viendoParte);video.load();pintarHistoria(v);
  aplicarSubtitulos(v,viendoParte);
  let sonando=false;
  try{await video.play();sonando=true;}catch(e){}
  // Historial (lote 2026-12-10): marcar visto UNA vez por sesión de
  // visionado, cuando el play realmente arranca (no al hacer clic en Ver:
  // el play puede fallar). Fire-and-forget: no bloquea el reproductor ni
  // muestra tostada; sin red queda en cola (PENDIENTES_VISTO).
  if(sonando)marcarVisto(v.id);
  if(desplazar!==false)sec.scrollIntoView({behavior:'smooth',block:'start'});
  // La caché interna se llena a los 5 s de ver la parte. Se espera a
  // serviceWorker.ready: si se pulsa Ver justo al cargar, el SW aún puede
  // estar instalándose y controller sería null en ese momento.
  programarGuardado(v,viendoParte);
  actualizarBotonSoloAudio();configurarMediaSession(tituloParte(v,viendoParte),v.id);
  cargarMomentos(v.id);
  cargarEnlacesVideo(v);
  cargar(); // repinta la tarjeta con «Parte N de M · P%»
}
$('#rep-cerrar').addEventListener('click',()=>{const emb=$('#embed');emb.removeAttribute('src');emb.style.display='none';$('#rep-origen').style.display='none';const video=$('#video');video.style.display='block';video.pause();video.removeAttribute('src');video.load();quitarSubtitulos();const audioEl=$('#audio');audioEl.pause();audioEl.removeAttribute('src');audioEl.load();viendo=null;viendoParte=1;escuchando=null;enAudio=false;momentoViendo=null;momentoEscuchando=null;const ms=$('#momentos');if(ms)ms.style.display='none';const ev=$('#enlaces-video');if(ev)ev.style.display='none';actualizarBotonSoloAudio();ocultarRepAviso();const rep=$('#reproductor');rep.style.display='none';rep.classList.remove('entrando');cargar();});
$('#rep-subtitulos').addEventListener('click',()=>{
  subtitulosPrendidos=!subtitulosPrendidos;
  try{localStorage.setItem(SUBTITULOS_PREF,subtitulosPrendidos?'si':'no');}catch(e){}
  pintarBotonSubtitulos();
  const video=$('#video');
  for(let i=0;i<video.textTracks.length;i++)video.textTracks[i].mode=subtitulosPrendidos?'showing':'hidden';
});
// Reproductor negro (arreglo MEDIA, 2026-12-11): si el vídeo (o el audio)
// no carga o la red va lenta, antes quedaba el reproductor negro sin
// mensaje ni salida. Ahora: error del elemento o carga que no llega a
// poder reproducir en REP_CARGA_MS → aviso visible con «Reintentar»
// (recarga la misma URL, así la copia en caché del SW sigue valiendo
// sin conexión, y conserva el tiempo). Al sonar, el aviso se apaga solo.
const REP_CARGA_MS=12000;
let repTemporizador=null;
function ocultarRepAviso(){
  if(repTemporizador){clearTimeout(repTemporizador);repTemporizador=null;}
  const a=$('#rep-aviso');if(a)a.style.display='none';
}
function mostrarRepAviso(texto){
  const a=$('#rep-aviso'),t=$('#rep-aviso-txt');
  if(!a||!t)return;
  t.textContent=texto;a.style.display='block';
}
function vigilarCargaRep(el){
  if(repTemporizador)clearTimeout(repTemporizador);
  repTemporizador=setTimeout(()=>{
    repTemporizador=null;
    if(!el.getAttribute('src')||el.ended)return;
    if(el.readyState<3)mostrarRepAviso('Está tardando en cargar. Revisa tu conexión o toca Reintentar.');
  },REP_CARGA_MS);
}
for(const idRep of ['#video','#audio']){
  const elRep=$(idRep);
  elRep.addEventListener('loadstart',()=>{if(elRep.getAttribute('src'))vigilarCargaRep(elRep);});
  elRep.addEventListener('waiting',()=>{if(elRep.getAttribute('src')&&!elRep.paused)vigilarCargaRep(elRep);});
  elRep.addEventListener('playing',ocultarRepAviso);
  elRep.addEventListener('canplay',ocultarRepAviso);
  elRep.addEventListener('emptied',ocultarRepAviso);
  elRep.addEventListener('error',()=>{
    if(!elRep.getAttribute('src'))return;
    if(repTemporizador){clearTimeout(repTemporizador);repTemporizador=null;}
    mostrarRepAviso('No se pudo cargar. Revisa tu conexión o toca Reintentar.');
  });
}
$('#rep-reintentar').addEventListener('click',async()=>{
  const video=$('#video'),audio=$('#audio');
  const el=video.style.display!=='none'&&video.getAttribute('src')?video:audio;
  if(!el.getAttribute('src'))return;
  const t=el.currentTime||0;
  ocultarRepAviso();
  el.load();
  if(t>0)el.addEventListener('loadedmetadata',()=>{try{el.currentTime=t;}catch(e){}},{once:true});
  vigilarCargaRep(el);
  try{await el.play();}catch(e){}
});
// Audio (lote 2026-12-10): escucha de un ítem solo-audio en el mismo
// reproductor, con el elemento <audio> en vez del <video>. Marca visto
// igual que ver() y programa el guardado sin conexión del mp3.
async function escucharAudio(v,desplazar){
  const sec=mostrarReproductor();
  escuchando=v;viendo=null;
  enAudio=false;momentoViendo=null;momentoEscuchando=null;
  const ms=$('#momentos');if(ms)ms.style.display='none';
  $('#rep-titulo').textContent=v.titulo||('Audio '+v.id);
  const emb=$('#embed');emb.removeAttribute('src');emb.style.display='none';$('#rep-origen').style.display='none';
  const video=$('#video');video.pause();video.removeAttribute('src');video.style.display='none';quitarSubtitulos();
  pintarHistoria(null);const audio=$('#audio');audio.style.display='block';audio.src=urlAudio(v);audio.load();
  let sonando=false;
  try{await audio.play();sonando=true;}catch(e){}
  if(sonando)marcarVisto(v.id);
  if(desplazar!==false)sec.scrollIntoView({behavior:'smooth',block:'start'});
  programarGuardadoAudio(v);
  actualizarBotonSoloAudio();configurarMediaSession(v.titulo||('Audio '+v.id),v.id);
  cargarEnlacesVideo(v);
  cargar();
}
$('#audio').addEventListener('ended',()=>{
  if(!escuchando&&!momentoEscuchando&&!enAudio)return;
  tostada('Audio terminado.');
});
// --- Segundo plano (lote mejoras 2026-12-10, §5b) -------------------------
// Con el teléfono bloqueado no se puede VER vídeo: iOS pausa el <video>.
// Lo que sí sigue sonando es el audio: «Seguir solo con audio» pasa el
// sonido al <audio id="audio"> (el mismo del lote de audio) en el mismo
// tiempo, y la Media Session pone título + controles en la pantalla de
// bloqueo. «Volver al vídeo» hace el camino inverso, conservando el
// tiempo. No hay avance automático a la siguiente pista en segundo plano
// (iOS suspende el JS ~30 s después de que el audio se detiene): no se
// registran nexttrack/previoustrack.
let enAudio=false; // viendo un vídeo pero sonando por <audio>
let momentoViendo=null; // {videoId, rango, titulo} si el <video> muestra un momento
let momentoEscuchando=null; // idem para <audio>
function configurarMediaSession(titulo,videoId){
  try{
    // Sesión de reproducción (iOS Safari 16.4+): suena por encima del
    // interruptor de silencio. Se pone al primer gesto del usuario.
    if('audioSession' in navigator)navigator.audioSession.type='playback';
    if(!('mediaSession' in navigator))return;
    navigator.mediaSession.metadata=new MediaMetadata({title:String(titulo||'Videos para estudiar'),artist:'Videos para estudiar',artwork:[{src:'/miniatura/'+videoId,sizes:'512x512',type:'image/jpeg'}]});
    const el=(enAudio||escuchando||momentoEscuchando)?$('#audio'):$('#video');
    navigator.mediaSession.setActionHandler('play',()=>{el.play().catch(()=>{});});
    navigator.mediaSession.setActionHandler('pause',()=>{el.pause();});
    navigator.mediaSession.setActionHandler('seekto',(d)=>{if(d&&Number.isFinite(d.seekTime))el.currentTime=d.seekTime;});
    navigator.mediaSession.setActionHandler('seekbackward',(d)=>{el.currentTime=Math.max(0,el.currentTime-((d&&d.seekOffset)||15));});
    navigator.mediaSession.setActionHandler('seekforward',(d)=>{el.currentTime=Math.min(el.duration||el.currentTime,el.currentTime+((d&&d.seekOffset)||15));});
  }catch(e){}
}
function actualizarBotonSoloAudio(){
  const b=$('#rep-solo-audio');if(!b)return;
  if(!viendo||viendo.soloAudio||momentoViendo||momentoEscuchando){b.style.display='none';return;}
  if(enAudio){b.style.display='';b.disabled=false;b.title='';b.textContent='Volver al vídeo';return;}
  if(viendo.tieneAudio){b.style.display='';b.disabled=false;b.title='';b.textContent='Seguir solo con audio';}
  else if(viendo.audioSinAudio){b.style.display='none';}
  else{b.style.display='';b.disabled=true;b.title='El audio se está generando';b.textContent='Audio…';}
}
async function seguirSoloAudio(){
  if(!viendo||!viendo.tieneAudio)return;
  const video=$('#video'),audio=$('#audio');
  const t=video.currentTime||0;
  // Sin conexión y mp3 no guardado: avisar antes de cambiar (el <audio>
  // leería de la caché del SW con Range; si no está, no sonaría nada).
  if(!navigator.onLine){
    const g=await videosGuardados();
    if(!(g.get(viendo.id)||new Set()).has('audio')){tostada('Sin conexión: el audio no está guardado en este teléfono.','error');return;}
  }
  video.pause();
  audio.src=urlAudio(viendo);audio.load();
  audio.currentTime=t;
  video.style.display='none';audio.style.display='block';
  enAudio=true;actualizarBotonSoloAudio();
  configurarMediaSession(tituloParte(viendo,viendoParte),viendo.id);
  try{await audio.play();}catch(e){}
  programarGuardadoAudio(viendo);
}
async function volverAlVideo(){
  if(!viendo)return;
  const video=$('#video'),audio=$('#audio');
  const t=audio.currentTime||0;
  audio.pause();
  video.currentTime=t;
  audio.style.display='none';video.style.display='block';
  enAudio=false;actualizarBotonSoloAudio();
  configurarMediaSession(tituloParte(viendo,viendoParte),viendo.id);
  try{await video.play();}catch(e){}
}
$('#rep-solo-audio').addEventListener('click',()=>{if(enAudio)volverAlVideo();else seguirSoloAudio();});
// --- Momentos (lote mejoras 2026-12-10, §5d) ------------------------------
function parseTiempo(s){
  const t=String(s||'').trim();
  if(!t)return null;
  if(/^\\d+$/.test(t))return Number(t);
  const m=/^(\\d+):([0-5]?\\d)(?::([0-5]?\\d))?$/.exec(t);
  if(!m)return null;
  return Number(m[1])*60+Number(m[2])+(m[3]?Number(m[3]):0);
}
function urlMomento(videoId,rango){return '/momento/'+videoId+'/'+rango;}
function urlMomentoAudio(videoId,rango){return '/momento/'+videoId+'/'+rango+'/audio';}
function tituloMomento(m){return m.titulo||(fmt(m.inicioSeg)+'–'+fmt(m.finSeg));}
// Guardado sin conexión de un momento (misma mecánica que
// programarGuardado, con la clave completa): a los 5 s de verlo o
// escucharlo. El auto-cacheo (v1) NO guarda momentos solo.
function programarGuardadoClave(clave){
  if(!navigator.serviceWorker)return;
  guardadosCancelados.delete(clave);
  navigator.serviceWorker.ready.then((reg)=>{
    if(temporizadoresGuardado.has(clave))clearTimeout(temporizadoresGuardado.get(clave));
    if(guardadosCancelados.has(clave))return;
    const t=setTimeout(()=>{temporizadoresGuardado.delete(clave);try{if(reg.active)reg.active.postMessage({type:'ve-guardar',key:clave});}catch(e){}},5000);
    temporizadoresGuardado.set(clave,t);
  }).catch(()=>{});
}

// Enlaces promocionados (lote 2026-12-11): junto al video, cada sitio
// con su minuto (tocar salta a ese punto), su categoría corregible y
// marca «¿?» si la confianza es media. La vista global no duplica: una
// entrada por URL con sus videos, agrupada por categoría. Sin conexión
// se ve lo cacheado por el SW (datos, no video).
let enlacesVideoActual=null,categoriasEnlaces=['Curso','Herramienta','Tienda','Red social','Documentación','Otro'],enlacesGlobales=[];
function selectorCategoria(enlace,alCambiar){
  const sel=document.createElement('select');sel.title='Categoría';sel.setAttribute('aria-label','Categoría de '+enlace.dominio);
  for(const c of categoriasEnlaces){const o=document.createElement('option');o.value=c;o.textContent=c;sel.appendChild(o);}
  sel.value=enlace.categoria;
  sel.onchange=async()=>{
    sel.disabled=true;
    const r=await api('/api/enlaces/'+enlace.hash+'/categoria','PATCH',{categoria:sel.value});
    if(!r){sel.disabled=false;sel.value=enlace.categoria;return;}
    const d=await r.json().catch(()=>({}));
    if(!r.ok){tostada(d.error||'No se pudo cambiar la categoría.','error');sel.disabled=false;sel.value=enlace.categoria;return;}
    enlace.categoria=sel.value;sel.disabled=false;tostada('Categoría guardada.');
    if(alCambiar)alCambiar();
  };
  return sel;
}
function saltarAEnlace(minutoSeg){
  const v=viendo||escuchando;
  if(!v||minutoSeg==null)return;
  if(v.soloAudio||escuchando){const a=$('#audio');a.currentTime=minutoSeg;a.play().catch(()=>{});return;}
  const partes=partesDe(v);
  const parte=partes.find((x)=>minutoSeg>=(x.inicioSeg||0)&&minutoSeg<(x.inicioSeg||0)+(x.duracionSeg||Infinity))||partes[partes.length-1];
  const destino=Math.max(0,minutoSeg-(parte.inicioSeg||0));
  const video=$('#video');
  if(parte.n!==viendoParte){
    ver(v,parte.n,false).then(()=>{
      const poner=()=>{video.currentTime=destino;video.play().catch(()=>{});};
      if(video.readyState>=1)poner();else video.addEventListener('loadedmetadata',poner,{once:true});
    });
  }else{video.currentTime=destino;video.play().catch(()=>{});}
  $('#reproductor').scrollIntoView({behavior:'smooth',block:'start'});
}
async function cargarEnlacesVideo(v){
  const sec=$('#enlaces-video'),lista=$('#lista-enlaces-video');
  if(!sec||!lista)return;
  sec.style.display='block';lista.innerHTML='<p class="espera">Buscando enlaces…</p>';
  let d=null;
  try{const r=await fetch('/api/videos/'+v.id+'/enlaces');if(r.ok)d=await r.json();}catch(e){}
  if(!viendo&&!escuchando)return;
  if((viendo||escuchando).id!==v.id)return;
  if(!d){lista.innerHTML='<p class="espera">Sin conexión: los enlaces de este video aún no están guardados.</p>';return;}
  categoriasEnlaces=d.categorias||categoriasEnlaces;
  enlacesVideoActual=d;
  pintarEnlacesVideo(v,d);
}
function pintarEnlacesVideo(v,d){
  const lista=$('#lista-enlaces-video');lista.innerHTML='';
  const enlaces=fusionarEnlacesCliente((d.enlaces||[]).map((e)=>({...e,aparicionesTotales:(e.apariciones||[]).length,videos:[]})));
  if(!enlaces.length){
    const p=document.createElement('p');p.className='espera';
    p.textContent=d.estado==='listo'||d.estado==='sin-enlaces'?'Sin enlaces':(d.estado==='error'?'No se pudieron buscar los enlaces.':'Buscando enlaces…');
    lista.appendChild(p);
    if(d.estado==='error'||d.estado==='sin-enlaces'||d.estado==='listo'){
      const b=document.createElement('button');b.type='button';b.className='sec';b.textContent=d.estado==='error'?'Reintentar':'Buscar de nuevo';
      b.onclick=async()=>{b.disabled=true;const r=await api('/api/videos/'+v.id+'/enlaces','POST');if(r&&r.ok){tostada('Se buscarán en el próximo tick de la VM.');cargarEnlacesVideo(v);}else b.disabled=false;};
      lista.appendChild(b);
    }
    return;
  }
  for(const e of enlaces){
    const fila=document.createElement('div');fila.className='enlace';
    const a=document.createElement('a');a.href=e.url;a.target='_blank';a.rel='noopener noreferrer';
    a.innerHTML='<span class="dom">'+esc(e.dominio)+'</span>'+(e.confianza==='media'?' ¿?':'');
    a.title=e.url;
    fila.appendChild(a);
    fila.appendChild(selectorCategoria(e,null));
    const aps=e.apariciones||[];
    const conMinuto=aps.filter((x)=>x.minutoSeg!=null);
    if(conMinuto.length){
      const b=document.createElement('button');b.type='button';b.className='sec';
      b.textContent=fmt(conMinuto[0].minutoSeg)+(aps.length>1?' ×'+aps.length:'');
      b.title='Saltar al minuto donde aparece';
      b.onclick=()=>saltarAEnlace(conMinuto[0].minutoSeg);
      fila.appendChild(b);
      if(aps.length>1){
        const det=document.createElement('div');det.className='apariciones';det.style.display='none';
        for(const ap of aps){
          if(ap.minutoSeg==null){const sp=document.createElement('span');sp.textContent=ap.fuente;det.appendChild(sp);continue;}
          const bb=document.createElement('button');bb.type='button';bb.className='sec';
          bb.textContent=fmt(ap.minutoSeg)+' · '+ap.fuente;
          bb.onclick=()=>saltarAEnlace(ap.minutoSeg);
          det.appendChild(bb);
        }
        b.addEventListener('click',()=>{det.style.display=det.style.display==='none'?'flex':'none';});
        fila.appendChild(det);
      }
    }else{
      const sp=document.createElement('span');sp.className='meta';sp.textContent='en la descripción';fila.appendChild(sp);
    }
    lista.appendChild(fila);
  }
}
async function cargarEnlacesGlobal(){
  const lista=$('#lista-enlaces-global');if(!lista)return;
  let d=null;
  try{const r=await fetch('/api/enlaces');if(r.ok)d=await r.json();}catch(e){}
  if(!d){lista.innerHTML='<p class="vacio">Sin conexión y sin enlaces guardados todavía.</p>';return;}
  categoriasEnlaces=d.categorias||categoriasEnlaces;
  enlacesGlobales=d.enlaces||[];
  pintarEnlacesGlobal();
}
function sitioCliente(dominio){const p=String(dominio||'').toLowerCase().split('.');while(p.length>2&&['www','m','mobile','es','en','pt','fr','de','it','ja','ko','zh','mx','ar','co','cl','pe','ve','uy','py','bo','ec','gt','cr','pa','do','pr'].includes(p[0]))p.shift();return p.join('.');}
function fusionarEnlacesCliente(lista){const por=new Map();for(const e of lista||[]){const sitio=sitioCliente(e.dominio);if(!sitio)continue;let g=por.get(sitio);if(!g){g={...e,dominio:sitio,urls:[],videos:[],apariciones:[],aparicionesTotales:0};por.set(sitio,g);}for(const u of [e.url,...(e.urls||[])])if(u&&!g.urls.includes(u))g.urls.push(u);g.aparicionesTotales+=Number(e.aparicionesTotales)||0;for(const ap of e.apariciones||[])g.apariciones.push(ap);if(e.categoriaManual){g.categoria=e.categoria;g.categoriaManual=true;}const vistos=new Set(g.videos.map((v)=>v.id));for(const v of e.videos||[])if(v&&v.id&&!vistos.has(v.id)){g.videos.push(v);vistos.add(v.id);}}return [...por.values()];}
function pintarEnlacesGlobal(){
  const lista=$('#lista-enlaces-global');if(!lista)return;
  const q=($('#buscar-enlaces')||{}).value?$('#buscar-enlaces').value.trim().toLowerCase():'';
  lista.innerHTML='';
  const visibles=fusionarEnlacesCliente(enlacesGlobales).filter((e)=>!q||e.url.toLowerCase().includes(q)||e.dominio.toLowerCase().includes(q)||(e.urls||[]).some((u)=>u.toLowerCase().includes(q)));
  if(!visibles.length){lista.innerHTML='<p class="vacio">'+(enlacesGlobales.length?'Ningún enlace coincide.':'Todavía no hay enlaces: se buscan solos al terminar cada video.')+'</p>';return;}
  for(const cat of categoriasEnlaces){
    const grupo=visibles.filter((e)=>e.categoria===cat);
    if(!grupo.length)continue;
    const h=document.createElement('h3');h.textContent=cat+' ('+grupo.length+')';lista.appendChild(h);
    for(const e of grupo){
      const fila=document.createElement('div');fila.className='enlace';
      const a=document.createElement('a');a.href=e.url;a.target='_blank';a.rel='noopener noreferrer';
      a.innerHTML='<span class="dom">'+esc(e.dominio)+'</span>'+(e.confianza==='media'?' ¿?':'');
      a.title=e.url;fila.appendChild(a);
      fila.appendChild(selectorCategoria(e,cargarEnlacesGlobal));
      const meta=document.createElement('span');meta.className='meta';
      meta.textContent='×'+(e.aparicionesTotales||1)+((e.urls||[]).length>1?' · '+e.urls.length+' rutas':'');meta.title=(e.urls||[e.url]).join('\\n');
      fila.appendChild(meta);
      const borrar=document.createElement('button');borrar.type='button';borrar.className='sec';borrar.textContent='🗑';borrar.title='Borrar (no volverá a aparecer)';
      borrar.onclick=async()=>{
        if(!confirm('¿Borrar '+e.dominio+' de la lista? No volverá a aparecer aunque se re-extraiga el video.'))return;
        const r=await api('/api/enlaces/'+e.hash,'DELETE');
        if(!r)return;
        const d=await r.json().catch(()=>({}));
        if(!r.ok){tostada(d.error||'No se pudo borrar.','error');return;}
        tostada('Enlace borrado.');cargarEnlacesGlobal();
        if(viendo||escuchando)cargarEnlacesVideo(viendo||escuchando);
      };
      fila.appendChild(borrar);
      const vids=document.createElement('div');vids.className='videos-enlace';
      vids.appendChild(document.createTextNode('En '+(e.videos||[]).length+' video(s): '));
      for(const vid of e.videos||[]){
        const b=document.createElement('button');b.type='button';b.className='sec';b.textContent=vid.titulo;
        b.onclick=()=>{const v=(actual||[]).find((x)=>x.id===vid.id);if(v){if(v.soloAudio)escucharAudio(v);else ver(v,1);}else tostada('Ese video ya no está en la lista.','error');};
        vids.appendChild(b);
      }
      fila.appendChild(vids);
      lista.appendChild(fila);
    }
  }
}
// Ideas IG (2026-12-14): cuentas públicas de Instagram de las que ya
// hay enlaces guardados, para consultarlas y volver a ellas. Se deriva
// en la página, sin endpoint nuevo: (a) videos de /api/lista de
// Instagram con autor/uploader (cuando el descargador lo mande en
// /listo) o con url instagram.com/<usuario>/…; (b) enlaces de
// /api/enlaces a instagram.com/<usuario>; (c) semilla código→usuario
// de los 2 reels que hoy están pendientes sin autor en la lista
// (autores públicos verificados), para que la lista real se vea ya.
// Solo cuentas que ya están en los enlaces guardados: nada de
// seguidores ni de cuentas privadas. Sin conexión no se rompe: la
// lista ya viene de la precarga/caché (actual) y /api/enlaces lo
// cachea el SW; si un fetch falla se pinta lo que haya.
let ideasIg=[],ideasIgFallo=false;
const IDEAS_IG_SEMILLA={
  Dg4pTUNTSR7:{usuario:'_code_and_chill_',nombre:'Code & Chill',ejemploTitulo:'Liquid login form animation'},
  Dg7MFY0BH7i:{usuario:'gtmedia.intl',nombre:'GTMEDIA',ejemploTitulo:'One button, five ways out.'}
};
const IG_RESERVADOS=new Set(['reel','reels','p','tv','stories','explore','accounts','direct','about','developer','legal','privacy','terms','challenge','igtv','live','music','audio','notes','threads']);
function usuarioIgValido(u){
  u=String(u||'').trim().replace(/^@+/,'');
  if(!/^[A-Za-z0-9._]{1,30}$/.test(u))return null;
  if(IG_RESERVADOS.has(u.toLowerCase()))return null;
  if(u[0]==='.'||u[u.length-1]==='.')return null;
  return u;
}
function partesUrlIg(url){
  try{
    const u=new URL(String(url||''));
    if(!/(^|\\.)instagram\\.com$/i.test(u.hostname))return null;
    return u.pathname.split('/').filter(Boolean).map((x)=>{try{return decodeURIComponent(x);}catch(e){return x;}});
  }catch(e){return null;}
}
function usuarioDesdeUrlIg(url){
  const p=partesUrlIg(url);
  return p&&p.length?usuarioIgValido(p[0]):null;
}
function codigoDesdeUrlIg(url){
  const p=partesUrlIg(url);
  if(!p)return null;
  const i=p.findIndex((x)=>['reel','reels','p','tv'].includes(x.toLowerCase()));
  return i>=0&&p[i+1]?p[i+1]:null;
}
function usuarioDesdeAutor(v){
  for(const campo of ['autorUsuario','uploader_id','uploaderId','username','usuario','autor','uploader','canal','channel']){
    const valor=v[campo];
    if(typeof valor!=='string'||!valor.trim())continue;
    const deUrl=usuarioDesdeUrlIg(valor);
    if(deUrl)return deUrl;
    const valido=usuarioIgValido(valor);
    if(valido)return valido;
  }
  return null;
}
function nombreDesdeAutor(v,usuario){
  for(const campo of ['nombreAutor','autorNombre','nombreCanal','channelName','autor','uploader','canal','channel']){
    const valor=v[campo];
    if(typeof valor!=='string')continue;
    const nombre=valor.trim().slice(0,80);
    if(!nombre||partesUrlIg(nombre))continue;
    if(nombre.replace(/^@+/,'').toLowerCase()===String(usuario||'').toLowerCase())continue;
    if(usuarioIgValido(nombre))continue;
    return nombre;
  }
  return '';
}
function derivarIdeasIg(videos,enlaces){
  const porUsuario=new Map();
  const agregar=(usuario,nombre,url,titulo)=>{
    usuario=usuarioIgValido(usuario);
    if(!usuario)return;
    const clave=usuario.toLowerCase();
    let entrada=porUsuario.get(clave);
    if(!entrada){entrada={usuario:usuario,nombre:'',enlaces:new Set(),ejemplos:[]};porUsuario.set(clave,entrada);}
    if(nombre&&!entrada.nombre)entrada.nombre=String(nombre).slice(0,80);
    let limpia=String(url||'').trim();
    while(limpia.endsWith('/'))limpia=limpia.slice(0,-1);
    if(limpia&&!entrada.enlaces.has(limpia)){
      entrada.enlaces.add(limpia);
      entrada.ejemplos.push({url:limpia,titulo:String(titulo||'').trim().slice(0,120)});
    }
  };
  for(const v of videos||[]){
    if(!v)continue;
    const esIg=v.origen==='instagram'||String(v.id||'').startsWith('ig:')||Boolean(partesUrlIg(v.url));
    if(!esIg)continue;
    const url=v.url||urlPorDefecto(v);
    const codigo=String(v.id||'').startsWith('ig:')?String(v.id).slice(3):codigoDesdeUrlIg(url);
    const semilla=codigo?IDEAS_IG_SEMILLA[codigo]:null;
    const usuario=usuarioDesdeUrlIg(url)||usuarioDesdeAutor(v)||(semilla?semilla.usuario:null);
    if(!usuario)continue;
    const tituloGenerico=!v.titulo||v.titulo===('Video '+v.id)||String(v.titulo).startsWith('Video ig:');
    agregar(usuario,nombreDesdeAutor(v,usuario)||(semilla?semilla.nombre:''),url,tituloGenerico?(semilla?semilla.ejemploTitulo:''):v.titulo);
  }
  for(const e of enlaces||[]){
    // La global fusiona por sitio: las rutas viven en e.urls.
    for(const urlEnlace of [...new Set([e&&e.url,...((e&&e.urls)||[])])]){
      if(!urlEnlace||!partesUrlIg(urlEnlace))continue;
      const codigo=codigoDesdeUrlIg(urlEnlace);
      const semilla=codigo?IDEAS_IG_SEMILLA[codigo]:null;
      const usuario=usuarioDesdeUrlIg(urlEnlace)||(semilla?semilla.usuario:null);
      if(!usuario)continue;
      agregar(usuario,semilla?semilla.nombre:'',urlEnlace,semilla?semilla.ejemploTitulo:'');
    }
  }
  return [...porUsuario.values()]
    .map((x)=>({usuario:x.usuario,nombre:x.nombre,conteo:x.enlaces.size,ejemplos:x.ejemplos}))
    .sort((a,b)=>b.conteo-a.conteo||a.usuario.toLowerCase().localeCompare(b.usuario.toLowerCase()));
}
async function cargarIdeasIg(){
  const lista=$('#lista-ideas-ig');
  if(!lista)return;
  // Pintado inmediato con lo ya cargado (precarga sin conexión incluida);
  // luego se refresca /api/enlaces (y /api/lista solo si aún no cargó).
  if(actual){ideasIg=derivarIdeasIg(actual,enlacesGlobales);pintarIdeasIg();}
  let videos=actual,fallo=false;
  try{
    const r=await fetch('/api/enlaces');
    if(r.ok){
      const d=await r.json();
      categoriasEnlaces=d.categorias||categoriasEnlaces;
      enlacesGlobales=d.enlaces||[];
    }else fallo=true;
  }catch(e){fallo=true;}
  if(!videos){
    try{
      const r=await fetch('/api/lista');
      if(r.ok){const d=await r.json();videos=Array.isArray(d.videos)?d.videos:null;}
      else fallo=true;
    }catch(e){fallo=true;}
  }
  ideasIgFallo=fallo&&!videos&&!(enlacesGlobales&&enlacesGlobales.length);
  ideasIg=derivarIdeasIg(videos||[],enlacesGlobales);
  pintarIdeasIg();
}
function pintarIdeasIg(){
  const lista=$('#lista-ideas-ig');
  if(!lista)return;
  const campo=$('#buscar-ideas-ig');
  const q=campo?campo.value.trim().toLowerCase().replace(/^@+/,''):'';
  lista.innerHTML='';
  const visibles=ideasIg.filter((x)=>!q
    ||x.usuario.toLowerCase().includes(q)
    ||x.nombre.toLowerCase().includes(q)
    ||x.ejemplos.some((e)=>e.titulo.toLowerCase().includes(q)||e.url.toLowerCase().includes(q)));
  if(!visibles.length){
    const p=document.createElement('p');
    p.className='vacio';
    p.textContent=ideasIg.length?'Ninguna cuenta coincide.'
      :ideasIgFallo?'Sin conexión y sin cuentas guardadas todavía.'
      :'Todavía no hay cuentas de Instagram en tus enlaces guardados.';
    lista.appendChild(p);
    return;
  }
  for(const idea of visibles){
    const fila=document.createElement('div');
    fila.className='idea-ig';
    const cuerpo=document.createElement('div');
    cuerpo.className='idea-cuerpo';
    const perfil=document.createElement('a');
    perfil.className='idea-usuario';
    perfil.href='https://www.instagram.com/'+idea.usuario+'/';
    perfil.target='_blank';
    perfil.rel='noopener noreferrer';
    perfil.textContent='@'+idea.usuario;
    cuerpo.appendChild(perfil);
    if(idea.nombre){
      const nombre=document.createElement('div');
      nombre.className='idea-nombre';
      nombre.textContent=idea.nombre;
      cuerpo.appendChild(nombre);
    }
    const urlPerfil='https://www.instagram.com/'+idea.usuario;
    for(const ejemplo of idea.ejemplos.slice(0,3)){
      if(ejemplo.url===urlPerfil)continue;
      const a=document.createElement('a');
      a.className='idea-ejemplo';
      a.href=ejemplo.url;
      a.target='_blank';
      a.rel='noopener noreferrer';
      a.textContent='Ejemplo: '+(ejemplo.titulo||(ejemplo.url.includes('/reel/')?'Ver reel':'Ver enlace'));
      cuerpo.appendChild(a);
    }
    fila.appendChild(cuerpo);
    const conteo=document.createElement('span');
    conteo.className='idea-conteo';
    conteo.textContent=idea.conteo+(idea.conteo===1?' enlace':' enlaces');
    fila.appendChild(conteo);
    lista.appendChild(fila);
  }
}
async function cargarMomentos(videoId){
  const sec=$('#momentos'),lista=$('#lista-momentos');
  if(!sec||!lista)return;
  if(!videoId){sec.style.display='none';return;}
  sec.style.display='block';
  // Valores por defecto (solo si están vacíos, para no borrar lo que el
  // usuario está escribiendo en el refresco): inicio = tiempo actual del
  // reproductor, fin = inicio + 30 s, ajustados a la duración.
  const video=$('#video');
  const dur=viendo&&viendo.duracionSeg?viendo.duracionSeg:(video.duration||0);
  const ini=Math.floor(video.currentTime||0);
  const fin=dur?Math.min(dur,ini+30):ini+30;
  if(!$('#mom-inicio').value)$('#mom-inicio').value=fmt(ini);
  if(!$('#mom-fin').value)$('#mom-fin').value=fmt(fin);
  let d=null;
  try{const r=await fetch('/api/videos/'+videoId+'/momentos');d=await r.json();}catch(e){}
  const momentos=(d&&d.momentos)||[];
  lista.innerHTML='';
  if(!momentos.length){lista.innerHTML='<p class="vacio">Sin momentos todavía.</p>';return;}
  for(const m of momentos){
    const fila=document.createElement('div');fila.className='momento';
    const t=document.createElement('span');t.className='mom-titulo';t.textContent=tituloMomento(m);
    const meta=document.createElement('span');meta.className='meta';meta.textContent=fmt(m.duracionSeg||(m.finSeg-m.inicioSeg))+(m.estado==='pendiente'?' · Preparando…':m.estado==='error'?' · Error'+(m.motivo?': '+m.motivo:''):'');
    fila.appendChild(t);fila.appendChild(meta);
    if(m.estado==='listo'){
      const bv=document.createElement('button');bv.textContent='▶';bv.title='Ver';bv.setAttribute('aria-label','Ver');bv.onclick=()=>verMomento(videoId,m);fila.appendChild(bv);
      // El botón «Audio» de un momento es ESCUCHAR dentro de la app, SIN
      // descarga (decisión 2026-12-10 19:08): es un <button>, no
      // un enlace de descarga como el «Audio» del vídeo.
      if(m.tamanoAudio){const ba=document.createElement('button');ba.className='sec';ba.textContent='🎧';ba.title='Escuchar';ba.setAttribute('aria-label','Escuchar');ba.onclick=()=>escucharMomento(videoId,m);fila.appendChild(ba);}
    }
    if(m.estado==='error'){
      const br=document.createElement('button');br.className='sec';br.textContent='↻';br.title='Reintentar';br.setAttribute('aria-label','Reintentar');br.onclick=()=>reintentarMomento(videoId,m);fila.appendChild(br);
    }
    const bb=document.createElement('button');bb.className='sec';bb.textContent='🗑';bb.title='Borrar';bb.setAttribute('aria-label','Borrar');bb.onclick=()=>borrarMomento(videoId,m);fila.appendChild(bb);
    lista.appendChild(fila);
  }
}
async function guardarMomento(){
  if(!viendo)return;
  const ini=parseTiempo($('#mom-inicio').value),fin=parseTiempo($('#mom-fin').value);
  if(ini===null||fin===null){tostada('Pon el inicio y el fin del momento (m:ss).','error');return;}
  const titulo=$('#mom-titulo').value.trim();
  const r=await api('/api/videos/'+viendo.id+'/momentos','POST',{inicioSeg:ini,finSeg:fin,...(titulo?{titulo}:{})});
  if(!r)return;
  const d=await r.json().catch(()=>({}));
  if(!r.ok){tostada(d.error||'No se pudo guardar el momento.','error');return;}
  $('#mom-inicio').value='';$('#mom-fin').value='';$('#mom-titulo').value='';
  tostada('Momento guardado. Se prepara en unos minutos.');
  cargarMomentos(viendo.id);
}
$('#mom-guardar').addEventListener('click',guardarMomento);
// --- Guardar voz (2026-12-11) --------------------------------------------
// Botón 🎙 en la tarjeta (solo listo con audio): panel inline con
// inicio/fin, nombre y la confirmación de consentimiento de un toque.
// La muestra aparece en Voces de tu biblioteca en unos minutos.
function tiempoActualDe(v){
  if(escuchando&&escuchando.id===v.id)return Math.floor($('#audio').currentTime||0);
  if(viendo&&viendo.id===v.id){
    if(enAudio)return Math.floor($('#audio').currentTime||0);
    const parte=partesDe(v).find((p)=>p.n===viendoParte);
    return Math.floor((parte?Number(parte.inicioSeg)||0:0)+($('#video').currentTime||0));
  }
  return 0;
}
function alternarPanelVoz(v, tarjeta){
  if(panelVoz&&panelVoz.videoId===v.id){panelVoz=null;const p=tarjeta.querySelector('.panel-voz');if(p)p.remove();return;}
  const dur=Number(v.duracionSeg)||0;
  let ini=tiempoActualDe(v);
  let fin=ini+30;
  if(dur>0&&fin>dur){fin=dur;ini=Math.max(0,fin-30);}
  panelVoz={videoId:v.id,inicio:fmt(ini),fin:fmt(fin),nombre:((v.titulo||('Video '+v.id))+' · '+fmt(ini)).slice(0,120),consentimiento:''};
  for(const p of document.querySelectorAll('.panel-voz'))p.remove();
  tarjeta.querySelector('.cuerpo').appendChild(crearPanelVoz(v));
}
function crearPanelVoz(v){
  const panel=document.createElement('div');panel.className='panel-voz';
  const fila=document.createElement('div');fila.className='fila-voz';
  const mkTiempo=(etiqueta,clave)=>{
    const lab=document.createElement('label');lab.textContent=etiqueta;
    const inp=document.createElement('input');inp.className='tiempo';inp.inputMode='numeric';inp.autocomplete='off';inp.value=panelVoz[clave];
    inp.setAttribute('aria-label',etiqueta+' de la voz');
    inp.addEventListener('input',()=>{if(panelVoz&&panelVoz.videoId===v.id)panelVoz[clave]=inp.value;});
    fila.appendChild(lab);fila.appendChild(inp);return inp;
  };
  const inpIni=mkTiempo('Inicio','inicio');
  const inpFin=mkTiempo('Fin','fin');
  const inpNombre=document.createElement('input');inpNombre.className='nombre-voz';inpNombre.placeholder='Nombre de la voz';inpNombre.autocomplete='off';inpNombre.value=panelVoz.nombre;
  inpNombre.setAttribute('aria-label','Nombre de la voz');
  inpNombre.addEventListener('input',()=>{if(panelVoz&&panelVoz.videoId===v.id)panelVoz.nombre=inpNombre.value;});
  fila.appendChild(inpNombre);
  panel.appendChild(fila);
  const consent=document.createElement('div');consent.className='consent-voz';
  for(const [valor,etiqueta] of [['propia','Es mi voz'],['permiso','Tengo permiso de quien habla']]){
    const lab=document.createElement('label');
    const radio=document.createElement('input');radio.type='radio';radio.name='voz-consent-'+v.id;radio.value=valor;
    radio.checked=panelVoz.consentimiento===valor;
    radio.addEventListener('change',()=>{if(panelVoz&&panelVoz.videoId===v.id)panelVoz.consentimiento=valor;});
    lab.appendChild(radio);lab.appendChild(document.createTextNode(etiqueta));
    consent.appendChild(lab);
  }
  const notaConsent=document.createElement('div');notaConsent.className='nota-consent-voz';
  notaConsent.textContent='Al guardar confirmas que podemos guardar esta muestra y clonarla para narrar texto nuevo en tu biblioteca.';
  consent.appendChild(notaConsent);
  panel.appendChild(consent);
  const guardar=document.createElement('button');guardar.className='sec';guardar.type='button';guardar.textContent='Guardar voz';
  guardar.onclick=async()=>{
    const ini=parseTiempo(inpIni.value),fin=parseTiempo(inpFin.value);
    if(ini===null||fin===null){tostada('Pon el inicio y el fin de la voz (m:ss).','error');return;}
    if(fin-ini<5){tostada('La voz debe durar al menos 5 segundos.','error');return;}
    if(fin-ini>120){tostada('La voz puede durar como máximo 2 minutos.','error');return;}
    const nombre=inpNombre.value.trim();
    if(!nombre){tostada('Ponle un nombre a la voz.','error');return;}
    const elegido=panel.querySelector('input[type="radio"]:checked');
    if(!elegido){tostada('Confirma: ¿es tu voz o tienes permiso de quien habla?','error');return;}
    guardar.disabled=true;
    const r=await api('/api/videos/'+v.id+'/voces','POST',{inicioSeg:ini,finSeg:fin,nombre,consentimiento:{titular:elegido.value}});
    guardar.disabled=false;
    if(!r)return;
    const d=await r.json().catch(()=>({}));
    if(!r.ok){tostada(d.error||'No se pudo guardar la voz.','error');return;}
    panelVoz=null;panel.remove();
    tostada('Voz guardada. Se prepara en unos minutos y aparecerá en Voces.');
  };
  panel.appendChild(guardar);
  return panel;
}
async function verMomento(videoId,m){
  const v=(actual||[]).find((x)=>x.id===videoId)||viendo;
  const sec=mostrarReproductor();
  if(v)viendo=v;
  viendoParte=1;escuchando=null;enAudio=false;
  momentoViendo={videoId,rango:m.rango,titulo:m.titulo};
  momentoEscuchando=null;
  $('#rep-titulo').textContent=tituloMomento(m);
  const audioEl=$('#audio');audioEl.pause();audioEl.removeAttribute('src');audioEl.style.display='none';
  const video=$('#video');video.style.display='block';video.src=urlMomento(videoId,m.rango);video.load();quitarSubtitulos();
  let sonando=false;
  try{await video.play();sonando=true;}catch(e){}
  if(sonando)marcarVisto(videoId);
  sec.scrollIntoView({behavior:'smooth',block:'start'});
  programarGuardadoClave(location.origin+urlMomento(videoId,m.rango));
  actualizarBotonSoloAudio();
  cargar();
}
async function escucharMomento(videoId,m){
  const sec=mostrarReproductor();
  momentoEscuchando={videoId,rango:m.rango,titulo:m.titulo};
  momentoViendo=null;enAudio=false;
  $('#rep-titulo').textContent=tituloMomento(m);
  const video=$('#video');video.pause();video.removeAttribute('src');video.style.display='none';quitarSubtitulos();
  const audio=$('#audio');audio.style.display='block';audio.src=urlMomentoAudio(videoId,m.rango);audio.load();
  configurarMediaSession(tituloMomento(m),videoId);
  try{await audio.play();}catch(e){}
  sec.scrollIntoView({behavior:'smooth',block:'start'});
  programarGuardadoClave(location.origin+urlMomentoAudio(videoId,m.rango));
  actualizarBotonSoloAudio();
}
async function borrarMomento(videoId,m){
  if(!confirm('¿Borrar este momento?'))return;
  const r=await api('/api/videos/'+videoId+'/momentos/'+m.rango,'DELETE');
  if(!r)return;
  const d=await r.json().catch(()=>({}));
  if(!r.ok){tostada(d.error||'No se pudo borrar el momento.','error');return;}
  try{if('caches' in window){const c=await caches.open('videos-estudio-offline-v1');await c.delete(location.origin+urlMomento(videoId,m.rango));await c.delete(location.origin+urlMomentoAudio(videoId,m.rango));}}catch(e){}
  tostada('Momento borrado.');
  cargarMomentos(videoId);
}
async function reintentarMomento(videoId,m){
  // Reintentar = borrarlo y volverlo a crear en pendiente (no hay
  // endpoint de reintento propio: el crear con el mismo rango daría 409
  // mientras exista).
  const r=await api('/api/videos/'+videoId+'/momentos/'+m.rango,'DELETE');
  if(!r)return;
  const d=await r.json().catch(()=>({}));
  if(!r.ok){tostada(d.error||'No se pudo reintentar el momento.','error');return;}
  const r2=await api('/api/videos/'+videoId+'/momentos','POST',{inicioSeg:m.inicioSeg,finSeg:m.finSeg,...(m.titulo?{titulo:m.titulo}:{})});
  if(!r2)return;
  const d2=await r2.json().catch(()=>({}));
  if(!r2.ok){tostada(d2.error||'No se pudo reintentar el momento.','error');return;}
  tostada('Momento de nuevo en preparación.');
  cargarMomentos(videoId);
}
function avisarSWBorrar(clave){
  // Cancela un guardado en vuelo (R-1, 2º pase): si el SW sigue descargando
  // la parte a caché cuando se termina de ver o se borra, su cache.put tardío
  // la resucitaría como huérfana. El SW marca la clave y descarta el put.
  if(navigator.serviceWorker){
    navigator.serviceWorker.ready.then((reg)=>{
      try{if(reg.active)reg.active.postMessage({type:'ve-borrar',key:clave});}catch(e){}
    }).catch(()=>{});
  }
}
$('#video').addEventListener('ended',()=>{
  // Al terminar NO se borra nada: el video se queda en la lista y en la
  // caché para repasar, y el reproductor queda abierto. Solo se borra con
  // Borrar (DELETE /api/videos/:id). El visto ya se marcó al arrancar el
  // play (POST /api/historial/:id/visto en ver()); aquí solo se avisa.
  if(!viendo)return;
  // Un momento terminado no avanza a la siguiente parte: el clip es su
  // propio final (lote mejoras §5d).
  if(momentoViendo){momentoViendo=null;tostada('Momento terminado.');return;}
  const partes=partesDe(viendo);
  if(viendoParte<partes.length){
    // Avance automático a la siguiente parte (lote partes 2026-12-10):
    // verlo se siente continuo: mismo reproductor, siguiente parte, sin
    // tocar nada. El título y la tarjeta pasan a «Parte N+1 de M».
    ver(viendo,viendoParte+1,false);
    return;
  }
  tostada('Video terminado.');
});
$('#video').addEventListener('timeupdate',()=>{
  // Progreso por parte en la tarjeta («Parte 2 de 4 · 45%»): se actualiza
  // el texto sin re-renderizar la lista (cargar() lo repinta cada 30 s).
  if(!viendo)return;
  const el=document.querySelector('.tarjeta[data-id="'+viendo.id+'"] .parte-progreso');
  if(el)el.textContent=textoParteProgreso();
});
async function confirmarBorradoDeshacer(){
  if(!papeleraDeshacer)return;
  const id=papeleraDeshacer.id;clearTimeout(papeleraDeshacer.timer);papeleraDeshacer=null;
  await borrar(id,false);
  borradoPendienteDeshacer.delete(id);ultimaFirmaEstructural=null;cargar();
}
function borrarConDeshacer(v){
  // Deslizar a la izquierda ya no borra de inmediato: papelera temporal
  // de 7 s con Deshacer. Otro deslizado confirma el anterior al momento
  // (su tostada se reemplaza). El interruptor sigue apagado por defecto.
  if(papeleraDeshacer)confirmarBorradoDeshacer();
  borradoPendienteDeshacer.add(v.id);
  const timer=setTimeout(()=>{confirmarBorradoDeshacer();},7000);
  papeleraDeshacer={id:v.id,timer};
  tostada('Video eliminado.',null,{texto:'Deshacer',fn:()=>{
    if(papeleraDeshacer&&papeleraDeshacer.id===v.id){clearTimeout(papeleraDeshacer.timer);papeleraDeshacer=null;}
    borradoPendienteDeshacer.delete(v.id);ultimaFirmaEstructural=null;
    tostada('Borrado deshecho.');cargar();
  }});
  ultimaFirmaEstructural=null;cargar();
  return true;
}
async function borrar(id,confirmar){
  // confirmar=false solo desde la papelera temporal del deslizado, tras
  // vencer la ventana de Deshacer (o al deslizar otro). Devuelve
  // si el video salió de la lista, para que la tarjeta no se quede
  // fuera de pantalla si el borrado falló.
  if(confirmar!==false&&!confirm('¿Borrar este video? Se quita de la lista y del servidor.'))return false;
  const v=(actual||[]).find((x)=>x.id===id);
  // Claves de caché de este video: la de una sola parte y una por parte.
  const claves=new Set([location.origin+'/video/'+id]);
  if(v)for(const p of partesDe(v))claves.add(location.origin+urlParte(v,p.n));
  // Audio (lote 2026-12-10): también la copia en caché del mp3 (en un
  // solo-audio es la única copia; en uno normal va con el video).
  claves.add(location.origin+'/video/'+id+'/audio');
  // Subtítulos (lote 2026-12-11): también sus VTT en caché.
  claves.add(location.origin+'/video/'+id+'/subtitulos');
  if(v)for(const p of partesDe(v))claves.add(location.origin+urlSubtitulos(v,p.n));
  // Momentos (lote mejoras): sus claves en caché son
  // /momento/<id>/<rango> y /momento/<id>/<rango>/audio; se listan porque
  // el rango no se sabe aquí.
  try{if('caches' in window){const c=await caches.open('videos-estudio-offline-v1');const ks=await c.keys();for(const k of ks){if(k.url.startsWith(location.origin+'/momento/'+id+'/'))claves.add(k.url);}}}catch(e){}
  // H2: cancelar los guardados en caché pendientes de este video
  // (programados a los 5 s de verlo). Si el SW aún no estaba listo y el
  // guardado no se había programado, la marca en guardadosCancelados lo
  // impide cuando llegue el ready.
  for(const clave of claves){
    if(temporizadoresGuardado.has(clave)){clearTimeout(temporizadoresGuardado.get(clave));temporizadoresGuardado.delete(clave);}
    guardadosCancelados.add(clave);
  }
  let r=null;
  try{r=await api('/api/videos/'+id,'DELETE');}catch(e){r=null;}
  if(!r){
    // Sin red o sin llave: la copia en caché se borra igual y el borrado del
    // servidor queda en cola para reintentarlo solo (antes fallaba en silencio).
    encolarBorrado(id);
    try{if('caches' in window){const c=await caches.open('videos-estudio-offline-v1');for(const clave of claves)await c.delete(clave);await c.delete(location.origin+'/miniatura/'+id);}}catch(e){}
    for(const clave of claves)avisarSWBorrar(clave);
    tostada('Sin conexión o llave inválida: se borrará cuando se pueda.','error');
    cargar();return true;
  }
  if(!r.ok){
    if(r.status===404){quitarPendiente(id);tostada('Ese video ya estaba borrado.');cargar();return true;}
    const d=await r.json().catch(()=>({}));tostada(d.error||'No se pudo borrar.','error');return false;
  }
  try{if('caches' in window){const c=await caches.open('videos-estudio-offline-v1');for(const clave of claves)await c.delete(clave);await c.delete(location.origin+'/miniatura/'+id);}}catch(e){}
  for(const clave of claves)avisarSWBorrar(clave);
  tostada('Video borrado.');
  cargar();return true;
}
function avisoConexion(forzado){
  const a=$('#aviso');
  const sinConexion=forzado===true||navigator.onLine===false;
  if(sinConexion){a.textContent='Sin conexión: solo se pueden ver los videos marcados «Sin conexión».';a.className='sinconexion';a.style.display='block';}
  else{a.style.display='none';}
}
window.addEventListener('online',()=>{autoCacheFallos.clear();autoCache.sinEspacio=false;avisoConexion();cargar();});window.addEventListener('offline',()=>avisoConexion(true));avisoConexion();
if('serviceWorker' in navigator){
  // Actualización (2026-12-14): sin reg.update() el navegador solo revisa
  // el SW cada ~24 h y los cambios de UI no se veían. Se revisa al abrir,
  // al volver a la app y cada 5 min; updateViaCache:'none' evita que la
  // caché HTTP sirva un sw.js viejo. Al tomar el control el SW nuevo se
  // recarga una sola vez (no en la primera instalación, sin controlador
  // previo, para no recargar en bucle).
  const teniaControlador=Boolean(navigator.serviceWorker.controller);
  let recargandoPorSW=false;
  navigator.serviceWorker.addEventListener('controllerchange',()=>{
    if(!teniaControlador||recargandoPorSW)return;
    recargandoPorSW=true;location.reload();
  });
  navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).then((reg)=>{
    const revisar=()=>{reg.update().catch(()=>{});};
    revisar();
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)revisar();});
    setInterval(revisar,5*60*1000);
  }).catch(()=>{});
  navigator.serviceWorker.addEventListener('message',(e)=>{
    if(!e.data)return;
    if(e.data.type==='ve-guardado'){
      const fin=e.data.key?esperaGuardado.get(e.data.key):null;
      if(fin)fin(e.data.ok?true:(e.data.error==='pausado'?'pausado':false));
      if(e.data.ok&&!autoCache.activo)cargar();
    }
    // ve-sin-espacio (lote offline-auto): hoy el aviso se perdía (no había
    // listener). Tostada + parar el auto-cacheo; el video que se estaba
    // viendo sigue sonando por red.
    if(e.data.type==='ve-lista-nueva')cargar(true);
    if(e.data.type==='ve-sin-espacio'){
      autoCache.sinEspacio=true;
      tostada('Sin espacio en el dispositivo: se paró el guardado sin conexión.','error');
    }
  });
}
const precargada=leerCacheLista();
if(precargada)pintarLista(precargada);
cargar();
intervaloRefresco=setInterval(()=>cargar(true),30000);
// Diagnóstico de almacenamiento SOLO LECTURA (2026-12-16, autorizado por
// el dueño). No borra, no escribe caché/localStorage/IndexedDB, no pide
// red: el tamaño esperado sale de la lista ya cacheada. Sin botón de
// borrar; la limpieza es lote aparte. LIMPIEZA_DUPLICADOS_ACTIVA intacta.
function diagIdentidad(pathname) {
  let p = pathname;
  if (p.indexOf('/ve/') === 0) p = p.slice(3);
  if (p === '/api/lista') return 'lista';
  let m = /^\\/miniatura\\/([^/]+)$/.exec(p);
  if (m) return 'miniatura|' + diagId(m[1]);
  m = /^\\/momento\\/([^/]+)\\/([^/]+)(\\/audio)?$/.exec(p);
  if (m) return (m[3] ? 'momento-audio|' : 'momento|') + diagId(m[1]) + '|' + m[2];
  m = /^\\/video\\/([^/]+)(?:\\/parte\\/(\\d+)(\\/subtitulos)?|\\/audio|\\/subtitulos)?$/.exec(p);
  if (!m) return null;
  const id = diagId(m[1]);
  if (p.endsWith('/audio')) return 'audio|' + id;
  if (p.endsWith('/subtitulos')) return m[2] ? 'subtitulos-parte-' + Number(m[2]) + '|' + id : 'subtitulos|' + id;
  if (!m[2]) return 'video|' + id;
  return 'parte-' + Number(m[2]) + '|' + id;
}
function diagId(s) { try { return decodeURIComponent(s); } catch (e) { return s; } }
function diagTipoCache(nombre) {
  if (/offline/.test(nombre)) return 'offline';
  if (/media/.test(nombre)) return 'media';
  if (/shell|^biblioteca-/.test(nombre)) return 'shell';
  return 'otro';
}
function diagFmt(n) {
  if (n == null || !isFinite(n)) return 's/d';
  const mb = n / 1048576, gb = n / 1073741824;
  if (gb >= 0.1) return gb.toFixed(2) + ' GB (' + mb.toFixed(0) + ' MB)';
  if (mb >= 0.1) return mb.toFixed(1) + ' MB';
  return (n / 1024).toFixed(1) + ' KB';
}
function diagEsperados(videos) {
  const esp = new Map();
  for (const v of videos || []) {
    if (!v || !v.id) continue;
    if (v.soloAudio) { if (v.tamano) esp.set('audio|' + v.id, Number(v.tamano)); continue; }
    const partes = (Array.isArray(v.partes) && v.partes.length) ? v.partes : null;
    if (!partes) { if (v.tamano) esp.set('video|' + v.id, Number(v.tamano)); }
    else if (partes.length === 1) { const t = partes[0].tamano ?? v.tamano; if (t) esp.set('video|' + v.id, Number(t)); }
    else for (const p of partes) { const t = p.tamano ?? null; if (t) esp.set('parte-' + p.n + '|' + v.id, Number(t)); }
    if (v.tieneAudio && v.tamanoAudio) esp.set('audio|' + v.id, Number(v.tamanoAudio));
  }
  return esp;
}
async function diagAnalizar(app, alProgreso, cancelado) {
  const standalone = !!(window.matchMedia && matchMedia('(display-mode: standalone)').matches) || !!navigator.standalone;
  const manifiesto = {
    version: 1, app: app, origen: location.origin, standalone: standalone,
    contexto: app + (standalone ? ' instalada' : ' en Safari'),
    fecha: new Date().toISOString(), estimate: null, persistido: null,
    localStorage: { claves: 0, bytesAprox: 0 }, indexedDB: [], sw: null,
    caches: [], grupos: [], totales: {}, listaCacheada: false,
  };
  try { if (navigator.storage && navigator.storage.estimate) manifiesto.estimate = await navigator.storage.estimate(); } catch (e) {}
  try { if (navigator.storage && navigator.storage.persisted) manifiesto.persistido = await navigator.storage.persisted(); } catch (e) {}
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i); if (!k) continue;
      manifiesto.localStorage.claves++;
      manifiesto.localStorage.bytesAprox += (k.length + String(localStorage.getItem(k) || '').length) * 2;
    }
  } catch (e) {}
  try {
    if (window.indexedDB && indexedDB.databases) {
      const dbs = await indexedDB.databases();
      manifiesto.indexedDB = (dbs || []).map(function (d) { return { nombre: d.name, version: d.version }; });
    }
  } catch (e) {}
  try {
    if (navigator.serviceWorker) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) manifiesto.sw = { scope: reg.scope, activo: !!(reg.active), esperando: !!(reg.waiting) };
    }
  } catch (e) {}
  if (!('caches' in window)) { manifiesto.sinCacheStorage = true; return manifiesto; }
  const nombres = await caches.keys();
  // Primera pasada: claves y encabezados; lista cacheada para esperados.
  const crudas = [];
  let listaVideos = null;
  for (const nombre of nombres) {
    const cache = await caches.open(nombre);
    const reqs = await cache.keys();
    for (const req of reqs) {
      let u; try { u = new URL(req.url); } catch (e) { continue; }
      crudas.push({ cache: nombre, cacheObj: cache, req: req, url: req.url, pathname: u.pathname, search: u.search || '' });
    }
  }
  for (const c of crudas) {
    if (diagIdentidad(c.pathname) === 'lista' && !listaVideos) {
      try {
        const hit = await c.cacheObj.match(c.req);
        if (hit) { const j = await hit.clone().json(); listaVideos = Array.isArray(j) ? j : (j.videos || j.lista || null); }
      } catch (e) {}
    }
  }
  manifiesto.listaCacheada = !!listaVideos;
  const esperado = diagEsperados(listaVideos);
  const porCache = new Map(); const grupos = new Map();
  let hechas = 0;
  for (const c of crudas) {
    if (cancelado && cancelado()) { manifiesto.cancelado = true; break; }
    hechas++;
    if (alProgreso && (hechas % 25 === 0 || hechas === crudas.length)) alProgreso(hechas, crudas.length);
    const grupo = diagIdentidad(c.pathname) || ('otro|' + c.pathname);
    const esp = esperado.get(grupo) || 0;
    let bytes = null, fuente = 'sin-confirmar', largo = 0, tipo = '';
    try {
      const hit = await c.cacheObj.match(c.req);
      if (hit) {
        largo = Number(hit.headers.get('content-length') || 0);
        tipo = hit.headers.get('content-type') || '';
        // Encabezado basta si coincide con esperado o no hay esperado:
        // no se carga el archivo grande en memoria. Solo si falta o
        // contradice el esperado se mide el blob, de uno en uno.
        if (largo > 0 && (!esp || largo === esp)) { bytes = largo; fuente = 'encabezado'; }
        else { const b = await hit.blob(); bytes = b.size; fuente = 'blob'; }
      }
    } catch (e) { bytes = null; }
    const entrada = { cache: c.cache, url: c.pathname + c.search, grupo: grupo, bytes: bytes, fuente: fuente, contentLength: largo || null, esperado: esp || null, tipo: tipo || null };
    if (!porCache.has(c.cache)) porCache.set(c.cache, { nombre: c.cache, tipo: diagTipoCache(c.cache), archivos: 0, bytes: 0, sinConfirmar: 0 });
    const pc = porCache.get(c.cache); pc.archivos++;
    if (bytes == null) pc.sinConfirmar++; else pc.bytes += bytes;
    if (!grupos.has(grupo)) grupos.set(grupo, []);
    grupos.get(grupo).push(entrada);
  }
  manifiesto.caches = Array.from(porCache.values()).sort(function (a, b) { return b.bytes - a.bytes; });
  let enumerable = 0; for (const c of manifiesto.caches) enumerable += c.bytes;
  // Shell vigente: el de la caché shell con más bytes no prueba vigencia;
  // se marca antigua toda shell que no sea la única / la mayor se reporta
  // aparte y el resto como versión antigua recuperable temporal.
  const shells = manifiesto.caches.filter(function (c) { return c.tipo === 'shell'; });
  let shellVigente = null;
  if (shells.length) shellVigente = shells.slice().sort(function (a, b) { return b.bytes - a.bytes; })[0].nombre;
  let dupBytes = 0, incBytes = 0, temporalBytes = 0, dupGrupos = 0, incGrupos = 0, sinBuena = 0;
  const listaGrupos = [];
  for (const par of grupos) {
    const grupo = par[0], entradas = par[1];
    const esp = esperado.get(grupo) || 0;
    for (const e of entradas) {
      e.estado = (e.bytes == null) ? 'sin-confirmar'
        : e.bytes === 0 ? 'incompleta'
        : esp ? (e.bytes === esp ? 'completa' : e.bytes < esp ? 'incompleta' : 'mayor-que-esperado')
        : (e.contentLength && e.bytes !== e.contentLength) ? 'incompleta' : 'completa-sin-esperado';
    }
    const buenas = entradas.filter(function (e) { return e.estado === 'completa' || e.estado === 'completa-sin-esperado'; });
    const esMedia = /^(audio|video|parte-|miniatura|subtitulos|momento)/.test(grupo);
    let recuperable = 0;
    if (entradas.length > 1 && buenas.length && esMedia) {
      // Conservar una buena (la mayor buena); excedente recuperable solo
      // si queda copia buena. Mismo tamaño no prueba identidad: la
      // identidad es el grupo canónico, no el tamaño.
      const conservar = buenas.slice().sort(function (a, b) { return b.bytes - a.bytes; })[0];
      for (const e of entradas) if (e !== conservar && e.bytes) recuperable += e.bytes;
      dupBytes += recuperable; dupGrupos++;
    } else if (entradas.length > 1 && !buenas.length && esMedia) sinBuena++;
    const incompletas = entradas.filter(function (e) { return e.estado === 'incompleta'; });
    if (incompletas.length) {
      incGrupos++;
      if (buenas.length && entradas.length > 1) { /* ya contado en duplicados */ }
      else if (buenas.length) for (const e of incompletas) incBytes += e.bytes || 0;
    }
    if (entradas.length > 1 || incompletas.length) {
      listaGrupos.push({ grupo: grupo, esperado: esp || null, copias: entradas.length, buenas: buenas.length, recuperableDuplicado: recuperable, entradas: entradas });
    }
  }
  for (const c of manifiesto.caches) {
    if (c.tipo === 'shell' && c.nombre !== shellVigente) temporalBytes += c.bytes;
  }
  // Media runtime temporal solo lo que no es medio offline (eso ya va
  // en duplicados; no contar dos veces la misma copia).
  for (const par of grupos) {
    if (/^(audio|video|parte-)/.test(par[0])) continue;
    for (const e of par[1]) if (diagTipoCache(e.cache) === 'media' && e.bytes) temporalBytes += e.bytes;
  }
  manifiesto.conjuntoCompleto = {};
  for (const par of grupos) {
    if (!/^(audio|video|parte-)/.test(par[0])) continue;
    const buenas = par[1].filter(function (e) { return e.estado === 'completa' || e.estado === 'completa-sin-esperado'; });
    if (buenas.length) manifiesto.conjuntoCompleto[par[0]] = Math.max.apply(null, buenas.map(function (e) { return e.bytes || 0; }));
  }
  manifiesto.grupos = listaGrupos.sort(function (a, b) { return b.recuperableDuplicado - a.recuperableDuplicado; });
  const uso = manifiesto.estimate && manifiesto.estimate.usage != null ? manifiesto.estimate.usage : null;
  manifiesto.totales = {
    enumerable: enumerable,
    estimateUso: uso,
    estimateCuota: manifiesto.estimate ? (manifiesto.estimate.quota ?? null) : null,
    noAtribuido: uso == null ? null : uso - enumerable - manifiesto.localStorage.bytesAprox,
    recuperableDuplicados: dupBytes, gruposDuplicados: dupGrupos,
    recuperableIncompletasConBuena: incBytes, gruposIncompletos: incGrupos,
    gruposSinCopiaBuena: sinBuena,
    recuperableTemporal: temporalBytes, shellVigente: shellVigente,
    archivos: crudas.length,
  };
  return manifiesto;
}
function diagComparar(actual, otro) {
  // No contar dos veces el mismo contenedor: mismo origen y contexto, o
  // mismo origen con enumerable/estimate/archivos idénticos entre Safari
  // e instalada => probable mismo contenedor compartido.
  const mismoContexto = actual.origen === otro.origen && actual.standalone === otro.standalone;
  const identico = actual.origen === otro.origen
    && actual.totales.enumerable === otro.totales.enumerable
    && actual.totales.archivos === otro.totales.archivos
    && actual.totales.estimateUso === otro.totales.estimateUso;
  const a = actual.conjuntoCompleto || {}, b = otro.conjuntoCompleto || {};
  let repetido = 0, faltanEnActual = 0, faltanEnOtro = 0;
  for (const g in b) { if (a[g]) repetido += Math.min(a[g], b[g]); else faltanEnActual++; }
  for (const g in a) { if (!b[g]) faltanEnOtro++; }
  function offline(m) { return (m.caches || []).filter(function (c) { return c.tipo === 'offline'; }).reduce(function (a, c) { return a + c.bytes; }, 0); }
  return {
    mismoContexto: mismoContexto, probableMismoContenedor: identico,
    offlineActual: offline(actual), offlineOtro: offline(otro),
    enumerableActual: actual.totales.enumerable, enumerableOtro: otro.totales.enumerable,
    nota: mismoContexto ? 'Mismo origen y contexto: es el mismo diagnóstico, no se suma.'
      : identico ? 'Mismo origen con cifras idénticas: Safari y la instalada probablemente comparten contenedor; no se cuenta dos veces.'
      : 'Contenedores distintos: el conjunto offline repetido es el menor de los dos offline (techo conservador).',
    conjuntoRepetidoTecho: (mismoContexto || identico) ? 0 : repetido, faltanEnActual: faltanEnActual, faltanEnOtro: faltanEnOtro,
  };
}
function diagUI(app) {
  const raiz = document.createElement('div');
  raiz.innerHTML = '<h3>Diagnóstico de almacenamiento (solo lectura)</h3>'
    + '<p>No borra nada ni descarga archivos. Mide las cachés de esta app en este contexto.</p>'
    + '<p data-diag-contexto></p>'
    + '<div style="display:flex;gap:8px;flex-wrap:wrap">'
    + '<button type="button" data-diag-analizar style="min-height:44px">Analizar (solo lectura)</button>'
    + '<button type="button" data-diag-cancelar style="min-height:44px;display:none">Cancelar</button>'
    + '<button type="button" data-diag-exportar style="min-height:44px;display:none">Exportar manifiesto JSON</button>'
    + '<label style="min-height:44px;display:inline-flex;align-items:center;gap:6px">Importar otro manifiesto <input type="file" accept="application/json,.json" data-diag-importar></label>'
    + '</div>'
    + '<p data-diag-progreso></p><div data-diag-resultado></div>'
    + '<label style="display:block;margin-top:10px">Safari en Almacenamiento del iPhone (GB) <input type="number" step="0.01" min="0" data-diag-safari style="min-height:44px"></label>'
    + '<label style="display:block">Datos de sitios web (MB) <input type="number" step="1" min="0" data-diag-sitios style="min-height:44px"></label>'
    + '<p data-diag-huerfano></p>';
  const q = function (s) { return raiz.querySelector(s); };
  const standalone = !!(window.matchMedia && matchMedia('(display-mode: standalone)').matches) || !!navigator.standalone;
  q('[data-diag-contexto]').textContent = 'Contexto: ' + app + (standalone ? ' instalada (pantalla de inicio)' : ' en Safari') + ' · ' + location.origin;
  let manifiesto = null, cancelado = false;
  function pintarHuerfano() {
    if (!manifiesto) return;
    const safariGB = parseFloat(q('[data-diag-safari]').value || '');
    const sitiosMB = parseFloat(q('[data-diag-sitios]').value || '');
    manifiesto.datosIOS = { safariGB: isNaN(safariGB) ? null : safariGB, datosSitiosMB: isNaN(sitiosMB) ? null : sitiosMB };
    if (isNaN(safariGB)) { q('[data-diag-huerfano]').textContent = ''; return; }
    const safariBytes = safariGB * 1073741824;
    const resto = safariBytes - manifiesto.totales.enumerable;
    q('[data-diag-huerfano]').textContent = 'Safari ' + diagFmt(safariBytes) + ' − enumerable de este contexto ' + diagFmt(manifiesto.totales.enumerable)
      + ' = ' + diagFmt(resto) + ' fuera de este contexto (otros contextos/orígenes o huérfano probable de WebKit si Datos de sitios web marca ~0). No es recuperable desde la PWA.';
  }
  q('[data-diag-safari]').addEventListener('input', pintarHuerfano);
  q('[data-diag-sitios]').addEventListener('input', pintarHuerfano);
  q('[data-diag-cancelar]').addEventListener('click', function () { cancelado = true; });
  q('[data-diag-analizar]').addEventListener('click', async function () {
    cancelado = false;
    q('[data-diag-cancelar]').style.display = '';
    q('[data-diag-progreso]').textContent = 'Analizando…';
    try {
      manifiesto = await diagAnalizar(app, function (n, total) {
        q('[data-diag-progreso]').textContent = 'Analizando ' + n + ' de ' + total + ' archivos…';
      }, function () { return cancelado; });
    } catch (e) {
      q('[data-diag-progreso]').textContent = 'No se pudo analizar: ' + (e && e.message || e);
      q('[data-diag-cancelar]').style.display = 'none';
      return;
    }
    q('[data-diag-cancelar]').style.display = 'none';
    q('[data-diag-exportar]').style.display = '';
    const t = manifiesto.totales;
    let html = '<p><b>Enumerable en cachés: ' + diagFmt(t.enumerable) + '</b> · ' + t.archivos + ' archivos'
      + (manifiesto.cancelado ? ' (cancelado, parcial)' : '') + '</p>'
      + '<p>estimate() del origen: ' + diagFmt(t.estimateUso) + ' de ' + diagFmt(t.estimateCuota)
      + ' · No atribuido: ' + diagFmt(t.noAtribuido) + ' (IndexedDB, SW, caché HTTP o huérfanos; no se puede distinguir)</p>'
      + '<p>Recuperable duplicados con copia buena: ' + diagFmt(t.recuperableDuplicados) + ' en ' + t.gruposDuplicados + ' grupos'
      + ' · Incompletas con copia buena: ' + diagFmt(t.recuperableIncompletasConBuena)
      + ' · Temporal/shells antiguos: ' + diagFmt(t.recuperableTemporal)
      + ' · Grupos sin copia buena: ' + t.gruposSinCopiaBuena + ' (recuperable 0)</p>'
      + '<p>Lista cacheada para tamaños esperados: ' + (manifiesto.listaCacheada ? 'sí' : 'no (clasificación sin esperado)')
      + ' · localStorage: ' + manifiesto.localStorage.claves + ' claves, ' + diagFmt(manifiesto.localStorage.bytesAprox)
      + ' · IndexedDB: ' + (manifiesto.indexedDB.map(function (d) { return d.nombre; }).join(', ') || 'sin datos') + ' (no se lee)</p>'
      + '<ul>' + manifiesto.caches.map(function (c) {
        return '<li>' + c.nombre + ' (' + c.tipo + '): ' + c.archivos + ' archivos · ' + diagFmt(c.bytes) + (c.sinConfirmar ? ' · ' + c.sinConfirmar + ' sin confirmar' : '') + '</li>';
      }).join('') + '</ul>';
    const top = manifiesto.grupos.slice(0, 50);
    if (top.length) html += '<p>Grupos duplicados/incompletos (50 más pesados):</p><ul>' + top.map(function (g) {
      return '<li>' + g.grupo + ': ' + g.copias + ' copias, ' + g.buenas + ' buenas, recuperable ' + diagFmt(g.recuperableDuplicado) + '</li>';
    }).join('') + '</ul>';
    q('[data-diag-resultado]').innerHTML = html;
    q('[data-diag-progreso]').textContent = 'Listo. Nada se borró.';
    pintarHuerfano();
  });
  q('[data-diag-exportar]').addEventListener('click', function () {
    if (!manifiesto) return;
    pintarHuerfano();
    const nombre = 'diagnostico-' + app.toLowerCase().replace(/[^a-z]+/g, '-') + '-' + (manifiesto.standalone ? 'instalada' : 'safari') + '.json';
    const blob = new Blob([JSON.stringify(manifiesto, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = nombre;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
  });
  q('[data-diag-importar]').addEventListener('change', async function (ev) {
    const f = ev.target.files && ev.target.files[0];
    if (!f || !manifiesto) { if (!manifiesto) q('[data-diag-progreso]').textContent = 'Primero pulsa Analizar en este contexto.'; return; }
    try {
      const otro = JSON.parse(await f.text());
      const cmp = diagComparar(manifiesto, otro);
      manifiesto.comparacion = cmp;
      q('[data-diag-progreso]').textContent = 'Comparado con ' + (otro.contexto || otro.origen) + ': offline aquí ' + diagFmt(cmp.offlineActual)
        + ', offline allá ' + diagFmt(cmp.offlineOtro) + ', conjunto repetido (techo) ' + diagFmt(cmp.conjuntoRepetidoTecho) + '. ' + cmp.nota;
    } catch (e) { q('[data-diag-progreso]').textContent = 'Manifiesto no válido.'; }
  });
  return raiz;
}

try{document.getElementById('diagnostico-almacenamiento-cuerpo').appendChild(diagUI('Videos-estudio'));}catch(e){}
</script></body></html>`;

// Iconos PNG para iOS (lote offline-auto 2026-12-10): el icono era solo
// SVG y iOS lo dejaba genérico al «Añadir a pantalla principal». Los PNG
// van incrustados en base64 porque push-files rechaza binarios sueltos;
// se generan del mismo SVG (fondo #7a5af8 + triángulo blanco) en
// 180×180 (apple-touch-icon), 192 y 512 (manifiesto).
const ICONOS_PNG = {
  '180': 'iVBORw0KGgoAAAANSUhEUgAAALQAAAC0CAYAAAA9zQYyAAAEDElEQVR4nO3ZyXEbZxSF0QbLVWKMcibyWsxEjFFeyQsVZVHE0MM/3j4nALAXHy4fgMsygC+fv//o/Qwc9/L6fOn9DF0eQMDn0CPwZn9QxOfWKu6qf0TEXFMz7iovLGTWqBH2U+kXFDNr1Wil2DtEyBxRaq2LLLSYOapUQ4feFUKmhiNrvXuhxUwtR9raFbSYqW1vY5uDFjOt7GltU9BiprWtza0OWsz0sqW9VUGLmd7WNvgwaDEzijUtFv/pG3q6G7R1ZjSPmrwZtJgZ1b02nRxEuRq0dWZ0txr9ELSYmcW1Vp0cRHkXtHVmNn82a6GJImii/AraucGsfm/XQhNF0ER5WhbnBvN7a9hCE0XQRBE0US7uZ5JYaKIImiiCJoqgiSJoogiaKIImiqCJImiiCJoogiaKoIkiaKIImiiCJoqgiSJoogiaKIImiqCJImiiCJoogl7h67dPvR+BlQS9kqjnIOgNvn77JOzBCXoHUY9L0DtZ6zEJ+iBRj0XQBVjrcQi6IFH3J+jCrHVfgq5E1H0IuiJr3Z6gGxB1O4JuxFq3IejGRF2XoDuw1vUIuiNRlyfozqx1WYIehKjLEPRARH2coAfjBDlG0IMS9T6CHpi13k7QExD1eoKehLVeR9CTEfV9gp6Qtb5N0BMT9UeCnpy1fk/QIUT9k6CDWGtBRzpz1IIOdda1FnS4s0Ut6BM401oL+kTOEPVfvR+ANv75+9/ej9CEhT6Bs8S8LBY62plCfmOhQ50x5mWx0HHOGvIbCx3k7DEvi4WOIOT/WejJifk9Cz0pIV9noSck5tss9ESE/JiFnoSY17HQgxPyNhZ6YGLezkIPSMj7WejBiPkYCz0IIZdhoQcg5nIsdEdCLs9CdyLmOix0Y0Kuy0I3JOb6LHQDQm7HQlcm5rYsdCVC7sNCVyDmfix0QULuz0IXIuYxWOiDhDwWC32AmMdjoXcQ8rgs9EZiHpuFXknIc7DQK4h5HoImiqCJImiiCJoogiaKoIkiaKIImiiCJoqgiSJoogiaKIImiqCJImiiCJoogiaKoIkiaKIImiiCJoqgifL08vp86f0QUMLL6/PFQhNF0EQRNFGeluXn7dH7QeCIt4YtNFEETZRfQTs7mNXv7VpoogiaKO+CdnYwmz+btdBE+RC0lWYW11q9utCiZnS3GnVyEOVm0FaaUd1r8+5Ci5rRPGrSyUGUh0FbaUaxpsVVCy1qelvb4OqTQ9T0sqW9TTe0qGlta3ObPxSKmlb2tLbrWw5RU9vexnZ/bSdqajnSVpEov3z+/qPE63BuJUayyA8r1pqjSjVUPERrzRalx7D4T9/WmrVqtFI1PmvNNTVHr9maivvcWv3n7nIeiPscepyfQ9y7As8wwuen/wAUgDUCZWp/CwAAAABJRU5ErkJggg==',
  '192': 'iVBORw0KGgoAAAANSUhEUgAAAMAAAADACAYAAABS3GwHAAAEdElEQVR4nO3aSVIcSRRF0QCTmVijaifSWOxErFE1Ug3KQCBlE417ePPOWQDk4N38kQkPS2e+fvn5q/VroJ7nl6eH1q/hvaYvxthZlrZRnP6LjZ5bzo7htF9m+GxxVgjVf4nhc0TtEKr9cMOnpFohFP+hhk9NpUN4LPnDjJ/aSm+sSE2GTwslrsHhC2D8tFJie4cCMH5aO7rB3QEYP704ssVdARg/vdm7yc0BGD+92rPNTQEYP73butHVARg/o9iy1VUBGD+jWbvZuwEYP6Nas92i/woBo7kZgHd/Rndvw1cDMH5mcWvLHoGIdjEA7/7M5tqmXQCi/RWAd39mdWnbLgDRPgTg3Z/Z/blxF4BobwF49yfF+627AEQTANEel8XjD3leN+8CEE0ARBMA0QRAtAcfgEnmAhBNAEQTANEEQDQBEE0ARBMA0QRANAEQTQBEEwDRBEA0ARBNAEQTANEEQDQBEE0ARBMA0QRANAEQTQBEEwDRBLDT9x+fW78EChDAASIYnwAO+v7jsxAGJoBCRDAmARTkGoxHABWIYBwCqMQ1GIMAKhNB3wRwAtegXwI4kQj6I4CTuQZ9EUAjIuiDABpyDdoTQAdE0I4AOuEatCGAzojgXALokGtwHgF0TAT1CaBzrkFdAhiECOoQwEBcg/IEMCARlCOAQbkGZQhgcCI4RgATcA32E8BERLCdACbjGmwjgEmJYB0BTMw1uE8AAURwnQBCuAaXCSCMCD4SQCDX4DcBBBOBAOKlXwMBsCxL7jUQAG8Sr8Gn1i+Afnz759/WL+F0LgDLsmSOf1lcgHipw3/lAgRLH/+yuACRDP83FyCM8X/kAoQw/MtcgADGf50LMDHDv88FmJTxr+MCTMbwt3EBJmL827kAEzD8/VyAwRn/MS7AoAy/DBdgQMZfjgswEMMvzwUYhPHX4QJ0zvDrcgE6Zvz1uQAdMvzzuACdMf5zuQCdMPw2XIAOGH87LkBDht+eC9CI8ffBBTiZ4ffFBTiR8ffHBTiB4ffLBajM+PvmAlRi+GNwASow/nG4AAUZ/nhcgEKMf0wuwEGGPzYX4ADjH58AdjL+OQiAaAIgmgCIJgCiCYBoAiCaAIgmAKIJgGgCIJoAiCYAogmAaAIgmgCIJgCiCYBoAiCaAIgmAKIJgGgCINrj88vTQ+sXAS08vzw9uABEEwDRBEA0ARDtcVn+/zDQ+oXAmV437wIQTQBEewvAYxAp3m/dBSDahwBcAWb358ZdAKL9FYArwKwubdsFINrFAFwBZnNt0y4A0a4G4Aowi1tbvnkBRMDo7m3YIxDR7gbgCjCqNdtddQFEwGjWbnb1I5AIGMWWrW76DCACerd1o5s/BIuAXu3Z5q5vgURAb/ZucvfXoCKgF0e2eOjvACKgtaMbPPyHMBHQSontFR3v1y8/f5X8eXBJyTfdov8K4RpQW+mNVRusa0BJtd5cq79jC4Ejaj9VnPbIIgS2OOtx+vRndiFwy9mfI5t+aBUDy9L2y5PuvrURxdx6+6bwP+9OT0skM80oAAAAAElFTkSuQmCC',
  '512': 'iVBORw0KGgoAAAANSUhEUgAAAgAAAAIACAYAAAD0eNT6AAAOiklEQVR4nO3cTZIbxxWF0SLDEdIa7Z3IY2kn0hrlkTxogUKTaDQKyJ+Xec9ZAVA9uB8eQH45KOmXf//51+zXANDCb3/8/GX2a+BH/iiTGHiANwJhDg99AGMPcI4o6M8D7sDgA7QlCNrzQBsw+ABjCYLXeYBPMvoANYiB53hoJxh9gNrEwOM8qE8YfYA1iYH7PJwPGH6APQiB2zyUK0YfYG9i4B8exGH4AdIIgfAAMPwA2ZJDIPKNG34AriWGQNQbNvwA3JMUAhFv1PADcEZCCHyd/QJ6M/4AnJWwHdsWTsIfD4D+dr0GbPemDD8APewWAlt9BWD8Aehlt43ZomZ2+6MAUNsO14DlLwDGH4DRdtiepQNghz8AAGtafYOWPGGs/tAB2MuKXwksdwEw/gBUs+I2LRUAKz5gADKstlFLnCxWe6gAZFvhK4HyFwDjD8BqVtiu0gGwwgMEgFuqb1jZAKj+4ADgM5W3rGQAVH5gAHBG1U0rFwBVHxQAPKvitpUKgIoPCABaqLZxZQKg2oMBgNYqbV2JAKj0QACgpyqbNz0AqjwIABilwvZNDYAKDwAAZpi9gdMCYPYbB4DZZm7hlAAw/gDwZtYmDg8A4w8A783YxqEBYPwB4LbRGzksAIw/ANw3ciuHBIDxB4DHjNrM6f8PAAAwXvcA8OkfAM4ZsZ1dA8D4A8Bzem9otwAw/gDwmp5b6jcAABCoSwD49A8AbfTa1OYBYPwBoK0e29o0AIw/APTRemP9BgAAAjULAJ/+AaCvllvbJACMPwCM0WpzfQUAAIFeDgCf/gFgrBbb6wIAAIFeCgCf/gFgjlc3+OkAMP4AMNcrW+wrAAAI9FQA+PQPADU8u8kuAAAQ6HQA+PQPALU8s80uAAAQ6FQA+PQPADWd3WgXAAAI9HAA+PQPALWd2WoXAAAI9FAA+PQPAGt4dLNdAAAgkAAAgECfBoDzPwCs5ZHtdgEAgEB3A8CnfwBY02cb7gIAAIEEAAAE+jAAnP8BYG33ttwFAAACCQAACHQzAJz/AWAPH226CwAABBIAABDohwBw/geAvdzadhcAAAgkAAAgkAAAgEDvAsD3/wCwp+833gUAAAIJAAAIJAAAINC3APD9PwDs7XrrXQAAIJAAAIBAAgAAAgkAAAj09Tj8ABAAUlw23wUAAAIJAAAIJAAAIJAAAIBAAgAAAgkAAAgkAAAg0Bf/BwAA5HEBAIBAAgAAAgkAAAgkAAAgkAAAgEACAAACCQAACCQAACCQAACAQAIAAAIJAAAIJAAAIJAAAIBAAgAAAgkAAAgkAAAgkAAAgEACAAACCQAACCQAACCQAACAQAIAAAIJAAAIJAAAIJAAAIBAAgAAAgkAAAgkAAAgkAAAgEACAAACCQAACCQAACCQAACAQAIAAAIJAAAIJAAAIJAAAIBAAgAAAgkAAAgkAAAgkAAAgEACAAACCQAACCQAACCQAACAQAIAAAIJAAAIJAAAIJAAAIBAAgAAAgkAAAgkAAAgkAAAgEACAAACCQAACCQAACCQAACAQAIAXvDr7z/NfgkATxEA8CIRAKxIAEADv/7+kxAAliIAoCERAKxCAEBjrgHACgQAdCICgMoEAHTkGgBUJQBgABEAVCMAYBDXAKASAQCDiQCgAgEAE7gGALMJAJhIBACzCACYzDUAmEEAQBEiABhJAEAhrgHAKAIAChIBQG8CAIpyDQB6EgBQnAgAehAAsADXAKA1AQALEQFAKwIAFuMaALQgAGBRIgB4hQCAhbkGAM8SALABEQCcJQBgE64BwBkCADYjAoBHCADYkGsA8BkBABsTAcBHBABszjUAuEUAQAgRAFwTABDENQC4EAAQSAQAAgBCuQZANgEA4UQAZBIAgGsABBIAwDciAHIIAOAd1wDIIACAm0QA7E0AAB9yDYB9CQDgUyIA9iMAgIe4BsBeBABwigiAPQgA4DTXAFifAACeJgJgXQIAeIlrAKxJAABNiABYiwAAmnENgHUIAKA5EQD1CQCgC9cAqE0AAF2JAKhJAADduQZAPQIAGEYEQB0CABjKNQBqEADAFCIA5hIAwDSuATCPAACmEwEwngAASnANgLEEAFCKCIAxBABQjmsA9CcAgLJEAPQjAIDSXAOgDwEALEEEQFsCAFiGawC0IwCA5YgAeJ0AAJbkGgCvEQDA0kQAPEcAAMtzDYDzBACwDREAjxMAwFZcA+AxAgDYkgiA+wQAsC3XAPiYAAC2JwLgRwIAiOAaAO8JACCKCIA3AgCI4xoAAgAIJgJIJgCAaK4BpBIAAIdrAHkEAMDfXANIIgAAviMCSCAAAG5wDWB3AgDgDhHArgQAwCdcA9iRAAB4kAhgJwIA4ATXAHYhAACeIAJYnQAAeJJrACsTAAAvEgGsSAAANOAawGoEAEBDIoBVCACAxlwDWIEAAOhEBFCZAADoyDWAqgQAwAAigGoEAMAgrgFUIgAABhMBVCAAACZwDWC2f81+AQCJ/vuf/81+CYRzAQAYzPhTgQsAwCCGn0pcAAAGMP5U4wIA0JHhpyoXAIBOjD+VuQAANGb4WYELAEBDxp9VuAAANGD4WY0LAMCLjD8rcgEAeJLhZ2UuAABPMP6szgUA4ATDzy5cAAAeZPzZiQsAwCcMPztyAQC4w/izKxcAgBsMP7tzAQD4jvEngQsAwN8MP0lcAAAO408eFwAgmuEnlQsAEMv4k8wFAIhj+MEFAAhj/OGNCwAQwfDDey4AwPaMP/zIBQDYluGHj7kAAFsy/nCfCwCwFcMPj3EBALZh/OFxLgDA8gw/nOcCACzN+MNzXACAJRl+eI0LALAc4w+vcwEAlmH4oR0XAGAJxh/acgEASjP80IcLAFCW8Yd+XACAcgw/9OcCAJRi/GEMFwCgBMMPY7kAANMZfxjPBQCYxvDDPC4AwBTGH+ZyAQCGMvxQgwsAMIzxhzpcAIDuDD/U4wIAdGX8oSYXAKALww+1uQAAzRl/qM8FAGjG8MM6XACAJow/rMUFAHiJ4Yc1uQAATzP+sC4XAOA0ww/rcwEATjH+sAcXAOAhhh/24gIAfMr4w35cAIAPGX7YlwsAcJPxh725AADvGH7I4AIAfGP8IYcLAGD4IZALAIQz/pDJBQBCGX7I5gIAgYw/4AIAQQw/cOECACGMP3DNBQA2Z/iBW1wAYGPGH/iICwBsyPADn3EBgM0Yf+ARLgCwCcMPnOECABsw/sBZLgCwMMMPPMsFABZl/IFXuADAYgw/0IILACzE+AOtuADAAgw/0JoLABRn/IEeXACgKMMP9OQCAAUZf6A3FwAoxPADo7gAQBHGHxjJBQAmM/zADC4AMJHxB2ZxAYAJDD8wmwsADGb8gQpcAGAQww9U4gIAAxh/oBoXAOjI8ANVuQBAJ8YfqMwFABoz/MAKXACgIeMPrMIFABow/MBqXADgRcYfWJEAgBcYf2BVAgAAAgkAAAgkAAAgkAAAgEACAAACCQAACCQAACCQAACAQAIAAAIJAAAIJAAAIJAAAIBAAgAAAgkAAAgkAAAgkAAAgEACAAACCQAACCQAACCQAACAQAIAAAIJAAAIJAAAIJAAAIBAAgAAAgkAAAgkAAAgkAAAgEACAAACCQAACCQAACCQAACAQAIAAAIJAAAIJAAAIJAAAIBAAgAAAgkAAAgkAAAgkAAAgEACAAACCQAACCQAACCQAACAQAIAAAIJAAAIJAAAIJAAAIBAAgAAAgkAAAgkAAAgkAAAgEACAAACCQAACCQAACCQAACAQF9/++PnL7NfBAAwzm9//PzFBQAAAgkAAAgkAAAgkAAAgEACAAACCQAACCQAACDQ1+N4+/eAs18IANDfZfNdAAAgkAAAgEACAAACCQAACPQtAPwQEAD2dr31LgAAEEgAAEAgAQAAgd4FgN8BAMCevt94FwAACCQAACCQAACAQD8EgN8BAMBebm27CwAABBIAABDoZgD4GgAA9vDRprsAAEAgAQAAgT4MAF8DAMDa7m25CwAABBIAABDobgD4GgAA1vTZhrsAAECgTwPAFQAA1vLIdrsAAEAgAQAAgR4KAF8DAMAaHt1sFwAACPRwALgCAEBtZ7baBQAAAp0KAFcAAKjp7Ea7AABAoNMB4AoAALU8s80uAAAQ6KkAcAUAgBqe3WQXAAAI9HQAuAIAwFyvbPFLFwARAABzvLrBvgIAgEAvB4ArAACM1WJ7XQAAIFCTAHAFAIAxWm1uswuACACAvlpura8AACBQ0wBwBQCAPlpvbPMLgAgAgLZ6bGuXrwBEAAC00WtT/QYAAAJ1CwBXAAB4Tc8t7XoBEAEA8JzeG9r9KwARAADnjNhOvwEAgEBDAsAVAAAeM2ozh10ARAAA3DdyK4d+BSACAOC20Rs5/DcAIgAA3puxjVN+BCgCAODNrE2c9q8ARAAA6WZu4dR/BigCAEg1ewOn/z8Asx8AAIxWYfumB8Bx1HgQADBClc0rEQDHUeeBAEAvlbauTAAcR60HAwAtVdu4UgFwHPUeEAC8quK2lQuA46j5oADgGVU3rWQAHEfdBwYAj6q8ZWUD4DhqPzgAuKf6hpUOgOOo/wAB4HsrbFf5F3jtl3//+dfs1wAAH1lh+C/KXwCurfRgAciy2kYtFQDHsd4DBmB/K27Tci/4mq8EAJhpxeG/WO4CcG3lBw/A2lbfoKUD4DjW/wMAsJ4dtmf5N3DNVwIA9LTD8F8sfwG4ttMfBoBadtuYrd7MNdcAAFrYbfgvtnxT14QAAM/YdfgvtvoK4Jbd/4AAtJewHdu/wWuuAQDckzD8FzFv9JoQAOBa0vBfxL3ha0IAIFvi8F/EvvFrQgAgS/LwX8Q/gGtCAGBvhv8fHsQHxADAHoz+bR7KJ4QAwJoM/30ezgliAKA2o/84D+pJYgCgBqP/HA+tATEAMJbRf50H2IEgAGjL4LfngQ4gCADOMfj9ecCTiAKAN8Z+Dg+9KIEA7MLA1/R/FHlxy/Q66S0AAAAASUVORK5CYII=',
};

const SW = `// Service worker de Videos para estudiar.
// Sin botón de descarga: la caché interna guarda el video mientras se ve
// (la página avisa con 've-guardar' a los 5 s de reproducción, // guarda la canción al sonar). Sin conexión, el video se sirve desde esa
// caché, sirviendo solo el trozo Range pedido con Blob.slice (la
// Cache API no resuelve Range; arrayBuffer() leería el archivo entero
// en cada Range/seek, observación Claude 2026-12-15).
// Un trabajo de guardado nunca bloquea la reproducción: el elemento pide
// por red y el guardado corre en paralelo en su propio trabajo; si el
// trabajo se cuelga o falla, el video sigue sonando por red y no se reintenta
// hasta la próxima vez que se vea. Si no hay espacio, se avisa a la página.
const CACHE = 'videos-estudio-offline-v1';
const CACHE_SHELL = 'videos-estudio-shell-${VE_VERSION}';
const trabajos = new Map();
// Claves cuyo guardado en vuelo debe descartarse (R-1, 2º pase): la página
// avisa con ve-borrar cuando el video se termina de ver o se borra; si el
// fetch del guardado seguía en vuelo, el put tardío lo resucitaría en caché.
const cancelados = new Set();
function parseRange(h, size) {
  if (!h) return null;
  const m = /^bytes=(\\d*)-(\\d*)$/.exec(String(h).trim());
  if (!m) return 'unsatisfiable';
  let s = m[1] === '' ? null : Number(m[1]), e = m[2] === '' ? null : Number(m[2]);
  if (s === null && e === null) return 'unsatisfiable';
  if (s === null) { s = Math.max(0, size - e); e = size - 1; }
  else if (e === null || e >= size) e = size - 1;
  if (s < 0 || s >= size || e < s) return 'unsatisfiable';
  return { start: s, end: e };
}
// Guardar solo si cambió: cache.put de la misma clave en cada
// entrada/reproducción hacía crecer el almacenamiento físico de
// Safari aunque la clave visible fuera una (61,68 GB, 2026-12-16).
async function putSiCambio(cache, clave, res) {
  try {
    const hit = await cache.match(clave);
    if (hit) {
      const a = await hit.blob(); const b = await res.clone().blob();
      if (a.size === b.size) {
        if (a.size > 2 * 1024 * 1024) return false;
        if ((await a.text()) === (await b.text())) return false;
      }
    }
    await cache.put(clave, res.clone());
    return true;
  } catch (err) { return false; }
}
async function servirCache(cache, req) {
  const guardado = await cache.match(req.url) || await cache.match(req.url, { ignoreSearch: true });
  if (!guardado) return null;
  // Range parcial real: el Blob de caché referencia el archivo
  // guardado; .size no lee bytes y .slice() es perezoso, solo se lee
  // de disco y se entrega el trozo pedido (nunca el archivo entero).
  const blob = await guardado.blob();
  const total = blob.size;
  const tipo = guardado.headers.get('content-type') || blob.type || 'video/mp4';
  const base = { 'content-type': tipo, 'accept-ranges': 'bytes', 'cache-control': 'no-store' };
  const rango = parseRange(req.headers.get('range'), total);
  if (rango === 'unsatisfiable') return new Response(null, { status: 416, headers: { ...base, 'content-length': '0', 'content-range': 'bytes */' + total } });
  if (!rango) return new Response(req.method === 'HEAD' ? null : blob, { status: 200, headers: { ...base, 'content-length': String(total) } });
  const trozo = blob.slice(rango.start, rango.end + 1, tipo);
  return new Response(req.method === 'HEAD' ? null : trozo, { status: 206, headers: { ...base, 'content-length': String(trozo.size), 'content-range': 'bytes ' + rango.start + '-' + rango.end + '/' + total } });
}
async function guardarEnCache(urlCruda) {
  // Clave canónica única: sin query/hash (variantes = duplicados).
  let url = urlCruda;
  try { const u = new URL(urlCruda); u.search = ''; u.hash = ''; url = u.href; } catch (err) {}
  if (trabajos.has(url)) return trabajos.get(url).promesa;
  // Un guardado nuevo anula una cancelación vieja: el video se está viendo
  // otra vez y el guardado es legítimo (R-1).
  cancelados.delete(url);
  const ctrl = new AbortController();
  const trabajo = { ctrl, promesa: null };
  trabajo.promesa = (async () => {
    try {
      // Ya guardado completo: NO bajarlo otra vez ni re-put (esa era
      // la bajada de música en cada entrada/reproducción).
      const cachePrevia = await caches.open(CACHE);
      const previa = await cachePrevia.match(url) || await cachePrevia.match(url, { ignoreSearch: true });
      if (previa) {
        const blobPrevio = await previa.blob(); // una sola lectura
        const bytesPrevios = blobPrevio.size;
        const largoPrevio = Number(previa.headers.get('content-length') || 0);
        // #2 NO APTO Claude: sin content-length no se acepta como
        // completa (una truncada sin encabezado nunca se reparaba);
        // se borra y se trae una vez del servidor.
        if (bytesPrevios > 0 && largoPrevio > 0 && bytesPrevios === largoPrevio) {
          // Variante con query: rescatar a canónica una vez y borrarla.
          if (!await cachePrevia.match(url)) {
            await cachePrevia.put(url, new Response(blobPrevio, { headers: {
              'content-type': previa.headers.get('content-type') || 'application/octet-stream',
              'accept-ranges': 'bytes', 'content-length': String(largoPrevio),
            } }));
            for (const k of await cachePrevia.keys()) {
              const ku = new URL(k.url);
              if (ku.origin + ku.pathname === url && k.url !== url) await cachePrevia.delete(k);
            }
          }
          return { ok: true, yaEstaba: true };
        }
        // Incompleta (o sin tamaño declarado): se trae una vez y el put la
        // reemplaza. No se borra antes: sin red, o con el servidor caído, el
        // video guardado desaparecía justo cuando hacía falta.
      }
      // Prioridad baja: el reproductor pide primero (streaming
      // 2026-12-15). En flujo directo a cache.put, sin arrayBuffer()
      // del archivo entero en RAM (×6 vías competía con el primer
      // frame y arriesgaba la pestaña en iPhone). Verificado en
      // Chromium: 150 MB en flujo con heap plano y el abort a mitad
      // de cache.put no deja entrada parcial en caché.
      const res = await fetch(url, { priority: 'low', signal: ctrl.signal });
      if (!res.ok) return { ok: false, error: 'HTTP ' + res.status };
      const tipo = res.headers.get('content-type') || 'video/mp4';
      const largo = res.headers.get('content-length');
      const cache = await caches.open(CACHE);
      await cache.put(url, new Response(res.body, { headers: {
        'content-type': tipo, 'accept-ranges': 'bytes',
        ...(largo ? { 'content-length': largo } : {}),
      } }));
      // R-1 con flujo: ve-borrar durante el put aborta el fetch y el
      // put rechaza; si aun así aterrizó, se borra aquí para no
      // resucitar un huérfano de hasta 4 GB sin vía de limpieza.
      if (cancelados.has(url)) { cancelados.delete(url); await cache.delete(url); return { ok: false, error: 'cancelado' }; }
      // La copia vieja con ?query ya sobra: no ocupar el doble.
      if (previa) for (const k of await cache.keys()) if (k.url !== url && k.url.split('?')[0] === url) await cache.delete(k);
      return { ok: true };
    } catch (e) {
      if (ctrl.signal.aborted) {
        return { ok: false, error: cancelados.has(url) ? 'cancelado' : 'pausado' };
      }
      if (e && e.name === 'QuotaExceededError') {
        // includeUncontrolled: en la primera apertura la página aún no
        // está controlada (claim() corre en activate) y el aviso se
        // perdería igual que el ve-guardado (lote offline-auto).
        const clientes = await self.clients.matchAll({ includeUncontrolled: true });
        for (const c of clientes) c.postMessage({ type: 've-sin-espacio', key: url });
      }
      return { ok: false, error: (e && e.name ? e.name + ': ' : '') + String(e && e.message || e).slice(0, 120) };
    } finally { if (trabajos.get(url) === trabajo) trabajos.delete(url); }
  })();
  trabajos.set(url, trabajo);
  return trabajo.promesa;
}
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE_SHELL).then((c) => c.add(new Request('/', { cache: 'reload' }))).catch(() => {})); self.skipWaiting(); });
self.addEventListener('activate', (e) => { e.waitUntil((async () => {
  // Borrar shells de versiones anteriores; la caché de medios (CACHE,
  // videos sin conexión) nunca se borra aquí.
  const nombres = await caches.keys();
  await Promise.all(nombres.filter((n) => n.startsWith('videos-estudio-shell-') && n !== CACHE_SHELL).map((n) => caches.delete(n)));
  // El shell y las listas vivían en la caché de medios (v1 fija): quitar
  // esas claves, sin tocar videos/miniaturas/subtítulos guardados.
  try { const medios = await caches.open(CACHE); for (const k of await medios.keys()) { const u = new URL(k.url); if (u.pathname === '/' || u.pathname === '/index.html' || u.pathname === '/api/lista' || u.pathname === '/api/enlaces' || (u.pathname.startsWith('/api/videos/') && u.pathname.endsWith('/enlaces'))) await medios.delete(k); } } catch (err) {}
  await self.clients.claim();
})()); });
self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 've-guardar' && e.data.key) {
    e.waitUntil((async () => {
      const r = await guardarEnCache(e.data.key);
      // includeUncontrolled: ver el comentario del QuotaExceededError.
      const clientes = await self.clients.matchAll({ includeUncontrolled: true });
      for (const c of clientes) c.postMessage({ type: 've-guardado', key: e.data.key, ok: r.ok, error: r.error || null });
    })());
  }
  if (e.data && e.data.type === 've-borrar' && e.data.key) {
    cancelados.add(e.data.key);
    trabajos.get(e.data.key)?.ctrl.abort();
    e.waitUntil(caches.open(CACHE).then((c) => c.delete(e.data.key)));
  }
  // Al dar play, la página pide pausar los guardados en vuelo que no
  // sean del ítem en reproducción: abortar su fetch libera la red para
  // el reproductor al instante (sin entrada parcial en caché).
  if (e.data && e.data.type === 've-pausar-guardado') {
    const excepto = new Set(Array.isArray(e.data.excepto) ? e.data.excepto : []);
    for (const [url, t] of trabajos) if (!excepto.has(url)) t.ctrl.abort();
  }
});
// Push (iPhone 2026-12-14): iOS exige mostrar notificación en cada push
// (sin push silencioso). Al tocarla se abre la app y el auto-cacheo
// retoma el guardado offline; el push por sí solo no puede bajar
// archivos grandes en segundo plano.
self.addEventListener('push', (e) => {
  let datos = {};
  try { datos = e.data ? e.data.json() : {}; } catch (err) { datos = { body: e.data ? e.data.text() : '' }; }
  const titulo = datos.title || 'Videos para estudiar';
  e.waitUntil(self.registration.showNotification(titulo, {
    body: datos.body || 'Toca para guardar sin conexión.',
    icon: '/icon-192.png',
    data: { url: datos.url || '/' },
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const destino = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil((async () => {
    const clientes = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of clientes) { if ('focus' in c) { await c.focus(); return; } }
    if (self.clients.openWindow) await self.clients.openWindow(destino);
  })());
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  // Momentos (lote mejoras 2026-12-10): el clip y su mp3 se sirven desde
  // la caché igual que el video, con Range recortado a mano. El
  // auto-cacheo (v1) NO los guarda solos: solo al verlos/escucharlos
  // (ve-guardar a los 5 s, como el video).
  // Subtítulos (lote 2026-12-11): el VTT va red-primero (si se regenera,
  // se ve el nuevo) y se guarda en la caché interna; sin conexión se
  // sirve el guardado, igual que el video.
  if (url.pathname.endsWith('/subtitulos')) {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const res = await fetch(e.request);
        if (res.ok) e.waitUntil(putSiCambio(cache, url.origin + url.pathname, res));
        return res;
      } catch (err) {
        const hit = await cache.match(url.origin + url.pathname) || await cache.match(e.request.url, { ignoreSearch: true });
        if (hit) return hit;
        return new Response('WEBVTT\\n', { status: 503, headers: { 'content-type': 'text/vtt;charset=utf-8' } });
      }
    })());
    return;
  }
  if (url.pathname.startsWith('/video/') || url.pathname.startsWith('/momento/')) {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const desdeCache = await servirCache(cache, e.request);
      if (desdeCache) return desdeCache;
      try {
        const res = await fetch(e.request);
        return res;
      } catch (err) {
        return new Response('Sin conexión y este video aún no está guardado: míralo una vez con internet.', { status: 503, headers: { 'content-type': 'text/plain;charset=utf-8' } });
      }
    })());
    return;
  }
  if ((url.pathname === '/api/enlaces' || (url.pathname.startsWith('/api/videos/') && url.pathname.endsWith('/enlaces'))) && e.request.method === 'GET') {
    // Enlaces promocionados (lote 2026-12-11): datos red-primero con
    // copia en caché, para ver la lista global y la de cada video sin
    // conexión. Los sitios en sí abren en el navegador y piden red.
    e.respondWith((async () => {
      const cache = await caches.open(CACHE_SHELL);
      try {
        const res = await fetch(e.request);
        if (res.ok) e.waitUntil(putSiCambio(cache, url.origin + url.pathname, res));
        return res;
      } catch (err) {
        const hit = await cache.match(url.origin + url.pathname) || await cache.match(e.request.url, { ignoreSearch: true });
        if (hit) return hit;
        return new Response(JSON.stringify({ ok: false, error: 'Sin conexión.' }), { status: 503, headers: { 'content-type': 'application/json;charset=utf-8' } });
      }
    })());
    return;
  }
  if (url.pathname === '/api/lista' && e.request.method === 'GET') {
    // Precarga (2026-12-11): stale-while-revalidate. Con copia guardada se
    // sirve al instante y se refresca en fondo; si la nueva difiere, se
    // avisa a la página (ve-lista-nueva) para que repinte. Sin copia, red
    // primero como antes; sin red ni copia, 503 y la página usa su
    // precarga de localStorage.
    e.respondWith((async () => {
      const cache = await caches.open(CACHE_SHELL);
      const hit = await cache.match(url.origin + '/api/lista') || await cache.match(e.request.url, { ignoreSearch: true });
      const refrescar = (async () => {
        try {
          const res = await fetch(e.request);
          if (!res.ok) return null;
          const texto = await res.clone().text();
          const textoPrevio = hit ? await hit.clone().text() : null;
          if (texto !== textoPrevio) await cache.put(url.origin + '/api/lista', res.clone());
          if (hit && texto !== textoPrevio) {
            const clientes = await self.clients.matchAll({ includeUncontrolled: true });
            for (const c of clientes) c.postMessage({ type: 've-lista-nueva' });
          }
          return res;
        } catch (err) { return null; }
      })();
      if (hit) { e.waitUntil(refrescar); return hit; }
      const res = await refrescar;
      if (res) return res;
      return new Response(JSON.stringify({ ok: false, error: 'Sin conexión.' }), { status: 503, headers: { 'content-type': 'application/json;charset=utf-8' } });
    })());
    return;
  }
  if (url.pathname.startsWith('/miniatura/')) {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const claveMini = url.origin + url.pathname;
      const hit = await cache.match(claveMini) || await cache.match(e.request.url, { ignoreSearch: true });
      if (hit) return hit;
      try {
        const res = await fetch(e.request);
        if (res.ok) e.waitUntil(cache.put(claveMini, res.clone()));
        return res;
      } catch (err) { return new Response('', { status: 503 }); }
    })());
    return;
  }
  // Navegación (la app misma): sin esta rama, recargar o reabrir sin red
  // caía a la red y la página quedaba en blanco aunque el shell estaba en
  // caché desde install. Sin conexión se sirve el shell guardado.
  // Arreglo ALTA 4 (2026-12-11): el shell se guarda siempre bajo '/' y
  // cualquier navegación offline (/?query, /index.html, un enlace
  // compartido con parámetros) cae a ese shell; antes solo funcionaba
  // la URL exacta '/' y el resto daba 503 con todo cacheado.
  if (e.request.mode === 'navigate') {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE_SHELL);
      const shell = self.location.origin + '/';
      try {
        const res = await fetch(e.request);
        if (res.ok && (url.pathname === '/' || url.pathname === '/index.html')) e.waitUntil(putSiCambio(cache, shell, res));
        return res;
      } catch (err) {
        const hit = await cache.match(e.request.url) || await cache.match(shell) || await cache.match('/');
        if (hit) return hit;
        return new Response('Sin conexión.', { status: 503, headers: { 'content-type': 'text/html;charset=utf-8' } });
      }
    })());
    return;
  }
});
`;

// Sirve un archivo de R2 con Range (206 + content-range). La usan
// /video/:id (clave videos/<id>.mp4, video de una sola parte,
// tipo video/mp4), /video/:id/parte/:n (clave
// videos/<id>/parte-NN.mp4, lote partes 2026-12-10) y
// /video/:id/audio (clave videos/<id>/audio.mp3, tipo audio/mpeg,
// lote audio 2026-12-10).
async function servirArchivo(env, req, clave, tipo) {
  const cabeceras = () => {
    const h = new Headers();
    h.set('content-type', tipo); h.set('accept-ranges', 'bytes'); h.set('cache-control', 'no-store');
    return h;
  };
  const noSatisfacible = (tamano) => new Response('', {
    status: 416,
    headers: { 'content-range': `bytes */${tamano}`, 'accept-ranges': 'bytes', 'content-length': '0' },
  });
  // HEAD (arreglo MEDIA 2026-12-11): un solo head, sin leer el objeto
  // ni mandar cuerpo; mismas cabeceras que el GET (206 con Range).
  if (req.method === 'HEAD') {
    const head = await env.MEDIOS.head(clave);
    if (!head) return error(404, 'Video no encontrado.');
    const rango = parseRange(req.headers.get('range'), head.size);
    if (rango === 'unsatisfiable') return noSatisfacible(head.size);
    const h = cabeceras();
    if (rango) {
      h.set('content-range', `bytes ${rango.inicio}-${rango.fin}/${head.size}`);
      h.set('content-length', String(rango.fin - rango.inicio + 1));
      return new Response(null, { status: 206, headers: h });
    }
    h.set('content-length', String(head.size));
    return new Response(null, { headers: h });
  }
  // GET en UN viaje a R2 (streaming 2026-12-15): antes Range era
  // head+get (dos viajes; el TTFB de cada seek pagaba ambos). El get
  // con {range} devuelve el tamaño TOTAL en o.size y el trozo servido
  // en o.range, así que el 206 se arma sin head. Solo el Range basura
  // o vacío hace head, para el 416 con total (caso raro).
  const rangoR2 = parseRangeR2(req.headers.get('range'));
  if (rangoR2 === 'unsatisfiable') {
    const head = await env.MEDIOS.head(clave);
    if (!head) return error(404, 'Video no encontrado.');
    return noSatisfacible(head.size);
  }
  let o;
  try {
    o = rangoR2 ? await env.MEDIOS.get(clave, { range: rangoR2 }) : await env.MEDIOS.get(clave);
  } catch {
    // R2 puede rechazar un offset fuera del objeto: se confirma con
    // head si es 416 (existe, rango fuera) o 404 (no existe).
    const head = await env.MEDIOS.head(clave);
    if (!head) return error(404, 'Video no encontrado.');
    return noSatisfacible(head.size);
  }
  if (!o) return error(404, 'Video no encontrado.');
  const h = cabeceras();
  if (rangoR2 && o.range) {
    if (!o.range.length) return noSatisfacible(o.size); // offset >= EOF
    const fin = o.range.offset + o.range.length - 1;
    h.set('content-range', `bytes ${o.range.offset}-${fin}/${o.size}`);
    h.set('content-length', String(o.range.length));
    return new Response(o.body, { status: 206, headers: h });
  }
  h.set('content-length', String(o.size));
  return new Response(o.body, { headers: h });
}
async function servirVideo(env, req, clave) {
  return servirArchivo(env, req, clave, 'video/mp4');
}

// /api/lista precargada (2026-12-11): stale-while-revalidate en la Cache
// API del borde + cola ligera (metadatos en el list, sin un GET por
// video) + índice/cola/carpetas leídos en paralelo. La copia guardada
// lleva cache-control público solo para que la Cache API la acepte; al
// servirla se reescribe a no-store (el SW y la página mandan en cliente)
// y x-ve-cache dice si vino de caché (hit), de caché vieja regenerándose
// en fondo (stale) o recién generada (miss).
async function generarListaCuerpo(env, ctx) {
  const [indice, cola, creadas] = await Promise.all([leerIndice(env), listarColaLigera(env, ctx), leerCarpetas(env)]);
  const videos = fusionarLista(indice, cola);
  return JSON.stringify({ ok: true, videos, carpetas: carpetasConConteos(videos, creadas) });
}
let listaRefrescando = null;
async function responderLista(env, ctx) {
  const cache = (() => { try { return globalThis.caches?.default || null; } catch { return null; } })();
  const respuesta = (cuerpo, origen, generada) => new Response(cuerpo, { headers: {
    'content-type': 'application/json;charset=utf-8',
    'cache-control': 'no-store',
    'content-length': String(new TextEncoder().encode(cuerpo).length),
    'x-ve-cache': origen,
    'x-ve-generada': String(generada),
  } });
  // Las peticiones que llegan a la vez comparten un solo refresco, pero solo
  // si empezó DESPUÉS del último cambio (listaCambios): si no, una lista leída
  // antes de añadir un video se guardaba como nueva y el video no salía.
  const refrescar = () => {
    if (!listaRefrescando || listaRefrescando.cambios !== listaCambios || listaRefrescando.env !== env) {
      const mio = { env, cambios: listaCambios };
      mio.promesa = (async () => {
        try {
          const cuando = Date.now();
          const cuerpo = await generarListaCuerpo(env, ctx);
          if (mio.cambios !== listaCambios) return cuerpo; // ya hay algo más nuevo: servir sin guardar
          listaMemoria = { env, cuando, cuerpo };
          if (cache) {
            const guardable = new Response(cuerpo, { headers: {
              'content-type': 'application/json;charset=utf-8',
              'cache-control': 'public, max-age=86400',
              'content-length': String(new TextEncoder().encode(cuerpo).length),
              'x-ve-generada': String(listaMemoria.cuando),
            } });
            await cache.put(LISTA_CACHE_CLAVE, guardable).catch(() => {});
          }
          return cuerpo;
        } finally { if (listaRefrescando === mio) listaRefrescando = null; }
      })();
      listaRefrescando = mio;
      // Que termine aunque quien la pidió cierre la app a mitad.
      ctx?.waitUntil?.(mio.promesa.catch(() => {}));
    }
    return listaRefrescando.promesa;
  };
  // 1) Cache API del borde (en workers.dev no persiste: verificado en
  // vivo 2026-12-11, siempre miss; con dominio propio sí serviría).
  if (cache) {
    let guardada = null;
    try { guardada = await cache.match(LISTA_CACHE_CLAVE); } catch { guardada = null; }
    if (guardada) {
      const generada = Number(guardada.headers.get('x-ve-generada')) || 0;
      const cuerpo = await guardada.text();
      listaMemoria = { env, cuando: generada, cuerpo };
      if (Date.now() - generada > LISTA_FRESCA_MS && ctx?.waitUntil) {
        ctx.waitUntil(refrescar().catch(() => {}));
        return respuesta(cuerpo, 'stale', generada);
      }
      return respuesta(cuerpo, 'hit', generada);
    }
  }
  // 2) Memoria del isolate: el respaldo que sí funciona en workers.dev.
  // Fresca <20 s se sirve tal cual; vieja se sirve igual y se regenera en
  // fondo. Las mutaciones la invalidan en su isolate; en otro isolate la
  // vejez máxima es LISTA_FRESCA_MS + un refresco.
  if (listaMemoria && listaMemoria.env === env) {
    const { cuando, cuerpo } = listaMemoria;
    if (Date.now() - cuando > LISTA_FRESCA_MS && ctx?.waitUntil) {
      ctx.waitUntil(refrescar().catch(() => {}));
      return respuesta(cuerpo, 'stale-memoria', cuando);
    }
    return respuesta(cuerpo, 'hit-memoria', cuando);
  }
  // Si el refresco que ya estaba en marcha no responde (su petición se cortó),
  // se genera aparte en vez de esperar para siempre.
  const ajeno = listaRefrescando;
  let cuerpo = await Promise.race([refrescar(), ...(ajeno ? [esperar(ESPERA_TURNO_MS).then(() => null)] : [])]);
  if (cuerpo === null) { if (listaRefrescando === ajeno) listaRefrescando = null; cuerpo = await refrescar(); }
  return respuesta(cuerpo, 'miss', listaMemoria?.cuando || Date.now());
}

// --- API -------------------------------------------------------------------
export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    // Ids con encodeURIComponent (Estados/DJ, 2026-12-15): el «:» de
    // sp:…/yt:… llega como %3A y las rutas esperan el id crudo. Solo se
    // deshace ese carácter; el resto del pathname queda como vino (una
    // carpeta con «:» codificado se lee igual tras su decodeURIComponent).
    const p = url.pathname.replace(/%3A/gi, ':');
    const extra = p.startsWith('/api/') || p.startsWith('/video/') || p.startsWith('/momento/') || p.startsWith('/miniatura/') ? CORS : {};
    // HEAD (arreglo MEDIA 2026-12-11): las rutas de lectura (/, lista,
    // video, audio, parte, miniatura, momento y su audio) atienden HEAD
    // como GET sin cuerpo; conCabeceras quita el cuerpo conservando
    // estado y cabeceras (content-length incluido).
    const esLectura = req.method === 'GET' || req.method === 'HEAD';
    const conCabeceras = (res) => {
      const h = new Headers(res.headers);
      for (const [k, v] of Object.entries({ ...SEGURIDAD, ...extra })) h.set(k, v);
      return new Response(req.method === 'HEAD' ? null : res.body, { status: res.status, headers: h });
    };
    try {
      if (req.method === 'OPTIONS' && (p.startsWith('/api/') || p.startsWith('/video/') || p.startsWith('/momento/') || p.startsWith('/miniatura/')))
        return conCabeceras(new Response('', { status: 204 }));
      let res = null;
      if ((p === '/' || p === '/index.html') && esLectura)
        res = new Response(PAGINA, { headers: { 'content-type': 'text/html;charset=utf-8', 'cache-control': 'no-store', 'content-length': String(new TextEncoder().encode(PAGINA).length) } });
      else if (p === '/sw.js' && req.method === 'GET')
        res = new Response(SW, { headers: { 'content-type': 'application/javascript;charset=utf-8', 'cache-control': 'no-store' } });
      else if (p === '/manifest.webmanifest' && req.method === 'GET')
        res = json({ name: 'Videos para estudiar', short_name: 'Videos estudio', display: 'standalone', start_url: '/', icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }, { src: '/icon-180.png', sizes: '180x180', type: 'image/png' }, { src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png' }] });
      else if ((p === '/icon-180.png' || p === '/icon-192.png' || p === '/icon-512.png') && req.method === 'GET')
        res = new Response(Uint8Array.from(atob(ICONOS_PNG[p.slice(6, -4)]), (c) => c.charCodeAt(0)), { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=86400' } });
      else if (p === '/icon.svg' && req.method === 'GET')
        res = new Response('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#7a5af8"/><path d="M26 20l18 12-18 12z" fill="#fff"/></svg>', { headers: { 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=86400' } });
      else if (p === '/api/estado' && req.method === 'GET')
        res = json({ ok: true, app: 'videos-estudio', version: VE_VERSION, maxDuracionSeg: MAX_DURACION_SEG, maxBytes: MAX_BYTES, maxParteBytes: MAX_PARTE_BYTES });
      else if (p === '/api/lista' && esLectura) {
        // Export por carpeta (H5, 2026-12-12): ?carpeta=Cursos devuelve
        // solo los videos de esa carpeta, con la misma forma de
        // respuesta ({ok, videos, carpetas}; los conteos de `carpetas`
        // siguen completos). Sin el parámetro, la lista entera como
        // siempre. El filtro se aplica sobre el cuerpo ya generado
        // (caché incluida) sin envenenarla: la copia guardada sigue
        // siendo la lista completa.
        const carpetaParam = url.searchParams.get('carpeta');
        const limiteParam = url.searchParams.get('limite');
        const audiosParam = url.searchParams.get('audios') === '1';
        if (carpetaParam === null && limiteParam === null && !audiosParam) {
          res = await responderLista(env, ctx);
        } else {
          const carpeta = carpetaParam === null ? null : normalizarCarpeta(carpetaParam);
          if (carpetaParam !== null && !carpeta) return conCabeceras(error(400, 'La carpeta no es válida (1–40 caracteres, sin / ni \\).'));
          const completa = await responderLista(env, ctx);
          const datos = JSON.parse(await completa.text());
          if (audiosParam) {
            // Audios de música para Estados/DJ (2026-12-15): mismo criterio
            // que el cliente aplicaba sobre la lista completa, pero en
            // servidor, para paginar de 60 en 60 sin bajar miles de
            // registros al teléfono. `conteos` va antes de carpeta/q: el
            // selector de género muestra el catálogo entero siempre.
            const GENEROS_AUDIOS = new Set(['Pop', 'Electrónica', 'Bachata',
              'Urbano - Reguetón', 'Brasileño - Sertanejo', 'Rap - Hip hop',
              'Regional mexicano', 'Lo-fi - Chill', 'Balada - Romántica',
              'Cumbia', 'Rock', 'Salsa', 'Me gusta', 'Otros']);
            const sinAcentos = (t) => String(t || '').normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '').toLowerCase();
            datos.videos = (datos.videos || [])
              .filter((v) => v.estado === 'listo' && v.tieneAudio && !v.audioSinAudio
                && v.carpeta !== 'Cursos'
                && (v.soloAudio || GENEROS_AUDIOS.has(v.carpeta)))
              .map((v) => ({ ...v, carpeta: v.carpeta || 'Otros' }));
            const conteosDe = (lista) => {
              const mapa = new Map();
              for (const v of lista) {
                const c = mapa.get(v.carpeta) || { nombre: v.carpeta, conteo: 0, duracion: 0 };
                c.conteo += 1;
                c.duracion += v.duracionAudioSeg || v.duracionSeg || 0;
                mapa.set(v.carpeta, c);
              }
              return [...mapa.values()];
            };
            datos.conteos = conteosDe(datos.videos);
            const qAudios = sinAcentos((url.searchParams.get('q') || '').slice(0, 100)).trim();
            if (qAudios) datos.videos = datos.videos.filter((v) =>
              sinAcentos(v.titulo).includes(qAudios)
              || sinAcentos(v.carpeta).includes(qAudios));
            // Conteos tras la búsqueda (antes de carpeta): las tarjetas
            // de género del DJ con ?q= muestran solo lo que coincide.
            datos.conteosFiltro = conteosDe(datos.videos);
            // ?ids=a,b,c: favoritos/recientes/más escuchadas del DJ (ids
            // de este navegador) sin bajar el catálogo; tope 200.
            const idsParam = url.searchParams.get('ids');
            if (idsParam !== null) {
              const ids = new Set(idsParam.split(',').map((s) => s.trim().slice(0, 128))
                .filter(Boolean).slice(0, 200));
              datos.videos = datos.videos.filter((v) => ids.has(v.id));
            }
            const ordenAudios = url.searchParams.get('orden');
            const porTitulo = (a, b) => (a.titulo || '').localeCompare(b.titulo || '', 'es');
            datos.videos.sort(ordenAudios === 'recientes'
              ? (a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')) || porTitulo(a, b)
              : ordenAudios === 'az' ? porTitulo
              : ordenAudios === 'duracion'
                ? (a, b) => (b.duracionAudioSeg || b.duracionSeg || 0)
                  - (a.duracionAudioSeg || a.duracionSeg || 0) || porTitulo(a, b)
                : (a, b) => a.carpeta.localeCompare(b.carpeta, 'es') || porTitulo(a, b));
          }
          if (carpetaParam !== null) datos.videos = (datos.videos || []).filter((v) => v.carpeta === carpeta);
          datos.total = (datos.videos || []).length;
          // Con ?audios=1 siempre se pagina: sin ?limite= explícito el
          // defecto seguro es 60 (la página de Estados/DJ), nunca la
          // lista completa. Sin audios, como siempre (export carpeta).
          if (limiteParam !== null || audiosParam) {
            const limiteL = limiteParam === null ? 60
              : Math.min(1000, Math.max(1, parseInt(limiteParam, 10) || 100));
            const desdeL = Math.max(0, parseInt(url.searchParams.get('desde') || '0', 10) || 0);
            datos.videos = datos.videos.slice(desdeL, desdeL + limiteL);
            datos.desde = desdeL; datos.limite = limiteL;
            datos.siguiente = desdeL + limiteL < datos.total ? desdeL + limiteL : null;
          }
          const cuerpo = JSON.stringify(datos);
          const h = new Headers(completa.headers);
          h.set('content-length', String(new TextEncoder().encode(cuerpo).length));
          res = new Response(cuerpo, { status: completa.status, headers: h });
        }
      } else if (p === '/api/cola' && req.method === 'GET') {
        const admin = exigirAdmin(req, env); if (admin) return conCabeceras(admin);
        const todas = await listarColaLigera(env, ctx);
        const estadoQ = url.searchParams.get('estado');
        const filtradas = estadoQ ? todas.filter((c) => c.estado === estadoQ) : todas;
        const limiteQ = Math.min(1000, Math.max(1, parseInt(url.searchParams.get('limite') || '1000', 10) || 1000));
        const desdeQ = Math.max(0, parseInt(url.searchParams.get('desde') || '0', 10) || 0);
        const paginaQ = filtradas.slice(desdeQ, desdeQ + limiteQ);
        res = json({ ok: true, cola: paginaQ, total: filtradas.length, desde: desdeQ, limite: limiteQ, siguiente: desdeQ + limiteQ < filtradas.length ? desdeQ + limiteQ : null });
      } else if (p === '/api/cola' && req.method === 'POST') {
        const admin = exigirAdmin(req, env); if (admin) return conCabeceras(admin);
        const body = await leerJson(req);
        // Modo inválido (lote mejoras §5a): 'video' | 'solo-audio' |
        // 'guardar'; cualquier otro valor es 400 (no cae a 'video').
        if (body?.modo !== undefined && body.modo !== 'video' && body.modo !== 'solo-audio' && body.modo !== 'guardar')
          return conCabeceras(error(400, 'El modo debe ser video, solo-audio o guardar.'));
        // Varios enlaces a la vez (lote calidad 2026-12-10): {urls: [...]}
        // — una por línea en el formulario. Responde conteos, no 201/409
        // por video: {agregadas, duplicadas, invalidas, ids, dispatch}.
        if (Array.isArray(body?.urls)) return conCabeceras(await agregarVarios(env, body));
        // Carpeta Cursos explícita: cualquier https vale como curso
        // externo cu: (extraerCurso; la carpeta manda sobre el modo).
        // Sin ella, extraerVideo y los rechazos de siempre.
        const carpetaPedida = normalizarCarpeta(body?.carpeta);
        const v = carpetaPedida === CARPETA_CURSOS ? extraerCurso(body?.url) : extraerVideo(body?.url);
        if (!v) {
          // Historias: mensaje propio, porque el fallo no es «enlace mal
          // escrito» sino «eso necesita iniciar sesión» (lote IG 2026-12-10).
          if (esHistoriaInstagram(body?.url)) return conCabeceras(error(400, 'Pega el enlace de una historia de Instagram: instagram.com/stories/<usuario>/ o /stories/<usuario>/<id>/.'));
          const motivoRechazo = motivoEnlaceRechazado(body?.url);
          if (motivoRechazo) return conCabeceras(error(400, motivoRechazo));
          if (typeof body?.url === 'string' && /spotify\.com|spotify:/.test(body.url)) return conCabeceras(error(400, 'Pega el enlace de una canción, un álbum, una lista o un episodio de Spotify.'));
          return conCabeceras(error(400, carpetaPedida === CARPETA_CURSOS ? 'Ese enlace no vale para Cursos: pega un enlace https válido (sin credenciales en la URL).' : 'Ese enlace no es válido. Vale YouTube, Instagram, Facebook, TikTok, Vimeo, Dailymotion, Archive.org, TED, X, Reddit, Twitch (VOD/clip), Spotify, SoundCloud y cursos (Khan, TED-Ed, Coursera, edX, listas). Para guardar una web genérica, elige la carpeta Cursos.'));
        }
        // Modos (lote mejoras 2026-12-10): 'video' | 'solo-audio' |
        // 'guardar' (ver normalizarModo); soloAudio: true sigue valiendo
        // como alias de 'solo-audio'.
        const modo = normalizarModo(body);
        // Spotify (lote mejoras §5c): con modo 'video' se fuerza a
        // solo-audio; la respuesta lo avisa (forzadoSoloAudio). Con modo
        // 'guardar' se guarda en el historial sin resolver nada.
        const forzadoSoloAudio = esSoloAudioForzado(v.origen) && modo === 'video';
        const id = v.id;
        return conCabeceras(await withLock(id, async () => {
          // Cursos (corrección 2026-12-12): guardar y ver en la
          // app (carpeta Cursos, estado externo), nunca cola ni descarga.
          if (v.curso) {
            const [guardado] = await guardarCursos(env, [{ v, titulo: body?.titulo }]);
            if (!guardado) return json({ ok: true, agregadas: 0, duplicadas: 1, invalidas: [], ids: [], guardadas: 0 });
            return json({ ok: true, id, origen: v.origen, curso: true, guardado: true, agregadas: 1, duplicadas: 0, invalidas: [], ids: [id], guardadas: 1 }, 201);
          }
          const indice = await leerIndice(env);
          const enIndice = indice.videos.find((v) => v.id === id);
          const enCola = await leerCola(env, id);
          // Modo 'guardar' (lote mejoras §5a): no crea cola ni índice ni
          // dispara nada; solo escribe el historial con guardado:true y
          // visto:true. Responde 200 con conteos como el alta múltiple
          // (no 409): si ya está en el historial o en la lista, cuenta
          // como duplicada.
          if (modo === 'guardar') {
            const enLista = (enIndice && enIndice.estado === 'listo') || (enCola && (enCola.estado === 'pendiente' || enCola.estado === 'descargando' || enCola.estado === 'listo'));
            if (enLista || (await leerHistorial(env, id)))
              return json({ ok: true, agregadas: 0, duplicadas: 1, invalidas: [], ids: [], guardadas: 0 });
            const ahora = new Date().toISOString();
            const carpetaGuardar = normalizarCarpeta(body.carpeta) || CARPETA_DEFECTO;
            const titulo = v.origen === 'youtube' ? await tituloOEmbed(v.url) : null;
            await mutarHistorial(env, id, (h) => h ? null : { id, origen: v.origen, url: v.url, titulo, duracionSeg: null, tamano: null, calidad: null, carpeta: carpetaGuardar, primeraVez: ahora, ultimaVez: ahora, veces: 1, visto: true, ultimoVisto: ahora, guardado: true });
            return json({ ok: true, id, origen: v.origen, guardado: true, agregadas: 1, duplicadas: 0, invalidas: [], ids: [id], guardadas: 1 }, 201);
          }
          // 'descargando' también duplica: un video a mitad de descarga ya
          // está en la lista; re-añadirlo lo devolvería a pendiente y la
          // siguiente corrida lo descargaría dos veces.
          if ((enIndice && enIndice.estado === 'listo') || (enCola && (enCola.estado === 'pendiente' || enCola.estado === 'descargando' || enCola.estado === 'listo')))
            return error(409, 'Ese video ya está en la lista.', { id, duplicado: true });
          // Historial (lote 2026-12-10): si no está en la lista pero ya se
          // descargó antes, no se encola nada, no se quita la lápida y no
          // se dispara: 409 con enHistorial para que el cliente pregunte.
          // Un video en error en la lista no pregunta (el error no genera
          // historial y su reintento es el camino normal). Con
          // repetidoConfirmado se salta el chequeo y se encola de nuevo.
          const enError = enCola?.estado === 'error' || enIndice?.estado === 'error';
          if (!enError && body.repetidoConfirmado !== true) {
            const h = await leerHistorial(env, id);
            if (h) return error(409, 'Ya descargaste este video antes.', { id, duplicado: true, enHistorial: true, historial: resumenHistorial(h) });
          }
          // Carpeta: la del cuerpo si viene válida (override manual); si no,
          // la que ya tenía (re-añadir un error conserva su carpeta); si no
          // tenía, la automática por origen (lote 2026-12-10: YouTube /
          // Instagram / Facebook; antes caía a 'General'). Así el botón
          // «Reintentar» de la tarjeta de error (que re-añade por aquí)
          // conserva calidad y carpeta, y resetea intentos a 0.
          const carpetaNueva = normalizarCarpeta(body.carpeta);
          const carpeta = carpetaNueva || (enError ? carpetaODefecto(enCola?.carpeta || enIndice?.carpeta) : carpetaParaVideo(v));
          await asegurarCarpeta(env, carpeta);
          // Calidad: si el cuerpo trae una válida se usa; si no trae o trae
          // una inválida, se conserva la anterior (en un alta nueva no hay
          // anterior y vale 720p).
          const calidad = body.calidad && CALIDADES.includes(body.calidad) ? body.calidad : normalizarCalidad(enCola?.calidad || enIndice?.calidad);
          // Solo audio (lote 2026-12-10): si el cuerpo lo trae se usa; si
          // no, se conserva el anterior (un Reintentar de un solo-audio
          // sigue siendo solo-audio; un alta nueva sin él es video).
          // Spotify (lote mejoras): siempre solo-audio (forzado arriba).
          const soloAudio = forzadoSoloAudio || modo === 'solo-audio' || (body.soloAudio !== undefined ? body.soloAudio === true : Boolean(enCola?.soloAudio || enIndice?.soloAudio));
          const entrada = { id, url: v.url, origen: v.origen, estado: 'pendiente', fecha: new Date().toISOString(), intentos: 0, calidad, carpeta, ...(soloAudio ? { soloAudio: true } : {}), ...(v.serie ? { serie: true } : {}), ...(v.historia ? { historia: true, prioridad: 'alta', ...(v.usuario ? { autorUsuario: v.usuario } : {}) } : {}), ...(v.origen === 'spotify' ? { spotifyUrl: body.url, intentoBusqueda: intentoBusquedaSpotify(enCola, enIndice), ...(parseSpotify(body.url)?.tipo ? { spotifyTipo: parseSpotify(body.url).tipo } : {}) } : {}) };
          // Re-añadir es un ciclo nuevo: intentos queda en 0 (si se conservara,
          // un video con VE_ERROR_MAX_RUNS corridas fallidas quedaría bloqueado
          // aunque el usuario lo vuelva a pedir).
          if (enCola?.estado === 'error') { entrada.titulo = enCola.titulo; }
          // Reintentar conserva las partes ya subidas (lote partes 2026-12-10):
          // la siguiente corrida las reutiliza sin re-descargarlas.
          if (enCola?.estado === 'error' && Array.isArray(enCola.partes) && enCola.partes.length) entrada.partes = enCola.partes;
          if (enIndice?.estado === 'error') entrada.titulo = enIndice.titulo;
          // Volver a añadir quita la lápida: el usuario lo quiere de nuevo y
          // un /listo o /error tardío del intento anterior ya no debe bloquear.
          await quitarLapida(env, id);
          // Si justo ahora otro lo encoló o el corredor lo tomó, manda eso.
          const vm = corredorVm(env);
          if (vm) entrada.ultimoIntento = intentoDe(vm);
          if (!(await mutarCola(env, id, (actual) => actual && ['pendiente', 'descargando', 'listo'].includes(actual.estado) ? null : entrada)))
            return error(409, 'Ese video ya está en la lista.', { id, duplicado: true });
          // Disparo inmediato: el descargador arranca sin esperar la corrida
          // de 30 min. Se espera el intento (máx. ~5 s) para poder contarlo
          // en la respuesta; si falla o el freno lo salta, el enqueue sigue
          // siendo 201 y la corrida lo toma como respaldo.
          const d = await dispararDescargador(env);
          // M1: anotar el intento en la cola (fail-open) para que la tarjeta
          // muestre el último intento también tras recargar.
          if (!vm) await registrarIntentoDisparo(env, id, d);
          return json({ ok: true, id, origen: v.origen, estado: 'pendiente', ...(soloAudio ? { soloAudio: true } : {}), dispatch: d.estado, ...(forzadoSoloAudio ? { forzadoSoloAudio: true } : {}), ...(d.motivo ? { motivo: d.motivo } : {}) }, 201);
        }));
      } else if (p === '/api/migracion/carpetas-por-origen' && req.method === 'POST') {
        // Migración única a carpetas por origen (lote 2026-12-10): mueve
        // a su carpeta por origen los videos que están en 'General' (los
        // 7 de YouTube existentes van a 'YouTube'). Idempotente: una
        // segunda llamada mueve 0. Solo admin.
        const admin = exigirAdmin(req, env); if (admin) return conCabeceras(admin);
        res = json({ ok: true, ...(await migrarCarpetasPorOrigen(env)) });
      } else if (p === '/api/limpieza' && req.method === 'POST') {
        const admin = exigirAdmin(req, env); if (admin) return conCabeceras(admin);
        res = json(await limpiarLapidas(env));
      } else if (p === '/api/carpetas' && req.method === 'GET') {
        // Pública (como /api/lista): carpetas con conteos para el filtro.
        const indice = await leerIndice(env);
        const cola = await listarColaLigera(env, ctx);
        const videos = fusionarLista(indice, cola);
        res = json({ ok: true, carpetas: carpetasConConteos(videos, await leerCarpetas(env)) });
      } else if (p === '/api/carpetas' && req.method === 'POST') {
        const admin = exigirAdmin(req, env); if (admin) return conCabeceras(admin);
        const body = await leerJson(req);
        const nombre = normalizarCarpeta(body?.nombre);
        if (!nombre) return conCabeceras(error(400, 'El nombre de la carpeta no es válido (1–40 caracteres, sin / ni \\).'));
        if (nombre === CARPETA_DEFECTO) return conCabeceras(error(409, 'Esa carpeta ya existe.'));
        const creado = await mutarCarpetas(env, (lista) => {
          if (lista.some((c) => c.nombre === nombre)) return false;
          lista.push({ nombre, fecha: new Date().toISOString() });
          return true;
        });
        if (!creado) return conCabeceras(error(409, 'Esa carpeta ya existe.'));
        res = json({ ok: true, carpeta: nombre }, 201);
      } else if (p === '/api/carpetas/renombrar' && req.method === 'POST') {
        const admin = exigirAdmin(req, env); if (admin) return conCabeceras(admin);
        const body = await leerJson(req);
        const actual = normalizarCarpeta(body?.actual);
        const nuevo = normalizarCarpeta(body?.nuevo);
        if (!actual || !nuevo) return conCabeceras(error(400, 'El nombre actual y el nuevo deben ser válidos (1–40 caracteres, sin / ni \\).'));
        if (actual === CARPETA_DEFECTO) return conCabeceras(error(400, 'La carpeta General no se puede renombrar.'));
        if (nuevo === CARPETA_DEFECTO) return conCabeceras(error(409, 'Ya existe una carpeta con ese nombre.'));
        if (nuevo === actual) return conCabeceras(error(409, 'Ya existe una carpeta con ese nombre.'));
        // En tres pasos que se pueden repetir si se corta: la nueva entra
        // marcada con `desde`, se mueven los videos, y al final sale la vieja.
        // Repetir la misma petición sigue donde iba.
        const suelta = async () => (await leerIndice(env)).videos.some((v) => carpetaODefecto(v.carpeta) === actual) || (await listarColaLigera(env, ctx)).some((c) => c.carpeta === actual);
        const haySuelta = (await leerCarpetas(env)).some((c) => c.nombre === actual) || await suelta();
        let r = 'ok';
        await mutarCarpetas(env, (lista) => {
          r = 'ok';
          const i = lista.findIndex((c) => c.nombre === actual), destino = lista.find((c) => c.nombre === nuevo);
          if (i < 0 && !haySuelta) { r = 'no-existe'; return false; }
          if (destino && destino.desde !== actual) { r = 'existe'; return false; }
          if (destino) return false; // ya iba a medias
          lista.splice(i < 0 ? lista.length : i, 0, { nombre: nuevo, fecha: lista[i]?.fecha || new Date().toISOString(), desde: actual });
          return true;
        });
        if (r === 'no-existe') return conCabeceras(error(404, 'Esa carpeta no existe.'));
        if (r === 'existe') return conCabeceras(error(409, 'Ya existe una carpeta con ese nombre.'));
        const pendientes = await moverVideos(env, ctx, actual, nuevo);
        if (!pendientes) await mutarCarpetas(env, (lista) => {
          const i = lista.findIndex((c) => c.nombre === actual), destino = lista.find((c) => c.nombre === nuevo);
          if (i >= 0) lista.splice(i, 1);
          if (destino) delete destino.desde;
          return i >= 0 || Boolean(destino);
        });
        res = json({ ok: true, actual, nuevo, ...(pendientes ? { pendientes } : {}) });
      } else if (/^\/api\/carpetas\/[^/]+$/.test(p) && req.method === 'DELETE') {
        const admin = exigirAdmin(req, env); if (admin) return conCabeceras(admin);
        let crudo = '';
        try { crudo = decodeURIComponent(p.slice('/api/carpetas/'.length)); } catch { /* % mal formado: no es un nombre */ }
        const nombre = normalizarCarpeta(crudo);
        if (!nombre) return conCabeceras(error(400, 'El nombre de la carpeta no es válido.'));
        if (nombre === CARPETA_DEFECTO) return conCabeceras(error(400, 'La carpeta General no se puede eliminar.'));
        const registrada = (await leerCarpetas(env)).some((c) => c.nombre === nombre);
        if (!registrada && !(await leerIndice(env)).videos.some((v) => v.carpeta === nombre) && !(await listarColaLigera(env, ctx)).some((c) => c.carpeta === nombre))
          return conCabeceras(error(404, 'Esa carpeta no existe.'));
        // Sus videos pasan a 'General' (no se borra ningún video) y solo
        // entonces sale la carpeta: si se corta, sigue en la lista y se puede
        // repetir. Con muchos videos faltan `pendientes` y la app repite.
        const pendientes = await moverVideos(env, ctx, nombre, CARPETA_DEFECTO);
        if (pendientes) return conCabeceras(json({ ok: true, carpeta: nombre, borrada: false, pendientes }));
        await mutarCarpetas(env, (lista) => {
          const i = lista.findIndex((c) => c.nombre === nombre);
          if (i < 0) return false;
          lista.splice(i, 1);
          return true;
        });
        res = json({ ok: true, carpeta: nombre, borrada: true });
      } else if (/^\/api\/videos\/(?:igs:|bc:|ig:|fb:|sp:|tt:|vm:|dm:|ar:|ted:|x:|rd:|tw:|sc:|ka:|co:|ex:|pl:|cu:)?[A-Za-z0-9_-]{1,64}\/carpeta$/.test(p) && req.method === 'POST') {
        // Patrón de id en las rutas de vídeo (y en videosGuardados() de
        // la página): id de YouTube (11 caracteres, sin prefijo), de
        // Instagram ('ig:' + shortcode de 1–64), de Facebook ('fb:' + id
        // numérico o código fb.watch) o de Spotify ('sp:' + id de 22;
        // ver namespacing en util.js).
        // Las rutas de historial llevan el mismo patrón: un vídeo de IG
        // o FB también se marca visto y se quita del historial (lote IG,
        // lote FB).
        const admin = exigirAdmin(req, env); if (admin) return conCabeceras(admin);
        const id = p.split('/')[3];
        const body = await leerJson(req);
        const carpeta = normalizarCarpeta(body?.carpeta);
        if (!carpeta) return conCabeceras(error(400, 'La carpeta no es válida (1–40 caracteres, sin / ni \\).'));
        const enLaCola = await leerCola(env, id);
        if (!enLaCola && !(await leerIndice(env)).videos.some((v) => v.id === id)) return conCabeceras(error(404, 'Ese video no está en la lista.'));
        await asegurarCarpeta(env, carpeta);
        // Primero la cola y luego el índice, tal como estén en cada momento:
        // el video puede quedar listo (y entrar al índice) entre medias.
        await mutarCola(env, id, (c) => c && { ...c, carpeta });
        await withIndice(() => actualizarIndice(env, (doc) => {
          const v = doc.videos.find((x) => x.id === id);
          if (!v || v.carpeta === carpeta) return false;
          v.carpeta = carpeta;
          return true;
        }, (releido) => releido.videos.find((x) => x.id === id)?.carpeta === carpeta));
        res = json({ ok: true, id, carpeta });
      } else if (p === '/api/historial' && req.method === 'GET') {
        // Vista de historial (lote 2026-12-10): todos los videos que alguna
        // vez quedaron listos. R2 puede tardar en reflejar una entrada
        // recién escrita en un listado; eso solo afecta a esta vista (el
        // chequeo al agregar usa GET por clave exacta, no list()).
        // Paginado desde 2026-12-21 (?cursor=&limite=, tope 400): leer las
        // ~2,900 entradas en una petición reventaba los subrequests del
        // Worker (500/timeout). `siguiente` es el cursor de la próxima
        // página o null; la vista acumula y ordena por ultimaVez desc.
        const admin = exigirAdmin(req, env); if (admin) return conCabeceras(admin);
        const { historial, truncado, siguiente } = await listarHistorial(env, url.searchParams.get('cursor'), url.searchParams.get('limite'));
        res = json({ ok: true, historial: historial.map((h) => ({ id: h.id, titulo: h.titulo || ('Video ' + h.id), ultimaVez: h.ultimaVez || null, veces: Number(h.veces) || 1, visto: h.visto === true, origen: h.origen || origenDeId(h.id), calidad: h.calidad || null, carpeta: h.carpeta || null, soloAudio: h.soloAudio === true, guardado: h.guardado === true, duracionSeg: h.duracionSeg ?? null, tamano: h.tamano ?? null })), total: historial.length, siguiente, ...(truncado ? { truncado: true } : {}) });
      } else if (/^\/api\/historial\/(?:igs:|bc:|ig:|fb:|sp:|tt:|vm:|dm:|ar:|ted:|x:|rd:|tw:|sc:|ka:|co:|ex:|pl:|cu:)?[A-Za-z0-9_-]{1,64}\/visto$/.test(p) && req.method === 'POST') {
        // Marcar visto al reproducir (lote 2026-12-10). Idempotente: ver el
        // mismo video 5 veces deja visto=true y actualiza ultimoVisto; no
        // hay contador de reproducciones en v1. Si no hay entrada (video
        // listo anterior a la semilla), se crea la mínima desde el índice
        // en vez de 404: perder un "visto" sería peor que crearla.
        const admin = exigirAdmin(req, env); if (admin) return conCabeceras(admin);
        const id = p.split('/')[3];
        const ahora = new Date().toISOString();
        const vista = await mutarHistorial(env, id, (previa) => previa && { ...previa, visto: true, ultimoVisto: ahora });
        if (!vista) {
          const enIndice = (await leerIndice(env)).videos.find((v) => v.id === id);
          if (!enIndice) return conCabeceras(error(404, 'Ese video no está en la lista.'));
          await mutarHistorial(env, id, (previa) => ({ ...(previa || { id, origen: origenDeId(id), url: enIndice.url || urlCanonica(origenDeId(id), id), titulo: enIndice.titulo || ('Video ' + id), duracionSeg: enIndice.duracionSeg ?? null, tamano: enIndice.tamano ?? null, calidad: enIndice.calidad || '720p', carpeta: carpetaODefecto(enIndice.carpeta), primeraVez: enIndice.fecha || ahora, ultimaVez: enIndice.fecha || ahora, veces: 1 }), visto: true, ultimoVisto: ahora }));
        }
        res = json({ ok: true, id, visto: true });
      } else if (/^\/api\/historial\/(?:igs:|bc:|ig:|fb:|sp:|tt:|vm:|dm:|ar:|ted:|x:|rd:|tw:|sc:|ka:|co:|ex:|pl:|cu:)?[A-Za-z0-9_-]{1,64}$/.test(p) && req.method === 'DELETE') {
        // Quitar del historial: borra solo historial/<id>.json. No toca
        // índice, cola, mp4, miniatura, caché SW ni lápidas. Tras esto el
        // re-pegado ya no pregunta.
        const admin = exigirAdmin(req, env); if (admin) return conCabeceras(admin);
        const id = p.split('/')[3];
        if (!(await leerHistorial(env, id))) return conCabeceras(error(404, 'Ese video no está en el historial.'));
        await env.MEDIOS.delete(`historial/${id}.json`);
        res = json({ ok: true, id, borrado: true });
      } else if (/^\/api\/videos\/(?:igs:|bc:|ig:|fb:|sp:|tt:|vm:|dm:|ar:|ted:|x:|rd:|tw:|sc:|ka:|co:|ex:|pl:|cu:)?[A-Za-z0-9_-]{1,64}\/(listo|error|progreso)$/.test(p) && req.method === 'POST') {
        const admin = exigirAdmin(req, env); if (admin) return conCabeceras(admin);
        const id = p.split('/')[3], accion = p.split('/')[4];
        const body = await leerJson(req) || {};
        if (accion === 'progreso') {
          // Liberar (2026-12-14, circuito timeout/bot-check): el
          // descargador devuelve el ítem a pendiente SIN gastar intentos
          // (no es /error: intentos y motivo quedan como estaban). Solo
          // desde descargando/pendiente/error; un listo no se toca.
          if (body.liberar === true) {
            if (await hayLapida(env, id)) return conCabeceras(error(410, 'Ese video fue borrado de la lista.'));
            let habia = false;
            const colaLib = await mutarCola(env, id, (c) => {
              habia = Boolean(c);
              if (!c || c.estado === 'listo') return null;
              const { porcentaje, actualizado, corrida, ...resto } = c;
              return { ...resto, estado: 'pendiente' };
            });
            if (!habia) return conCabeceras(error(404, 'Ese video no está en la cola.'));
            if (!colaLib) return conCabeceras(error(409, 'Ese video ya quedó listo.'));
            res = json({ ok: true, id, estado: 'pendiente', liberado: true });
            return conCabeceras(res);
          }
          // El descargador reporta el % de descarga. porcentaje null = se está
          // descargando pero no se conoce el tamaño total (sin %).
          const pct = body.porcentaje;
          if (!(pct === null || (typeof pct === 'number' && Number.isFinite(pct) && pct >= 0 && pct <= 100)))
            return conCabeceras(error(400, 'El porcentaje debe ser un número entre 0 y 100, o null.'));
          // Partes ya subidas (lote partes 2026-12-10): el descargador las
          // manda tras subir cada parte para que la entrada de cola las
          // recuerde y la siguiente corrida las reutilice sin re-descargar.
          // Validación ligera (la estricta es la de /listo): array de
          // objetos con n, archivo, duracionSeg, tamano e inicioSeg.
          let partesSubidas = null;
          if (body.partes !== undefined) {
            if (!Array.isArray(body.partes)) return conCabeceras(error(400, 'Las partes deben ser un array.'));
            partesSubidas = [];
            for (const p of body.partes) {
              if (!p || typeof p !== 'object' || !Number.isInteger(p.n) || typeof p.archivo !== 'string'
                || !Number.isFinite(Number(p.duracionSeg)) || !Number.isFinite(Number(p.tamano)) || !Number.isFinite(Number(p.inicioSeg)))
                return conCabeceras(error(400, 'Cada parte necesita n, archivo, duracionSeg, tamano e inicioSeg.'));
              partesSubidas.push({ n: p.n, archivo: p.archivo, duracionSeg: Math.round(Number(p.duracionSeg)), tamano: Math.round(Number(p.tamano)), inicioSeg: Math.round(Number(p.inicioSeg)) });
            }
          }
          if (await hayLapida(env, id)) return conCabeceras(error(410, 'Ese video fue borrado de la lista.'));
          // Un reporte tardío no puede devolver a 'descargando' un video que
          // ya quedó listo: el descargador es secuencial y solo reporta lo
          // que él mismo tomó como pendiente. Un error SÍ puede volver a
          // 'descargando': es el reintento en curso (el descargador retoma
          // los errores con intentos < 3 y reporta 0 al empezar); con un
          // solo corredor secuencial no hay otro reporte que pueda colarse.
          // `tomar` (2026-12-22): la corrida aparta el ítem al empezar. La VM y
          // Actions leen la cola cada una por su lado y sin esto bajaban el
          // mismo video a la vez. Si otra corrida lo tiene vivo (reporte de
          // hace menos de 40 min) se responde 409; la misma corrida puede
          // volver a tomarlo en su reintento. Es comparar y escribir a la vez.
          const corrida = typeof body.tomar === 'string' && /^[\w-]{1,64}$/.test(body.tomar) ? body.tomar : null;
          let hay = false, cambioEstado = false, cruzaSinPorcentaje = false, ocupado = false;
          // Solo-% sin cambio de estado ni partes: no invalidar la lista
          // (el % puede ir hasta LISTA_FRESCA_MS viejo, a proposito por
          // escala), SALVO cruzar a/desde sin-% (null): servir el % viejo
          // cuando ya no hay % -o al reves- es dato falso, no solo viejo.
          const cola = await mutarCola(env, id, (c) => {
            hay = Boolean(c);
            ocupado = Boolean(corrida && c?.estado === 'descargando' && c.corrida !== corrida && Date.now() - Date.parse(c.actualizado) < DESCARGA_VIVA_MS);
            if (!c || c.estado === 'listo' || ocupado) return null;
            cambioEstado = c.estado !== 'descargando';
            cruzaSinPorcentaje = (c.porcentaje == null) !== (pct == null);
            return { ...c, estado: 'descargando', porcentaje: pct, actualizado: new Date().toISOString(),
              ...(corrida ? { corrida } : {}),
              ...camposAutor(body), // autor futuro (Ideas IG), opcional
              ...(partesSubidas !== null ? { partes: partesSubidas } : {}) };
          }, { invalidar: () => cambioEstado || partesSubidas !== null || cruzaSinPorcentaje });
          if (!hay) return conCabeceras(error(404, 'Ese video no está en la cola.'));
          if (ocupado) return conCabeceras(error(409, 'Otra corrida ya está descargando ese video.'));
          if (!cola) return conCabeceras(error(409, 'Ese video ya no se está descargando.'));
          res = json({ ok: true, id, estado: 'descargando', porcentaje: pct });
        } else if (accion === 'error') {
          // Sin guarda de 'listo' aquí, a propósito (decisión 2026-12-10):
          // el pisado /error-sobre-listo que señaló el diagnóstico solo
          // existía con dos corredores a la vez; con la cola estricta (un
          // solo corredor secuencial) no se da, y la suite P1-2 fija que
          // /error sobre un video en el índice (que es listo) actualiza el
          // índice. /progreso sí conserva su guarda 409 (listo/error).
          res = await withIndice(async () => {
            // Lápida: el video se borró mientras el descargador lo intentaba;
            // no resucitar la entrada de cola.
            if (await hayLapida(env, id)) return error(410, 'Ese video fue borrado de la lista.');
            const motivo = String(body.motivo || 'Error al descargar').slice(0, 200);
            await mutarCola(env, id, (previa) => {
              const cola = previa ? { ...previa } : { id, fecha: new Date().toISOString(), intentos: 0 };
              cola.estado = 'error'; cola.motivo = motivo;
              cola.intentos = (cola.intentos || 0) + 1; cola.fecha = cola.fecha || new Date().toISOString();
              // Limpia el % viejo: un video en error no muestra el % de su
              // descarga fallida.
              delete cola.porcentaje; delete cola.actualizado; delete cola.corrida;
              if (body.titulo) cola.titulo = String(body.titulo).slice(0, 200);
              return cola;
            });
            await actualizarIndice(env, (doc) => {
              const v = doc.videos.find((x) => x.id === id);
              if (!v) return false; // no estaba en el índice: el no-cambio es válido
              v.estado = 'error'; v.motivo = motivo; delete v.porcentaje;
              return true;
            }, (releido) => {
              const v = releido.videos.find((x) => x.id === id);
              return Boolean(v && v.estado === 'error' && v.motivo === motivo && !('porcentaje' in v));
            });
            if (await seBorroEnMedio(env, id)) return error(410, 'Ese video fue borrado de la lista.');
            return json({ ok: true, id, estado: 'error' });
          });
        } else {
          const duracionSeg = Number(body.duracionSeg), tamano = Number(body.tamano);
          const titulo = String(body.titulo || '').slice(0, 200);
          if (!titulo || !Number.isFinite(duracionSeg) || duracionSeg <= 0 || !Number.isFinite(tamano) || tamano <= 0)
            return conCabeceras(error(400, 'Faltan título, duración o tamaño del archivo.'));
          if (duracionSeg > MAX_DURACION_SEG)
            return conCabeceras(error(422, `El video dura ${fmtDuracion(duracionSeg)} y el máximo es ${fmtDuracion(MAX_DURACION_SEG)}.`));
          if (tamano > MAX_BYTES)
            return conCabeceras(error(422, `El video pesa ${fmtTamano(tamano)} y el máximo es ${fmtTamano(MAX_BYTES)}.`));
          // Audio (lote 2026-12-10): el descargador extrae el mp3 en la
          // VM y lo sube antes de este POST. `tamanoAudio` /
          // `duracionAudioSeg` son los del mp3 real; `sinAudio` dice que
          // el video no tiene pista de audio (no se reintenta el
          // backfill). Sin ninguno de los tres, el video queda listo sin
          // audio y el backfill lo genera en la siguiente corrida.
          // `soloAudio` es un alta solo-audio: no hay mp4 ni partes;
          // tamano/duracionSeg SON los del audio.
          const soloAudio = body.soloAudio === true;
          const sinAudio = body.sinAudio === true;
          let tamanoAudio = null, duracionAudioSeg = null;
          if (sinAudio && (body.tamanoAudio !== undefined || body.duracionAudioSeg !== undefined))
            return conCabeceras(error(400, 'sinAudio no se combina con tamanoAudio ni duracionAudioSeg.'));
          if (body.tamanoAudio !== undefined || body.duracionAudioSeg !== undefined) {
            tamanoAudio = Math.round(Number(body.tamanoAudio));
            duracionAudioSeg = Math.round(Number(body.duracionAudioSeg));
            if (!Number.isFinite(tamanoAudio) || tamanoAudio <= 0 || !Number.isFinite(duracionAudioSeg) || duracionAudioSeg <= 0)
              return conCabeceras(error(400, 'tamanoAudio y duracionAudioSeg deben ser números positivos.'));
          }
          if (soloAudio) {
            if (Array.isArray(body.partes) && body.partes.length)
              return conCabeceras(error(400, 'Un ítem solo-audio no lleva partes de video.'));
            if (!(await env.MEDIOS.head(`videos/${id}/audio.mp3`)))
              return conCabeceras(error(422, 'El audio no está en R2 todavía.'));
            // Sin medidas propias, el audio es el ítem: tamano y
            // duracionSeg ya son los del mp3.
            if (tamanoAudio === null) tamanoAudio = Math.round(tamano);
            if (duracionAudioSeg === null) duracionAudioSeg = Math.round(duracionSeg);
          } else if (tamanoAudio !== null) {
            if (!(await env.MEDIOS.head(`videos/${id}/audio.mp3`)))
              return conCabeceras(error(422, 'El audio no está en R2 todavía.'));
          }
          // Partes (lote partes 2026-12-10): si vienen, cada una debe estar
          // en R2, pesar menos del tope por parte (300 MiB, tope de subida
          // de wrangler) y sumar los totales. Sin `partes` es el flujo de
          // una sola parte de siempre (videos/<id>.mp4). Un solo-audio no
          // llega aquí (partes []).
          let partes = null;
          if (soloAudio) {
            partes = [];
          } else if (body.partes !== undefined) {
            if (!Array.isArray(body.partes) || !body.partes.length)
              return conCabeceras(error(400, 'Las partes deben ser un array no vacío.'));
            for (const p of body.partes) {
              const tam = Math.round(Number(p?.tamano));
              if (Number.isFinite(tam) && tam > MAX_PARTE_BYTES)
                return conCabeceras(error(422, `La parte ${Number(p?.n) || '?'} pesa ${fmtTamano(tam)} y el máximo es ${fmtTamano(MAX_PARTE_BYTES)} por parte.`));
            }
            partes = normalizarPartes(body.partes, id, duracionSeg, tamano);
            if (!partes) return conCabeceras(error(400, 'Las partes no son válidas (números, archivos, inicios o sumas).'));
            for (const p of partes) {
              if (!(await env.MEDIOS.head(p.archivo)))
                return conCabeceras(error(422, `La parte ${p.n} no está en R2 todavía.`));
            }
          } else {
            const head = await env.MEDIOS.head(`videos/${id}.mp4`);
            if (!head) return conCabeceras(error(422, 'El archivo del video no está en R2 todavía.'));
            partes = [{ n: 1, archivo: `videos/${id}.mp4`, duracionSeg: Math.round(duracionSeg), tamano: Math.round(tamano), inicioSeg: 0 }];
          }
          res = await withIndice(async () => {
            // Lápida: el video se borró mientras el descargador lo subía; el
            // mp4 ya está en R2 pero no debe volver a la lista (el descargador
            // lo borra de R2 al ver el 410).
            if (await hayLapida(env, id)) return error(410, 'Ese video fue borrado de la lista.');
            const thumb = await env.MEDIOS.head(`videos/${id}.jpg`);
            const fecha = new Date().toISOString();
            // La calidad se eligió al encolar: la cola la guarda y el
            // índice la hereda al quedar listo (si la cola no la trae
            // —video de antes del lote— vale 720p, el defecto). La
            // carpeta igual: la de la cola; sin ella, 'General'.
            const colaPrevia = await leerCola(env, id);
            // Anti-doble-conteo (historial): si el índice YA tenía este id
            // en listo, este /listo es un reintento de postListo del
            // descargador (reintenta el POST hasta 3×) y no es un ciclo
            // nuevo: solo se refrescan metadatos, sin tocar veces.
            const yaListo = (await leerIndice(env)).videos.some((v) => v.id === id && v.estado === 'listo');
            // El índice hereda origen y url de la cola (lote IG 2026-12-10):
            // sin url el botón Reintentar no podría reconstruir el enlace
            // y sin origen la tarjeta no sabría qué chip poner. En entradas
            // viejas sin origen, se deriva del id ('ig:' → instagram,
            // 'fb:' → facebook).
            const origenListo = colaPrevia?.origen || (typeof body?.origen === 'string' && body.origen ? body.origen : origenDeId(id));
            // Ítems expandidos sin entrada de cola propia (pistas de un
            // set de SoundCloud, lote fuentes 2026-12-12): el descargador
            // manda carpeta/url/calidad del contenedor en el cuerpo; la
            // cola, cuando existe, sigue mandando.
            const carpetaListo = carpetaODefecto(colaPrevia?.carpeta || body?.carpeta);
            const urlListo = colaPrevia?.url || (typeof body?.url === 'string' && body.url ? body.url : urlCanonica(origenListo, id));
            const calidadListo = normalizarCalidad(colaPrevia?.calidad || body?.calidad);
            // Audio (lote 2026-12-10): soloAudio lo manda el cuerpo o lo
            // trae la cola; tieneAudio/tamanoAudio/duracionAudioSeg solo
            // cuando el mp3 ya está en R2; sinAudio marca que no hay pista.
            // Sin campos de audio, un re-/listo conserva los del índice
            // (el mp3 viejo sigue en R2 y sigue siendo el audio de ese
            // video); con sinAudio se borran en el mutar de abajo.
            const soloAudioListo = soloAudio || colaPrevia?.soloAudio === true;
            const audioCampos = soloAudioListo
              ? { tieneAudio: true, tamanoAudio, duracionAudioSeg, audioSinAudio: false }
              : sinAudio
                ? { tieneAudio: false, audioSinAudio: true }
                : tamanoAudio !== null
                  ? { tieneAudio: true, tamanoAudio, duracionAudioSeg, audioSinAudio: false }
                  : {};
            // Autor futuro (Ideas IG): el del cuerpo manda; si no viene,
            // el que /progreso dejó en la cola. Sin ninguno, la entrada
            // no trae autor y un re-/listo conserva el del índice.
            const autorCampos = { ...camposAutor(colaPrevia), ...camposAutor(body) };
            const historiaListo = colaPrevia?.historia === true || body?.historia === true || id.startsWith('igs:');
            const entrada = { id, titulo, duracionSeg: Math.round(duracionSeg), tamano, estado: 'listo', fecha, miniatura: Boolean(thumb), calidad: calidadListo, carpeta: carpetaListo, origen: origenListo, url: urlListo, partes, soloAudio: soloAudioListo, ...(historiaListo ? { historia: true } : {}), ...audioCampos, ...autorCampos };
            await actualizarIndice(env, (doc) => {
              const i = doc.videos.findIndex((v) => v.id === id);
              // Limpia el % viejo: sin esto, un video listo conservaría el
              // porcentaje de su descarga en el índice (la mezcla lo trae).
              if (i >= 0) { const nuevo = { ...doc.videos[i], ...entrada }; delete nuevo.porcentaje; delete nuevo.actualizado; delete nuevo.audioIntentos; delete nuevo.audioMotivo; if (sinAudio) { delete nuevo.tamanoAudio; delete nuevo.duracionAudioSeg; } if ((doc.videos[i].partes?.length || 1) !== (entrada.partes?.length || 1)) { delete nuevo.tieneSubtitulos; delete nuevo.subtitulosPartes; delete nuevo.subtitulosIdioma; delete nuevo.subtitulosSinVoz; delete nuevo.subtitulosSinVozPartes; delete nuevo.subtitulosIntentos; delete nuevo.subtitulosMotivo; } doc.videos[i] = nuevo; }
              else doc.videos.push(entrada);
              return true;
            }, (releido) => {
              const v = releido.videos.find((x) => x.id === id);
              return Boolean(v && v.estado === 'listo' && !('porcentaje' in v) && !('actualizado' in v));
            });
            const cola = await mutarCola(env, id, (c) => {
              if (!c) return null;
              const { porcentaje, actualizado, corrida, partes: yaSubidas, ...resto } = c;
              return { ...resto, estado: 'listo' };
            });
            if (await seBorroEnMedio(env, id)) return error(410, 'Ese video fue borrado de la lista.');
            // Si lo movieron de carpeta mientras se registraba, el índice
            // acaba de copiar la vieja: manda la de la cola.
            const carpetaFinal = carpetaODefecto(cola?.carpeta || carpetaListo);
            if (carpetaFinal !== carpetaListo) await actualizarIndice(env, (doc) => {
              const v = doc.videos.find((x) => x.id === id);
              if (!v || v.carpeta === carpetaFinal) return false;
              v.carpeta = carpetaFinal;
              return true;
            }, (releido) => releido.videos.find((x) => x.id === id)?.carpeta === carpetaFinal);
            // Historial (lote 2026-12-10): el video quedó listo. Fail-open:
            // si R2 falla aquí, /listo sigue 200 (el hueco lo cierra el
            // re-seed de semilla-historial.mjs, idempotente). Si vuelve
            // tras borrarse, veces sube en 1 y visto/ultimoVisto se
            // conservan (haberlo visto antes no se borra por volver a
            // bajarlo). La carpeta es copia informativa del /listo.
            try {
              // Origen y url reales del vídeo (lote IG 2026-12-10): antes
              // se forzaban a YouTube y el re-pegado de un reel desde el
              // historial reconstruiría un enlace de YouTube inválido.
              const meta = { origen: origenListo, url: urlListo, titulo, duracionSeg: Math.round(duracionSeg), tamano, calidad: calidadListo, carpeta: carpetaFinal, soloAudio: soloAudioListo, ...autorCampos };
              await mutarHistorial(env, id, (previa) => !previa
                ? { id, ...meta, primeraVez: fecha, ultimaVez: fecha, veces: 1, visto: false, ultimoVisto: null }
                : yaListo ? { ...previa, ...meta }
                  : { ...previa, ...meta, ultimaVez: fecha, veces: (Number(previa.veces) || 1) + 1 });
            } catch { /* historial no guardado: /listo sigue 200 */ }
            return json({ ok: true, id, estado: 'listo' });
          });
        }
      } else if (/^\/api\/videos\/(?:igs:|bc:|ig:|fb:|sp:|tt:|vm:|dm:|ar:|ted:|x:|rd:|tw:|sc:|ka:|co:|ex:|pl:|cu:)?[A-Za-z0-9_-]{1,64}\/audio\/error$/.test(p) && req.method === 'POST') {
        // El backfill de audio no pudo con este video (2026-12-22): suma un
        // intento y a los 3 deja de contarse como trabajo, igual que los
        // subtítulos. Sin esto un mp4 roto se bajaba entero cada 5 min.
        const admin = exigirAdmin(req, env); if (admin) return conCabeceras(admin);
        const id = p.split('/')[3], body = await leerJson(req) || {};
        const motivo = String(body.motivo || 'Error al extraer el audio.').slice(0, 200);
        let intentos = 0;
        await withIndice(() => actualizarIndice(env, (doc) => {
          const v = doc.videos.find((x) => x.id === id && x.estado === 'listo');
          if (!v) return false;
          intentos = v.audioIntentos = (Number(v.audioIntentos) || 0) + 1; v.audioMotivo = motivo;
          return true;
        }, (releido) => releido.videos.find((x) => x.id === id)?.audioIntentos === intentos));
        if (!intentos) return conCabeceras(error(404, 'Ese video no está listo en la lista.'));
        res = json({ ok: true, id, audioIntentos: intentos });
      } else if (/^\/api\/videos\/(?:igs:|bc:|ig:|fb:|sp:|tt:|vm:|dm:|ar:|ted:|x:|rd:|tw:|sc:|ka:|co:|ex:|pl:|cu:)?[A-Za-z0-9_-]{1,64}\/audio\/listo$/.test(p) && req.method === 'POST') {
        // Audio de un video YA listo (lote audio 2026-12-10, backfill del
        // descargador): el mp3 ya está en R2 (lo subió el backfill tras
        // extraerlo del mp4, o ya estaba de antes) y aquí solo se registra
        // en el índice. Con {sinAudio: true} se registra que el video no
        // tiene pista de audio para no reintentarlo en cada corrida. No
        // toca el estado (sigue listo) ni el historial.
        const admin = exigirAdmin(req, env); if (admin) return conCabeceras(admin);
        const id = p.split('/')[3];
        const body = await leerJson(req);
        const sinAudio = body?.sinAudio === true;
        let tamanoAudio = null, duracionAudioSeg = null;
        if (sinAudio) {
          if (body?.tamanoAudio !== undefined || body?.duracionAudioSeg !== undefined)
            return conCabeceras(error(400, 'sinAudio no se combina con tamanoAudio ni duracionAudioSeg.'));
        } else {
          tamanoAudio = Math.round(Number(body?.tamanoAudio));
          duracionAudioSeg = Math.round(Number(body?.duracionAudioSeg));
          if (!Number.isFinite(tamanoAudio) || tamanoAudio <= 0 || !Number.isFinite(duracionAudioSeg) || duracionAudioSeg <= 0)
            return conCabeceras(error(400, 'Faltan tamanoAudio o duracionAudioSeg del audio.'));
        }
        // El 404/409 va antes que el HEAD del mp3: un video inexistente
        // no tiene mp3 y el 422 taparía el 404.
        const enIndicePrevio = (await leerIndice(env)).videos.find((v) => v.id === id);
        if (!enIndicePrevio) return conCabeceras(error(404, 'Ese video no está en la lista.'));
        if (enIndicePrevio.estado !== 'listo') return conCabeceras(error(409, 'El video aún no está listo.'));
        if (!sinAudio && !(await env.MEDIOS.head(`videos/${id}/audio.mp3`)))
          return conCabeceras(error(422, 'El audio no está en R2 todavía.'));
        res = await withIndice(async () => {
          if (await hayLapida(env, id)) return error(410, 'Ese video fue borrado de la lista.');
          const enIndice = (await leerIndice(env)).videos.find((v) => v.id === id);
          if (!enIndice) return error(404, 'Ese video no está en la lista.');
          if (enIndice.estado !== 'listo') return error(409, 'El video aún no está listo.');
          await actualizarIndice(env, (doc) => {
            const v = doc.videos.find((x) => x.id === id);
            if (!v) return false;
            if (sinAudio) { v.audioSinAudio = true; v.tieneAudio = false; delete v.tamanoAudio; delete v.duracionAudioSeg; }
            else { v.tieneAudio = true; v.tamanoAudio = tamanoAudio; v.duracionAudioSeg = duracionAudioSeg; v.audioSinAudio = false; }
            delete v.audioIntentos; delete v.audioMotivo;
            return true;
          }, (releido) => {
            const v = releido.videos.find((x) => x.id === id);
            return Boolean(v && (sinAudio
              ? v.audioSinAudio === true && v.tieneAudio === false
              : v.tieneAudio === true && v.tamanoAudio === tamanoAudio && v.duracionAudioSeg === duracionAudioSeg));
          });
          return json({ ok: true, id, ...(sinAudio ? { sinAudio: true, tieneAudio: false } : { tieneAudio: true, tamanoAudio, duracionAudioSeg }) });
        });
      } else if (/^\/api\/videos\/(?:igs:|bc:|ig:|fb:|sp:|tt:|vm:|dm:|ar:|ted:|x:|rd:|tw:|sc:|ka:|co:|ex:|pl:|cu:)?[A-Za-z0-9_-]{1,64}\/subtitulos\/(listo|error)$/.test(p) && req.method === 'POST') {
        // Subtítulos de un video YA listo (lote 2026-12-11, backfill del
        // descargador, UNA parte por corrida tras el backfill de audio):
        // el VTT ya está en R2 (lo subió la VM tras transcribir con
        // Whisper base e idioma detectado) y aquí solo se registra la
        // parte en el índice. tieneSubtitulos solo cuando TODAS las
        // partes están. Con {sinVoz: true} el VTT de ESA parte va vacío
        // (sin voz que transcribir): queda en subtitulosSinVozPartes y
        // no se reintenta ni se muestra, sin bloquear las demás partes
        // (subtitulosSinVoz global solo si todas están sin voz).
        // /error suma un intento: a los
        // 3 el backfill deja de reintentar solo. No toca el estado ni
        // el historial. 404/409/410/422 como /audio/listo.
        const admin = exigirAdmin(req, env); if (admin) return conCabeceras(admin);
        const id = p.split('/')[3];
        const accionSub = p.split('/')[5];
        const body = await leerJson(req) || {};
        const enIndicePrevio = (await leerIndice(env)).videos.find((v) => v.id === id);
        if (!enIndicePrevio) return conCabeceras(error(404, 'Ese video no está en la lista.'));
        if (enIndicePrevio.estado !== 'listo') return conCabeceras(error(409, 'El video aún no está listo.'));
        if (accionSub === 'error') {
          const motivo = String(body.motivo || 'Error al generar los subtítulos.').slice(0, 200);
          res = await withIndice(async () => {
            if (await hayLapida(env, id)) return error(410, 'Ese video fue borrado de la lista.');
            let intentos = 0;
            await actualizarIndice(env, (doc) => {
              const v = doc.videos.find((x) => x.id === id);
              if (!v) return false;
              v.subtitulosIntentos = (Number(v.subtitulosIntentos) || 0) + 1;
              v.subtitulosMotivo = motivo;
              intentos = v.subtitulosIntentos;
              return true;
            }, (releido) => {
              const v = releido.videos.find((x) => x.id === id);
              return Boolean(v && v.subtitulosIntentos === intentos && v.subtitulosMotivo === motivo);
            });
            return json({ ok: true, id, subtitulosIntentos: intentos });
          });
        } else {
          const totalPartes = Array.isArray(enIndicePrevio.partes) && enIndicePrevio.partes.length ? enIndicePrevio.partes.length : 1;
          const parte = Math.round(Number(body.parte ?? 1));
          if (!Number.isInteger(parte) || parte < 1 || parte > totalPartes)
            return conCabeceras(error(400, `La parte debe estar entre 1 y ${totalPartes}.`));
          const idioma = typeof body.idioma === 'string' && /^[a-z]{2,3}$/.test(body.idioma) ? body.idioma : null;
          const sinVoz = body.sinVoz === true;
          if (!(await env.MEDIOS.head(claveSubtitulos(id, parte, totalPartes))))
            return conCabeceras(error(422, 'Los subtítulos no están en R2 todavía.'));
          res = await withIndice(async () => {
            if (await hayLapida(env, id)) return error(410, 'Ese video fue borrado de la lista.');
            const enIndice = (await leerIndice(env)).videos.find((v) => v.id === id);
            if (!enIndice) return error(404, 'Ese video no está en la lista.');
            if (enIndice.estado !== 'listo') return error(409, 'El video aún no está listo.');
            let resultado = null;
            await actualizarIndice(env, (doc) => {
              const v = doc.videos.find((x) => x.id === id);
              if (!v) return false;
              const hechas = new Set(Array.isArray(v.subtitulosPartes) ? v.subtitulosPartes : []);
              hechas.add(parte);
              v.subtitulosPartes = [...hechas].sort((a, b) => a - b);
              if (idioma) v.subtitulosIdioma = idioma;
              // sinVoz por parte; dato viejo global sin lista: las
              // partes hechas antes eran las sin voz.
              const sinVozPartes = new Set(Array.isArray(v.subtitulosSinVozPartes)
                ? v.subtitulosSinVozPartes
                : (v.subtitulosSinVoz === true ? [...hechas].filter((n) => n !== parte) : []));
              if (sinVoz) sinVozPartes.add(parte); else sinVozPartes.delete(parte);
              v.subtitulosSinVozPartes = [...sinVozPartes].sort((a, b) => a - b);
              v.subtitulosSinVoz = v.subtitulosSinVozPartes.length >= totalPartes;
              v.tieneSubtitulos = v.subtitulosPartes.length >= totalPartes;
              delete v.subtitulosIntentos; delete v.subtitulosMotivo;
              resultado = { tieneSubtitulos: v.tieneSubtitulos, subtitulosPartes: v.subtitulosPartes, subtitulosIdioma: v.subtitulosIdioma || null, subtitulosSinVoz: v.subtitulosSinVoz === true, subtitulosSinVozPartes: v.subtitulosSinVozPartes };
              return true;
            }, (releido) => {
              const v = releido.videos.find((x) => x.id === id);
              return Boolean(v && Array.isArray(v.subtitulosPartes) && v.subtitulosPartes.includes(parte) && resultado && v.tieneSubtitulos === resultado.tieneSubtitulos);
            });
            return json({ ok: true, id, parte, totalPartes, ...resultado });
          });
        }
      } else if (/^\/api\/videos\/(?:igs:|bc:|ig:|fb:|sp:|tt:|vm:|dm:|ar:|ted:|x:|rd:|tw:|sc:|ka:|co:|ex:|pl:|cu:)?[A-Za-z0-9_-]{1,64}\/descargar$/.test(p) && req.method === 'POST') {
        // Botón «Descargar ahora» (cola estricta 2026-12-10): ya NO dispara
        // Actions. Solo lo encola para la VM (próximo tick, ≤5 min): si
        // estaba en error lo vuelve a pendiente con intentos 0 (reintento
        // manual, al final de la cola como re-añadirlo); si ya estaba
        // pendiente no cambia nada. No consulta GitHub ni dispara nada:
        // la VM es el único corredor y procesa la cola en orden, uno a la
        // vez. La respuesta trae dispatch 'vm' para que la UI muestre la
        // nota de la VM. El botón NO baja el archivo al dispositivo.
        const admin = exigirAdmin(req, env); if (admin) return conCabeceras(admin);
        const id = p.split('/')[3];
        const indice = await leerIndice(env);
        const enIndice = indice.videos.find((v) => v.id === id);
        const enCola = await leerCola(env, id);
        if (!enIndice && !enCola) return conCabeceras(error(404, 'Ese video no está en la lista.'));
        if (enIndice?.estado === 'listo' || enCola?.estado === 'listo')
          return conCabeceras(error(409, 'El video ya está listo.'));
        const d = { estado: 'vm', motivo: 'En cola para la VM: se descargará en el próximo tick (unos minutos).' };
        // En una sola escritura: el corredor puede tomarlo en cualquier momento.
        await mutarCola(env, id, (c) => {
          if (!c || c.estado === 'listo') return null;
          if (c.estado !== 'error') return { ...c, ultimoIntento: intentoDe(d) };
          const { motivo, porcentaje, actualizado, ...resto } = c;
          return { ...resto, estado: 'pendiente', intentos: 0, fecha: new Date().toISOString(), ultimoIntento: intentoDe(d) };
        });
        res = json({ ok: true, id, dispatch: d.estado, motivo: d.motivo });
      } else if (/^\/api\/videos\/(?:igs:|bc:|ig:|fb:|sp:|tt:|vm:|dm:|ar:|ted:|x:|rd:|tw:|sc:|ka:|co:|ex:|pl:|cu:)?[A-Za-z0-9_-]{1,64}$/.test(p) && req.method === 'DELETE') {
        const admin = exigirAdmin(req, env); if (admin) return conCabeceras(admin);
        const id = p.split('/')[3];
        const indice = await leerIndice(env);
        if (!indice.videos.some((v) => v.id === id) && !(await env.MEDIOS.head(`cola/${id}.json`)))
          return conCabeceras(error(404, 'Ese video no está en la lista.'));
        res = json(await withIndice(() => borrarVideo(env, id)));
      } else if (p === '/api/trabajo' && req.method === 'GET') {
        // Trabajo pendiente para el vigía (lote mejoras §6.7): el vigía
        // arranca el corredor si cola > 0 (como hoy) o backfillAudio > 0
        // o momentos > 0. Sin esto, un backfill o un momento pendiente
        // con la cola vacía no arranca nunca (hueco §3.2). `cola` cuenta
        // el trabajo sin terminar (pendiente, descargando o error, que el
        // descargador puede retomar); `backfillAudio` los vídeos listos
        // sin audio y sin marca de sin-audio; `momentos` los pendientes.
        const admin = exigirAdmin(req, env); if (admin) return conCabeceras(admin);
        const indice = await leerIndice(env);
        const cola = await listarColaLigera(env, ctx);
        const colaPendiente = cola.filter((c) => c.estado === 'pendiente' || c.estado === 'descargando' || c.estado === 'error').length;
        const backfillAudio = indice.videos.filter((v) => v.estado === 'listo' && !v.soloAudio && v.tieneAudio !== true && v.audioSinAudio !== true && (Number(v.audioIntentos) || 0) < AUDIO_MAX_INTENTOS).length;
        const momentos = (await listarMomentosPendientes(env, indice)).length;
        // Subtítulos (lote 2026-12-11): videos listos con audio y sin
        // VTT completo (el vigía arranca el corredor también por esto).
        const subtitulos = indice.videos.filter((v) => subtitulosPendientesDe(v)).length;
        // Guardar voz (2026-12-11): muestras pendientes de limpiar.
        const voces = (await listarVocesPendientes(env)).length;
        // Clonación (2026-12-11): narraciones de texto nuevo pendientes.
        const narraciones = (await listarNarracionesPendientes(env)).length;
        // Enlaces promocionados (lote 2026-12-11): videos listos sin
        // enlaces extraídos (el vigía arranca también por esto).
        const enlaces = indice.videos.filter((v) => enlacesPendientesDe(v)).length;
        res = json({ ok: true, cola: colaPendiente, backfillAudio, momentos, subtitulos, enlaces, voces, narraciones });
      } else if (/^\/api\/videos\/(?:igs:|bc:|ig:|fb:|sp:|tt:|vm:|dm:|ar:|ted:|x:|rd:|tw:|sc:|ka:|co:|ex:|pl:|cu:)?[A-Za-z0-9_-]{1,64}\/voces$/.test(p) && req.method === 'POST') {
        // Guardar voz (2026-12-11): un tramo del audio ya extraído como
        // muestra en Voces. Solo video listo con audio; 5–120 s; nombre y
        // consentimiento obligatorios. Queda pendiente en
        // TU-BUCKET-VOCES y el corredor la limpia (1 por tick, tras la
        // cola). No se expone en la lista pública.
        const admin = exigirAdmin(req, env); if (admin) return conCabeceras(admin);
        if (!env.BIBLIOTECA) return conCabeceras(error(503, 'Falta el puente a tu biblioteca (binding BIBLIOTECA).'));
        const id = p.split('/')[3];
        const body = await leerJson(req) || {};
        const indice = await leerIndice(env);
        const enIndice = indice.videos.find((v) => v.id === id);
        if (!enIndice) {
          const enCola = await leerCola(env, id);
          if (!enCola) return conCabeceras(error(404, 'Ese video no está en la lista.'));
          return conCabeceras(error(400, 'El video aún no está listo.'));
        }
        if (enIndice.estado !== 'listo') return conCabeceras(error(400, 'El video aún no está listo.'));
        if (enIndice.tieneAudio !== true) return conCabeceras(error(400, 'Este video no tiene audio para guardar la voz.'));
        if (!nombreVozValido(body.nombre)) return conCabeceras(error(400, 'Ponle un nombre a la voz.'));
        const consentimiento = normalizarConsentimiento(body.consentimiento);
        if (!consentimiento) return conCabeceras(error(400, 'Confirma: ¿es tu voz o tienes permiso de quien habla?'));
        const valido = validarVoz(body.inicioSeg, body.finSeg, enIndice.duracionSeg);
        if (valido !== true) return conCabeceras(error(400, valido));
        const inicioSeg = Math.round(Number(body.inicioSeg)), finSeg = Math.round(Number(body.finSeg));
        const entrada = entradaVoz({
          nombre: body.nombre,
          origen: { tipo: 'video', videoId: id, titulo: enIndice.titulo || ('Video ' + id), inicioSeg, finSeg },
          consentimiento, formatoOriginal: 'mp3',
        });
        await escribirVozPendiente(env, entrada);
        res = json({ ok: true, id: entrada.id, estado: 'pendiente', voz: entrada }, 201);
      } else if (p === '/api/voces/pendientes' && req.method === 'GET') {
        // Voces pendientes para el corredor (Guardar voz): la más vieja
        // primero. Admin: las voces nunca salen en la lista pública.
        const admin = exigirAdmin(req, env); if (admin) return conCabeceras(admin);
        const voces = await listarVocesPendientes(env);
        res = json({ ok: true, voces });
      } else if (/^\/api\/voces\/[A-Za-z0-9_-]{8,64}\/original$/.test(p) && req.method === 'GET') {
        // La nota de voz original subida desde Voces (privado/, solo el
        // corredor con la llave admin la baja para limpiarla).
        const admin = exigirAdmin(req, env); if (admin) return conCabeceras(admin);
        if (!env.BIBLIOTECA) return conCabeceras(error(503, 'Falta el puente a tu biblioteca (binding BIBLIOTECA).'));
        const id = p.split('/')[3];
        const voz = await leerVozPendiente(env, id);
        if (!voz || voz.origen?.tipo !== 'nota') return conCabeceras(error(404, 'Esa voz no tiene original.'));
        const o = await env.BIBLIOTECA.get(`${VOCES_PENDIENTES_PREFIX}${id}.bin`);
        if (!o) return conCabeceras(error(404, 'El original de esa voz no está.'));
        const tipos = { opus: 'audio/ogg', m4a: 'audio/mp4', mp3: 'audio/mpeg', wav: 'audio/wav' };
        res = new Response(o.body, { headers: { 'content-type': tipos[voz.formatoOriginal] || 'application/octet-stream', 'cache-control': 'no-store', 'content-length': String(o.size) } });
      } else if (/^\/api\/voces\/[A-Za-z0-9_-]{8,64}\/listo$/.test(p) && req.method === 'POST') {
        // El corredor registra la voz ya limpia: exige el mp3 en
        // voces/propias/ de TU-BUCKET-VOCES, escribe su JSON y quita
        // el pendiente (y el original de la nota, si lo había).
        const admin = exigirAdmin(req, env); if (admin) return conCabeceras(admin);
        if (!env.BIBLIOTECA) return conCabeceras(error(503, 'Falta el puente a tu biblioteca (binding BIBLIOTECA).'));
        const id = p.split('/')[3];
        const body = await leerJson(req) || {};
        const duracionSeg = Math.round(Number(body.duracionSeg)), tamano = Math.round(Number(body.tamano));
        if (!Number.isFinite(duracionSeg) || duracionSeg <= 0 || !Number.isFinite(tamano) || tamano <= 0)
          return conCabeceras(error(400, 'Faltan duracionSeg o tamano de la voz.'));
        const voz = await leerVozPendiente(env, id);
        if (!voz) return conCabeceras(error(404, 'Esa voz no existe.'));
        if (!(await env.BIBLIOTECA.head(`${VOCES_PROPIAS_PREFIX}${id}.mp3`)))
          return conCabeceras(error(422, 'La voz limpia no está en tu biblioteca todavía.'));
        const lista = { ...voz, estado: 'listo', motivo: null, duracionSeg, tamano };
        await env.BIBLIOTECA.put(`${VOCES_PROPIAS_PREFIX}${id}.json`, JSON.stringify(lista),
          { httpMetadata: { contentType: 'application/json' } });
        await env.BIBLIOTECA.delete(`${VOCES_PENDIENTES_PREFIX}${id}.json`);
        await env.BIBLIOTECA.delete(`${VOCES_PENDIENTES_PREFIX}${id}.bin`);
        res = json({ ok: true, id, estado: 'listo', voz: lista });
      } else if (/^\/api\/voces\/[A-Za-z0-9_-]{8,64}\/error$/.test(p) && req.method === 'POST') {
        // El corredor marca la voz en error con su motivo: visible en
        // Voces, con Reintentar (vuelve a pendiente desde tu biblioteca).
        const admin = exigirAdmin(req, env); if (admin) return conCabeceras(admin);
        if (!env.BIBLIOTECA) return conCabeceras(error(503, 'Falta el puente a tu biblioteca (binding BIBLIOTECA).'));
        const id = p.split('/')[3];
        const body = await leerJson(req) || {};
        const voz = await leerVozPendiente(env, id);
        if (!voz) return conCabeceras(error(404, 'Esa voz no existe.'));
        await escribirVozPendiente(env, { ...voz, estado: 'error', motivo: String(body.motivo || 'Error al preparar la voz.').slice(0, 200) });
        res = json({ ok: true, id, estado: 'error' });
      } else if (p === '/api/narraciones/pendientes' && req.method === 'GET') {
        // Narraciones pendientes para el corredor (Clonación): la más
        // vieja primero. Admin: el texto y la voz nunca salen en público.
        const admin = exigirAdmin(req, env); if (admin) return conCabeceras(admin);
        const narraciones = await listarNarracionesPendientes(env);
        res = json({ ok: true, narraciones });
      } else if (/^\/api\/voces\/[A-Za-z0-9_-]{8,64}\/muestra$/.test(p) && req.method === 'GET') {
        // La muestra limpia como referencia de clonación (solo corredor).
        const admin = exigirAdmin(req, env); if (admin) return conCabeceras(admin);
        if (!env.BIBLIOTECA) return conCabeceras(error(503, 'Falta el puente a tu biblioteca (binding BIBLIOTECA).'));
        const id = p.split('/')[3];
        const o = await env.BIBLIOTECA.get(`${VOCES_PROPIAS_PREFIX}${id}.mp3`);
        if (!o) return conCabeceras(error(404, 'Esa voz no tiene muestra lista.'));
        res = new Response(o.body, { headers: { 'content-type': 'audio/mpeg', 'cache-control': 'no-store', 'content-length': String(o.size) } });
      } else if (/^\/api\/narraciones\/[A-Za-z0-9_-]{8,64}\/listo$/.test(p) && req.method === 'POST') {
        // El corredor entrega la narración: exige el mp3 en
        // voces/narraciones/<voz>/<job>.mp3, marca el trabajo listo y la
        // voz como tts clonada (el distintivo de Voces se quita solo así).
        const admin = exigirAdmin(req, env); if (admin) return conCabeceras(admin);
        if (!env.BIBLIOTECA) return conCabeceras(error(503, 'Falta el puente a tu biblioteca (binding BIBLIOTECA).'));
        const jobId = p.split('/')[3];
        const body = await leerJson(req) || {};
        const duracionSeg = Math.round(Number(body.duracionSeg)), tamano = Math.round(Number(body.tamano));
        if (!Number.isFinite(duracionSeg) || duracionSeg <= 0 || !Number.isFinite(tamano) || tamano <= 0)
          return conCabeceras(error(400, 'Faltan duracionSeg o tamano de la narración.'));
        const n = await leerJsonbiblioteca(env, `${NARRACIONES_PREFIX}${jobId}.json`);
        if (!n) return conCabeceras(error(404, 'Esa narración no existe.'));
        if (!(await env.BIBLIOTECA.head(`${NARRACIONES_AUDIO_PREFIX}${n.vozId}/${jobId}.mp3`)))
          return conCabeceras(error(422, 'El audio de la narración no está en tu biblioteca todavía.'));
        const lista = { ...n, estado: 'listo', motivo: null, duracionSeg, tamano,
          proveedor: PROVEEDOR_CLONACION, listaEn: new Date().toISOString() };
        await env.BIBLIOTECA.put(`${NARRACIONES_PREFIX}${jobId}.json`, JSON.stringify(lista),
          { httpMetadata: { contentType: 'application/json' } });
        const voz = await leerJsonbiblioteca(env, `${VOCES_PROPIAS_PREFIX}${n.vozId}.json`);
        if (voz && voz.tts?.estado !== 'clonada') {
          const clonada = { ...voz, tts: { voice_id: n.vozId, proveedor: PROVEEDOR_CLONACION,
            estado: 'clonada', clonadaEn: new Date().toISOString() } };
          await env.BIBLIOTECA.put(`${VOCES_PROPIAS_PREFIX}${n.vozId}.json`, JSON.stringify(clonada),
            { httpMetadata: { contentType: 'application/json' } });
        }
        res = json({ ok: true, id: jobId, estado: 'listo', narracion: lista });
      } else if (/^\/api\/narraciones\/[A-Za-z0-9_-]{8,64}\/error$/.test(p) && req.method === 'POST') {
        // Narración en error con motivo visible en Voces. Si la voz nunca
        // clonó, vuelve a sin-clonar; si ya estaba clonada, se queda.
        const admin = exigirAdmin(req, env); if (admin) return conCabeceras(admin);
        if (!env.BIBLIOTECA) return conCabeceras(error(503, 'Falta el puente a tu biblioteca (binding BIBLIOTECA).'));
        const jobId = p.split('/')[3];
        const body = await leerJson(req) || {};
        const n = await leerJsonbiblioteca(env, `${NARRACIONES_PREFIX}${jobId}.json`);
        if (!n) return conCabeceras(error(404, 'Esa narración no existe.'));
        await env.BIBLIOTECA.put(`${NARRACIONES_PREFIX}${jobId}.json`,
          JSON.stringify({ ...n, estado: 'error', motivo: String(body.motivo || 'Error al narrar el texto.').slice(0, 200) }),
          { httpMetadata: { contentType: 'application/json' } });
        const voz = await leerJsonbiblioteca(env, `${VOCES_PROPIAS_PREFIX}${n.vozId}.json`);
        if (voz && voz.tts?.estado === 'clonando') {
          const revertida = { ...voz, tts: { voice_id: null, proveedor: null, estado: 'sin-clonar' } };
          await env.BIBLIOTECA.put(`${VOCES_PROPIAS_PREFIX}${n.vozId}.json`, JSON.stringify(revertida),
            { httpMetadata: { contentType: 'application/json' } });
        }
        res = json({ ok: true, id: jobId, estado: 'error' });
      } else if (p === '/api/enlaces' && esLectura) {
        // Lista global de enlaces promocionados (lote 2026-12-11),
        // pública como /api/lista: sin duplicados, ordenada por
        // categoría (orden editable) → frecuencia → dominio. El SW la
        // cachea para verla sin conexión.
        const global = await leerEnlacesGlobal(env);
        const bloqueados = new Set(await leerBloqueados(env));
        const enlaces = fusionarEnlacesPorSitio(global.enlaces).filter((e) => !sitioBloqueado(bloqueados, e.dominio));
        res = json({ ok: true, categorias: global.categorias, enlaces: ordenarEnlacesGlobal(enlaces, global.categorias) });
      } else if (p === '/api/enlaces/categorias' && req.method === 'PUT') {
        // Categorías editables (decisión 2026-12-10): la lista
        // completa en su orden. Una entrada cuya categoría desaparece
        // pasa a «Otro» si existe o a la última de la lista.
        const admin = exigirAdmin(req, env); if (admin) return conCabeceras(admin);
        const body = await leerJson(req) || {};
        const categorias = normalizarCategorias(body.categorias);
        if (!categorias) return conCabeceras(error(400, 'Las categorías deben ser 1–12 nombres únicos de 1–30 caracteres, sin / ni \\.'));
        res = await withIndice(() => conReintentos(async () => {
          const global = await leerEnlacesGlobal(env);
          global.enlaces = fusionarEnlacesPorSitio(global.enlaces);
          const destino = categorias.includes('Otro') ? 'Otro' : categorias[categorias.length - 1];
          for (const e of global.enlaces) if (!categorias.includes(e.categoria)) e.categoria = destino;
          // Las manuales persistentes siguen la misma regla: si su
          // categoría desaparece de la lista, pasan a destino (no
          // resucitan una categoría borrada al re-extraer).
          await mutarManuales(env, global, (manuales) => {
            for (const [url, categoria] of manuales) if (!categorias.includes(categoria)) manuales.set(url, destino);
          });
          global.categorias = categorias;
          global.enlaces = ordenarEnlacesGlobal(global.enlaces, categorias);
          await guardarEnlacesGlobal(env, global);
          return json({ ok: true, categorias, enlaces: global.enlaces });
        }));
      } else if (/^\/api\/enlaces\/[0-9a-f]{16}\/categoria$/.test(p) && req.method === 'PATCH') {
        // Corregir la categoría de una entrada global: queda manual y
        // ninguna re-extracción/reconciliación la sobrescribe.
        const admin = exigirAdmin(req, env); if (admin) return conCabeceras(admin);
        const hash = p.split('/')[3];
        const body = await leerJson(req) || {};
        res = await withIndice(() => conReintentos(async () => {
          const global = await leerEnlacesGlobal(env);
          global.enlaces = fusionarEnlacesPorSitio(global.enlaces);
          if (!global.categorias.includes(body.categoria))
            return error(400, 'Esa categoría no está en la lista de categorías.');
          const entrada = global.enlaces.find((e) => e.hash === hash);
          if (!entrada) return error(404, 'Ese enlace no está en la lista global.');
          entrada.categoria = body.categoria;
          entrada.categoriaManual = true;
          // Persistir fuera de la global (enlaces-manuales.json): la
          // global se reconstruye al re-extraer y la entrada puede
          // desaparecer temporalmente si el sitio solo está en ese
          // video; la manual debe sobrevivir igual (y si falla).
          await mutarManuales(env, global, (manuales) => manuales.set(entrada.dominio, body.categoria));
          global.enlaces = ordenarEnlacesGlobal(global.enlaces, global.categorias);
          await guardarEnlacesGlobal(env, global);
          return json({ ok: true, enlace: entrada, categorias: global.categorias, enlaces: global.enlaces });
        }));
      } else if (/^\/api\/enlaces\/[0-9a-f]{16}$/.test(p) && req.method === 'DELETE') {
        // Borrar una entrada global: sale de la lista y su URL queda
        // bloqueada para siempre (ni re-extracción la resucita). En el
        // video queda marcada descartado al leerla.
        const admin = exigirAdmin(req, env); if (admin) return conCabeceras(admin);
        const hash = p.split('/')[3];
        res = await withIndice(() => conReintentos(async () => {
          const global = await leerEnlacesGlobal(env);
          global.enlaces = fusionarEnlacesPorSitio(global.enlaces);
          const entrada = global.enlaces.find((e) => e.hash === hash);
          if (!entrada) return error(404, 'Ese enlace no está en la lista global.');
          await bloquearUrls(env, ['sitio:' + entrada.dominio, ...(entrada.urls || [entrada.url])]);
          // Bloquear también limpia su manual persistente: si algún
          // día se desbloquea a mano, no resucita una categoría vieja.
          await mutarManuales(env, global, (manuales) => { manuales.delete(entrada.dominio); manuales.delete(entrada.url); });
          global.enlaces = global.enlaces.filter((e) => e.hash !== hash);
          await guardarEnlacesGlobal(env, global);
          return json({ ok: true, borrado: entrada.url, categorias: global.categorias, enlaces: global.enlaces });
        }));
      } else if (/^\/api\/videos\/(?:igs:|bc:|ig:|fb:|sp:|tt:|vm:|dm:|ar:|ted:|x:|rd:|tw:|sc:|ka:|co:|ex:|pl:|cu:)?[A-Za-z0-9_-]{1,64}\/enlaces$/.test(p) && esLectura) {
        // Enlaces de un video con su minuto y fuente (público; el SW lo
        // cachea). Sin archivo todavía: estado según el índice
        // (pendiente si aún no se extrae) y lista vacía.
        const id = p.split('/')[3];
        const indice = await leerIndice(env);
        const video = indice.videos.find((v) => v.id === id);
        if (!video) return conCabeceras(error(404, 'Ese video no está en la lista.'));
        const global = await leerEnlacesGlobal(env);
        const bloqueados = new Set(await leerBloqueados(env));
        const doc = await leerEnlacesVideo(env, id);
        const destino = global.categorias.includes('Otro') ? 'Otro' : global.categorias[global.categorias.length - 1];
        const manuales = await leerManuales(env, global);
        const enlaces = agruparApariciones(doc?.apariciones || []).map((e) => ({
          ...e, hash: hashEnlace('sitio:' + e.dominio),
          // La categoría corregida a mano manda también junto al video.
          categoria: categoriaManualValida(manuales, e.dominio, global.categorias) || (global.categorias.includes(e.categoria) ? e.categoria : destino),
          ...(sitioBloqueado(bloqueados, e.dominio) ? { descartado: true } : {}),
        })).filter((e) => !e.descartado);
        res = json({ ok: true, id, estado: doc?.estado || video.enlacesEstado || (video.estado === 'listo' ? 'pendiente' : null), categorias: global.categorias, vozPartes: doc?.vozPartes || [], fuentesHechas: doc?.fuentesHechas || [], enlaces });
      } else if (/^\/api\/videos\/(?:igs:|bc:|ig:|fb:|sp:|tt:|vm:|dm:|ar:|ted:|x:|rd:|tw:|sc:|ka:|co:|ex:|pl:|cu:)?[A-Za-z0-9_-]{1,64}\/enlaces$/.test(p) && req.method === 'POST') {
        // Re-extraer / reintentar (admin, botón de la UI): resetea el
        // estado y los intentos; el backfill de la VM lo retoma en el
        // siguiente tick. La categoría manual y los bloqueados viven
        // fuera de la global (enlaces-manuales/bloqueados.json) y
        // sobreviven aunque el sitio salga de la global en el reset. La voz de las partes ya
        // transcritas se pierde con el reset: la re-extracción
        // transcribe solo para enlaces si los subtítulos ya están.
        const admin = exigirAdmin(req, env); if (admin) return conCabeceras(admin);
        const id = p.split('/')[3];
        const video = (await leerIndice(env)).videos.find((v) => v.id === id);
        if (!video) return conCabeceras(error(404, 'Ese video no está en la lista.'));
        if (video.estado !== 'listo') return conCabeceras(error(409, 'El video aún no está listo.'));
        res = await withIndice(async () => {
          if (await hayLapida(env, id)) return error(410, 'Ese video fue borrado de la lista.');
          await mutarEnlacesVideo(env, id, () => ({ id, estado: 'pendiente', fuentesHechas: [], vozPartes: [], apariciones: [], fecha: new Date().toISOString() }));
          await actualizarIndice(env, (doc) => {
            const v = doc.videos.find((x) => x.id === id);
            if (!v) return false;
            v.enlacesEstado = 'pendiente'; v.enlacesTotal = 0;
            delete v.enlacesIntentos; delete v.enlacesMotivo;
            return true;
          }, (releido) => releido.videos.find((v) => v.id === id)?.enlacesEstado === 'pendiente');
          await reconciliarEnlacesGlobal(env);
          return json({ ok: true, id, estado: 'pendiente' });
        });
      } else if (/^\/api\/videos\/(?:igs:|bc:|ig:|fb:|sp:|tt:|vm:|dm:|ar:|ted:|x:|rd:|tw:|sc:|ka:|co:|ex:|pl:|cu:)?[A-Za-z0-9_-]{1,64}\/enlaces\/(apariciones|listo|error)$/.test(p) && req.method === 'POST') {
        // Lo usa el descargador (admin): /apariciones acumula una fuente
        // (voz por parte desde la pasada de subtítulos; pantalla y
        // descripción desde el backfill de enlaces) reemplazando lo
        // anterior de esa fuente/parte; /listo cierra el video y
        // reconcilia la global; /error suma un intento (a los 3 deja
        // de reintentar solo). 404/409/410 como subtítulos.
        const admin = exigirAdmin(req, env); if (admin) return conCabeceras(admin);
        const id = p.split('/')[3];
        const accionEnl = p.split('/')[5];
        const body = await leerJson(req) || {};
        const video = (await leerIndice(env)).videos.find((v) => v.id === id);
        if (!video) return conCabeceras(error(404, 'Ese video no está en la lista.'));
        if (video.estado !== 'listo') return conCabeceras(error(409, 'El video aún no está listo.'));
        res = await withIndice(async () => {
          if (await hayLapida(env, id)) return error(410, 'Ese video fue borrado de la lista.');
          if (accionEnl === 'error') {
            const motivo = String(body.motivo || 'Error al extraer los enlaces.').slice(0, 200);
            let intentos = 0;
            await actualizarIndice(env, (doc) => {
              const v = doc.videos.find((x) => x.id === id);
              if (!v) return false;
              v.enlacesIntentos = (Number(v.enlacesIntentos) || 0) + 1;
              v.enlacesMotivo = motivo;
              v.enlacesEstado = 'error';
              intentos = v.enlacesIntentos;
              return true;
            }, (releido) => releido.videos.find((v) => v.id === id)?.enlacesIntentos === intentos);
            return json({ ok: true, id, enlacesIntentos: intentos });
          }
          const nuevoDoc = { id, estado: 'pendiente', fuentesHechas: [], vozPartes: [], apariciones: [] };
          if (accionEnl === 'apariciones') {
            const global = await leerEnlacesGlobal(env);
            const bloqueados = new Set(await leerBloqueados(env));
            const validado = validarApariciones(body, video, global.categorias, bloqueados);
            if (!validado) return error(400, 'Las apariciones no tienen forma válida (fuente voz|pantalla|descripcion y apariciones[]).');
            const { fuente, parte, apariciones } = validado;
            const doc = await mutarEnlacesVideo(env, id, (previo) => {
              const doc = { ...nuevoDoc, ...previo };
              doc.apariciones = (doc.apariciones || []).filter((a) =>
                !(a.fuente === fuente && (fuente !== 'voz' || (a.parte || null) === parte)));
              doc.apariciones.push(...apariciones);
              if (fuente === 'voz' && parte && !doc.vozPartes.includes(parte)) doc.vozPartes = [...doc.vozPartes, parte];
              if (fuente !== 'voz' && !doc.fuentesHechas.includes(fuente)) doc.fuentesHechas = [...doc.fuentesHechas, fuente];
              if (doc.estado !== 'listo' && doc.estado !== 'sin-enlaces') doc.estado = 'parcial';
              doc.fecha = new Date().toISOString();
              return doc;
            });
            return json({ ok: true, id, fuente, parte, guardadas: apariciones.length, totalApariciones: doc.apariciones.length, vozPartes: doc.vozPartes, fuentesHechas: doc.fuentesHechas });
          }
          // /listo: fuentesHechas final (las que el descargador cerró:
          // voz/pantalla/descripcion según el tipo de video).
          let entradas = [];
          const doc = await mutarEnlacesVideo(env, id, (previo) => {
            const doc = { ...nuevoDoc, ...previo };
            const fuentes = Array.isArray(body.fuentesHechas) ? body.fuentesHechas.filter((f) => FUENTES_ENLACES.includes(f)) : doc.fuentesHechas;
            doc.fuentesHechas = [...new Set(fuentes)];
            entradas = agruparApariciones(doc.apariciones || []);
            doc.estado = entradas.length ? 'listo' : 'sin-enlaces';
            doc.fecha = new Date().toISOString();
            return doc;
          });
          const estadoFinal = doc.estado, totalFinal = entradas.length;
          await actualizarIndice(env, (d) => {
            const v = d.videos.find((x) => x.id === id);
            if (!v) return false;
            v.enlacesEstado = estadoFinal; v.enlacesTotal = totalFinal;
            delete v.enlacesIntentos; delete v.enlacesMotivo;
            return true;
          }, (releido) => releido.videos.find((v) => v.id === id)?.enlacesEstado === estadoFinal);
          const globalNueva = await reconciliarEnlacesGlobal(env);
          return json({ ok: true, id, estado: estadoFinal, enlacesTotal: totalFinal, globalTotal: globalNueva.enlaces.length });
        });
      } else if (/^\/api\/videos\/(?:igs:|bc:|ig:|fb:|sp:|tt:|vm:|dm:|ar:|ted:|x:|rd:|tw:|sc:|ka:|co:|ex:|pl:|cu:)?[A-Za-z0-9_-]{1,64}\/momentos$/.test(p) && req.method === 'POST') {
        // Crear un momento (lote mejoras §5d): {inicioSeg, finSeg,
        // titulo?}. El vídeo debe estar listo; el rango no debe existir
        // ya (409) y el vídeo no debe tener 100 momentos (400).
        const admin = exigirAdmin(req, env); if (admin) return conCabeceras(admin);
        const id = p.split('/')[3];
        const body = await leerJson(req) || {};
        const indice = await leerIndice(env);
        const enIndice = indice.videos.find((v) => v.id === id);
        // Vídeo inexistente (404) vs vídeo aún no listo (400): un vídeo
        // sin entrada en el índice pero con mp4 ya en R2 (o en cola) está
        // a mitad de camino y el momento no se puede crear todavía; uno
        // sin rastro en ningún sitio es 404.
        if (!enIndice) {
          const tieneMp4 = await env.MEDIOS.head(`videos/${id}.mp4`);
          const enCola = await leerCola(env, id);
          if (!tieneMp4 && !enCola) return conCabeceras(error(404, 'Ese video no está en la lista.'));
          return conCabeceras(error(400, 'El video aún no está listo.'));
        }
        if (enIndice.estado !== 'listo') return conCabeceras(error(400, 'El video aún no está listo.'));
        const valido = validarMomento(body.inicioSeg, body.finSeg, enIndice.duracionSeg);
        if (valido !== true) return conCabeceras(error(400, valido));
        const inicioSeg = Math.round(Number(body.inicioSeg)), finSeg = Math.round(Number(body.finSeg));
        const rango = rangoMomento(inicioSeg, finSeg);
        const existente = await leerMomento(env, id, rango);
        if (existente) {
          // Reintentar un momento en error: el mismo rango vuelve a
          // pendiente (sin 409); un momento listo o pendiente sí duplica.
          if (existente.estado === 'error') {
            const tituloReintento = typeof body.titulo === 'string' && body.titulo.trim() ? body.titulo.trim().slice(0, 200) : existente.titulo;
            await mutarMomento(env, id, rango, (m) => m && m.estado === 'error' ? { ...m, titulo: tituloReintento, estado: 'pendiente', motivo: null, fecha: new Date().toISOString() } : null);
            res = json({ ok: true, rango, estado: 'pendiente' });
          } else return conCabeceras(error(409, 'Ese momento ya existe.', { rango }));
        } else {
          const existentes = await listarMomentos(env, id);
          if (existentes.length >= MOMENTO_MAX_POR_VIDEO) return conCabeceras(error(400, 'Este video ya tiene 100 momentos.'));
          const titulo = typeof body.titulo === 'string' && body.titulo.trim() ? body.titulo.trim().slice(0, 200) : null;
          const entrada = { videoId: id, rango, inicioSeg, finSeg, titulo, duracionSeg: finSeg - inicioSeg, tamano: null, tamanoAudio: null, duracionAudioSeg: null, estado: 'pendiente', motivo: null, fecha: new Date().toISOString() };
          // Un doble toque manda el mismo rango dos veces: manda el primero.
          if (!(await mutarMomento(env, id, rango, (m) => m ? null : entrada))) return conCabeceras(error(409, 'Ese momento ya existe.', { rango }));
          res = json({ ok: true, rango, estado: 'pendiente' });
        }
      } else if (/^\/api\/videos\/(?:igs:|bc:|ig:|fb:|sp:|tt:|vm:|dm:|ar:|ted:|x:|rd:|tw:|sc:|ka:|co:|ex:|pl:|cu:)?[A-Za-z0-9_-]{1,64}\/momentos$/.test(p) && req.method === 'GET') {
        // Lista pública de momentos de un vídeo (lote mejoras §5d).
        const id = p.split('/')[3];
        const momentos = await listarMomentos(env, id);
        res = json({ ok: true, momentos: momentos.map((m) => ({ rango: m.rango, inicioSeg: m.inicioSeg, finSeg: m.finSeg, titulo: m.titulo || null, duracionSeg: m.duracionSeg ?? null, tamano: m.tamano ?? null, tamanoAudio: m.tamanoAudio ?? null, duracionAudioSeg: m.duracionAudioSeg ?? null, estado: m.estado, motivo: m.motivo || null, fecha: m.fecha || null })) });
      } else if (p === '/api/momentos/pendientes' && req.method === 'GET') {
        // Momentos en pendiente para el corredor (lote mejoras §5d): el
        // más viejo primero. El corredor toma uno por tick, tras los
        // pendientes y el backfill de audio.
        const admin = exigirAdmin(req, env); if (admin) return conCabeceras(admin);
        const momentos = await listarMomentosPendientes(env, await leerIndice(env));
        res = json({ ok: true, momentos: momentos.map((m) => ({ videoId: m.videoId, rango: m.rango, inicioSeg: m.inicioSeg, finSeg: m.finSeg, titulo: m.titulo || null, duracionSeg: m.duracionSeg ?? null, estado: m.estado, fecha: m.fecha || null })) });
      } else if (/^\/api\/videos\/(?:igs:|bc:|ig:|fb:|sp:|tt:|vm:|dm:|ar:|ted:|x:|rd:|tw:|sc:|ka:|co:|ex:|pl:|cu:)?[A-Za-z0-9_-]{1,64}\/momentos\/\d+-\d+\/listo$/.test(p) && req.method === 'POST') {
        // El descargador registra el momento tras subir el mp4 a R2
        // (lote mejoras §5d): verifica que exista. El mp3 es opcional:
        // un clip sin pista de audio llega sin tamanoAudio y queda
        // listo solo con vídeo (contrato del lote descargador). 404 si
        // no existe el momento, 410 si el vídeo tiene lápida.
        const admin = exigirAdmin(req, env); if (admin) return conCabeceras(admin);
        const id = p.split('/')[3], rango = p.split('/')[5];
        const body = await leerJson(req) || {};
        const traeAudio = body.tamanoAudio !== undefined && body.tamanoAudio !== null;
        const tamano = Math.round(Number(body.tamano)), duracionSeg = Math.round(Number(body.duracionSeg));
        const tamanoAudio = traeAudio ? Math.round(Number(body.tamanoAudio)) : null;
        const duracionAudioSeg = traeAudio && Number.isFinite(Number(body.duracionAudioSeg)) && Number(body.duracionAudioSeg) > 0 ? Math.round(Number(body.duracionAudioSeg)) : null;
        if (!Number.isFinite(tamano) || tamano <= 0 || !Number.isFinite(duracionSeg) || duracionSeg <= 0 || (traeAudio && (!Number.isFinite(tamanoAudio) || tamanoAudio <= 0)))
          return conCabeceras(error(400, 'Faltan tamano o duracionSeg del momento, o tamanoAudio no es válido.'));
        if (await hayLapida(env, id)) return conCabeceras(error(410, 'Ese video fue borrado de la lista.'));
        const momento = await leerMomento(env, id, rango);
        if (!momento) return conCabeceras(error(404, 'Ese momento no existe.'));
        if (!(await env.MEDIOS.head(`${claveMomento(id, rango)}.mp4`)))
          return conCabeceras(error(422, 'El clip del momento no está en R2 todavía.'));
        if (traeAudio && !(await env.MEDIOS.head(`${claveMomento(id, rango)}.mp3`)))
          return conCabeceras(error(422, 'El audio del momento no está en R2 todavía.'));
        if (!(await mutarMomento(env, id, rango, (m) => m && { ...m, tamano, duracionSeg, tamanoAudio, duracionAudioSeg, estado: 'listo', motivo: null })))
          return conCabeceras(error(404, 'Ese momento no existe.'));
        res = json({ ok: true, rango, estado: 'listo' });
      } else if (/^\/api\/videos\/(?:igs:|bc:|ig:|fb:|sp:|tt:|vm:|dm:|ar:|ted:|x:|rd:|tw:|sc:|ka:|co:|ex:|pl:|cu:)?[A-Za-z0-9_-]{1,64}\/momentos\/\d+-\d+\/error$/.test(p) && req.method === 'POST') {
        // El descargador marca el momento en error (lote mejoras §5d):
        // visible en la UI, con Reintentar (borrarlo y volverlo a crear).
        const admin = exigirAdmin(req, env); if (admin) return conCabeceras(admin);
        const id = p.split('/')[3], rango = p.split('/')[5];
        const body = await leerJson(req) || {};
        const motivo = String(body.motivo || 'Error al preparar el momento.').slice(0, 200);
        if (!(await mutarMomento(env, id, rango, (m) => m && { ...m, estado: 'error', motivo })))
          return conCabeceras(error(404, 'Ese momento no existe.'));
        res = json({ ok: true, rango, estado: 'error' });
      } else if (/^\/api\/videos\/(?:igs:|bc:|ig:|fb:|sp:|tt:|vm:|dm:|ar:|ted:|x:|rd:|tw:|sc:|ka:|co:|ex:|pl:|cu:)?[A-Za-z0-9_-]{1,64}\/momentos\/\d+-\d+$/.test(p) && req.method === 'DELETE') {
        // Borrar un momento (lote mejoras §5d): mp4 + mp3 + json. No
        // toca el vídeo ni el índice.
        const admin = exigirAdmin(req, env); if (admin) return conCabeceras(admin);
        const id = p.split('/')[3], rango = p.split('/')[5];
        if (!(await leerMomento(env, id, rango))) return conCabeceras(error(404, 'Ese momento no existe.'));
        await env.MEDIOS.delete(`${claveMomento(id, rango)}.mp4`);
        await env.MEDIOS.delete(`${claveMomento(id, rango)}.mp3`);
        await env.MEDIOS.delete(`${claveMomento(id, rango)}.json`);
        res = json({ ok: true, rango, borrado: true });
      } else if (/^\/momento\/(?:igs:|bc:|ig:|fb:|sp:|tt:|vm:|dm:|ar:|ted:|x:|rd:|tw:|sc:|ka:|co:|ex:|pl:|cu:)?[A-Za-z0-9_-]{1,64}\/\d+-\d+$/.test(p) && esLectura) {
        // El mp4 del clip (lote mejoras §5d), con Range igual que
        // /video/:id. Público: se ve dentro de la app, sin descarga.
        const id = p.split('/')[2], rango = p.split('/')[3];
        if (!(await env.MEDIOS.head(`${claveMomento(id, rango)}.mp4`))) return conCabeceras(error(404, 'Momento no encontrado.'));
        res = await servirArchivo(env, req, `${claveMomento(id, rango)}.mp4`, 'video/mp4');
      } else if (/^\/momento\/(?:igs:|bc:|ig:|fb:|sp:|tt:|vm:|dm:|ar:|ted:|x:|rd:|tw:|sc:|ka:|co:|ex:|pl:|cu:)?[A-Za-z0-9_-]{1,64}\/\d+-\d+\/audio$/.test(p) && esLectura) {
        // El mp3 del clip (lote mejoras §5d), con Range. Se escucha
        // DENTRO de la app: la UI lo reproduce con <audio>, sin atributo
        // download (decisión 2026-12-10 19:08).
        const id = p.split('/')[2], rango = p.split('/')[3];
        if (!(await env.MEDIOS.head(`${claveMomento(id, rango)}.mp3`))) return conCabeceras(error(404, 'Momento no encontrado.'));
        res = await servirArchivo(env, req, `${claveMomento(id, rango)}.mp3`, 'audio/mpeg');
      } else if (/^\/video\/(?:igs:|bc:|ig:|fb:|sp:|tt:|vm:|dm:|ar:|ted:|x:|rd:|tw:|sc:|ka:|co:|ex:|pl:|cu:)?[A-Za-z0-9_-]{1,64}$/.test(p) && esLectura) {
        const id = p.split('/')[2];
        res = await servirVideo(env, req, `videos/${id}.mp4`);
      } else if (/^\/video\/(?:igs:|bc:|ig:|fb:|sp:|tt:|vm:|dm:|ar:|ted:|x:|rd:|tw:|sc:|ka:|co:|ex:|pl:|cu:)?[A-Za-z0-9_-]{1,64}\/audio$/.test(p) && esLectura) {
        // Audio del video (lote audio 2026-12-10): /video/<id>/audio sirve
        // videos/<id>/audio.mp3, con Range igual que /video/:id.
        const id = p.split('/')[2];
        res = await servirArchivo(env, req, `videos/${id}/audio.mp3`, 'audio/mpeg');
      } else if (/^\/video\/(?:igs:|bc:|ig:|fb:|sp:|tt:|vm:|dm:|ar:|ted:|x:|rd:|tw:|sc:|ka:|co:|ex:|pl:|cu:)?[A-Za-z0-9_-]{1,64}\/parte\/\d+$/.test(p) && esLectura) {
        // Parte n de un video partido (lote partes 2026-12-10): /video/<id>/parte/2
        // sirve videos/<id>/parte-02.mp4, con Range igual que /video/:id.
        const id = p.split('/')[2];
        const n = Number(p.split('/')[4]);
        if (!Number.isInteger(n) || n < 1) res = error(404, 'Video no encontrado.');
        else res = await servirVideo(env, req, archivoParte(id, n));
      } else if (/^\/video\/(?:igs:|bc:|ig:|fb:|sp:|tt:|vm:|dm:|ar:|ted:|x:|rd:|tw:|sc:|ka:|co:|ex:|pl:|cu:)?[A-Za-z0-9_-]{1,64}\/subtitulos$/.test(p) && esLectura) {
        // Subtítulos completos (lote 2026-12-11): videos/<id>/subtitulos.vtt.
        const id = p.split('/')[2];
        res = await servirArchivo(env, req, `videos/${id}/subtitulos.vtt`, 'text/vtt;charset=utf-8');
      } else if (/^\/video\/(?:igs:|bc:|ig:|fb:|sp:|tt:|vm:|dm:|ar:|ted:|x:|rd:|tw:|sc:|ka:|co:|ex:|pl:|cu:)?[A-Za-z0-9_-]{1,64}\/parte\/\d+\/subtitulos$/.test(p) && esLectura) {
        // Subtítulos de la parte n (tiempos relativos a la parte, para
        // el <track> del reproductor partido).
        const id = p.split('/')[2];
        const n = Number(p.split('/')[4]);
        if (!Number.isInteger(n) || n < 1) res = error(404, 'Subtítulos no encontrados.');
        else res = await servirArchivo(env, req, claveSubtitulos(id, n, 2), 'text/vtt;charset=utf-8');
      } else if (/^\/miniatura\/(?:igs:|bc:|ig:|fb:|sp:|tt:|vm:|dm:|ar:|ted:|x:|rd:|tw:|sc:|ka:|co:|ex:|pl:|cu:)?[A-Za-z0-9_-]{1,64}$/.test(p) && esLectura) {
        const id = p.split('/')[2];
        // HEAD: solo la cabecera del objeto, sin leer la miniatura.
        const o = req.method === 'HEAD' ? await env.MEDIOS.head(`videos/${id}.jpg`) : await env.MEDIOS.get(`videos/${id}.jpg`);
        if (!o) return conCabeceras(error(404, 'Sin miniatura.'));
        res = new Response(req.method === 'HEAD' ? null : o.body, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=86400', 'content-length': String(o.size) } });
      } else {
        res = p.startsWith('/api/') || p.startsWith('/video/') || p.startsWith('/momento/') || p.startsWith('/miniatura/')
          ? error(404, 'No existe.') : new Response('<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Videos para estudiar</title></head><body><h1>Esta página no existe.</h1><p><a href="/">Volver a Videos para estudiar</a></p></body></html>', { status: 404, headers: { 'content-type': 'text/html;charset=utf-8' } });
      }
      return conCabeceras(res);
    } catch (e) {
      return conCabeceras(error(500, 'Error interno: ' + String(e?.message || e).slice(0, 200)));
    }
  },
};
