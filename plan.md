# Ping Pong 3D con webcam multijugador: viabilidad, arquitectura y costes

## Contexto
El repo `soymachine/pingpong` está vacío (solo un README). El objetivo es valorar si es viable un ping pong 3D en el navegador con three.js donde:
1. La pala se mueve con la webcam (seguimiento de la mano).
2. Es multijugador 1 contra 1 en tiempo real.
3. Se ve la cabeza real del rival (vídeo) colocada en su lado de la mesa.

Y estimar el coste de servidores.

**Conclusión: sí es viable.** Todo lo pesado (seguimiento con IA, físicas, render) se ejecuta en el navegador de cada jugador. El servidor solo pone en contacto a los dos jugadores y, a veces, reenvía su vídeo. Lo más difícil no es la infraestructura sino la **sensación de juego**: la webcam añade retraso y la red también, así que hay que diseñar el juego para disimularlo.

---

## 1. Solución técnica

### 1.1 Control de la pala con la webcam
- **MediaPipe Tasks Vision** (`@mediapipe/tasks-vision`, se ejecuta en el navegador con WASM y GPU): `HandLandmarker` para la mano (21 puntos clave) y `FaceLandmarker` para la cabeza.
- Traducción a la pala:
  - X/Y de la muñeca o el centro de la palma → posición en el plano de la pala.
  - Profundidad (Z) estimada a partir del tamaño aparente de la mano (distancia muñeca–nudillos) → acercar o alejar la pala.
  - Orientación de la palma (normal calculada con 3 puntos) → inclinación de la pala, que sirve para los efectos y la dirección del golpe.
  - Velocidad del golpe = derivada suavizada de la posición.
- Retraso esperado: cámara 30–60 ms + inferencia 10–30 ms ≈ **50–90 ms**. Se compensa con:
  - Filtro **One Euro** (suaviza sin añadir retraso).
  - **Extrapolación** de la posición de la pala unos 50 ms hacia delante.
  - Diseño indulgente: pala algo más grande, bola más lenta que en la realidad y un ligero "imán" que ayuda a golpear.
- Calibración inicial de 3 segundos ("pon la mano en el centro y luego en las esquinas") para adaptarse a cada habitación y cámara.
- Recurso alternativo: control con ratón o pantalla táctil si no hay cámara, para probar y por accesibilidad.

### 1.2 Cabeza del rival
- Se envía **vídeo de verdad por WebRTC de igual a igual (P2P)**, recortado a la cara (unos 256×256 px a 24 fps, entre 150 y 300 kbps).
- El emisor usa `FaceLandmarker` para recortar la cabeza y obtener su **posición y rotación**. Esos datos viajan por el canal de datos.
- El receptor:
  - muestra el vídeo como textura de vídeo (`THREE.VideoTexture`) sobre un plano siempre orientado a la cámara o sobre una malla de cara simple;
  - aplica una máscara para quitar el fondo: o bien un óvalo suavizado (barato), o bien `ImageSegmenter` (selfie) ejecutado en el receptor, porque WebRTC no transmite transparencia;
  - coloca la cabeza en el lado del rival y la mueve según la posición real de su cabeza. Así, si el rival se inclina, su cabeza se mueve en la escena.
- Opción de reserva sin vídeo: enviar solo los blendshapes faciales (unos 52 valores) y animar un avatar. Consume casi nada de ancho de banda y evita problemas de privacidad, pero pierde la "cara real".

### 1.3 Red y sincronización (el punto crítico)
- **WebRTC DataChannel** P2P, configurado como no fiable y sin orden (`ordered:false, maxRetransmits:0`), para el estado de la partida. Es la vía con menos retraso posible entre dos navegadores.
- Modelo de **autoridad del golpeador**, que evita necesitar un servidor que calcule la partida:
  - El vuelo de la bola es determinista (gravedad, efecto Magnus, rebote) una vez conocido el golpe.
  - Quien golpea envía un evento de golpe `{t, pos, vel, spin, seq}` por un canal fiable. El rival simula la misma trayectoria por su cuenta.
  - Como la bola tarda entre 0,5 y 1 s en cruzar la mesa, un ping de 50–150 ms se absorbe adelantando ligeramente la simulación ("fast-forward") en el receptor.
  - La pose de la pala del rival se envía a 30 Hz con interpolación, solo para mostrarla.
  - Cada jugador decide si devuelve la bola en su propio lado (mismo criterio que muchos juegos de tenis en línea). Hacer trampa es posible, pero aceptable para una primera versión.
- Sincronización de relojes estilo NTP al conectar, mediante intercambios de ping.

### 1.4 Piezas de servidor necesarias
| Pieza | Función | Opción recomendada |
|---|---|---|
| Hosting estático | Servir el juego (HTML/JS/modelos) | Cloudflare Pages / Vercel (gratis) |
| Señalización + emparejamiento | Intercambiar las ofertas y respuestas de conexión (SDP/ICE), salas y códigos de invitación | Pequeño servidor WebSocket en Node (o Cloudflare Durable Objects / PartyKit, o Firebase/Supabase Realtime) |
| STUN | Descubrir la IP pública | Gratis (Google / Cloudflare) |
| TURN | Reenviar el tráfico cuando el P2P falla (≈10–20 % de los usuarios, por NAT simétrico o redes corporativas) | Cloudflare Realtime TURN, o coturn alojado por nosotros |

No hace falta servidor de juego ni de vídeo (SFU), porque las partidas son 1 contra 1.

### 1.5 Tecnologías
Vite + TypeScript, three.js, `@mediapipe/tasks-vision`, WebRTC nativo, Node con `ws` para la señalización. Las físicas de la bola se escriben a mano (son pocas fórmulas y así quedan deterministas). No compensa usar un motor de físicas.

### 1.6 Riesgos
- **Sensación de juego por el retraso de la webcam**: es el riesgo principal. Se valida con una prueba de concepto para un solo jugador antes de nada.
- Rendimiento en portátiles modestos y en móvil: MediaPipe (mano + cara) más three.js deberían ir a 30 fps. Si no, se procesa la cara a menor frecuencia, por ejemplo 10 Hz.
- Iluminación y fondo afectan al seguimiento.
- Privacidad: se muestra la cara real, así que hay que pedir consentimiento explícito y ofrecer el modo avatar.
- Safari/iOS: WebRTC y MediaPipe funcionan, pero conviene probarlos pronto.

---

## 2. Estimación de costes de servidor

Supuestos: vídeo de la cabeza a unos 250 kbps en cada sentido; partida de 10 min; datos de juego ≈ 10 kbps (despreciable).
- Tráfico por partida reenviada por TURN ≈ 250 kbps × 600 s × 2 sentidos ≈ **~40 MB**.
- Entre el 15 % y el 20 % de las partidas necesitan TURN.

| Escenario | Partidas/mes | GB por TURN/mes | Cloudflare TURN ($0,05/GB, 1 TB gratis) | coturn propio (Hetzner) | Twilio TURN (~$0,40/GB) |
|---|---|---|---|---|---|
| Prueba / amigos (50 usuarios activos al día) | 4.500 | ~35 GB | 0 $ | ~5 €/mes | ~15 $ |
| 1.000 usuarios activos al día, 3 partidas/día | 90.000 | ~700 GB | **0 $** | ~5 €/mes | ~280 $ |
| 10.000 usuarios activos al día | 900.000 | ~7 TB | ~300 $/mes | ~10–20 €/mes (1–2 servidores, 20 TB incluidos) | ~2.800 $ |
| 100.000 usuarios activos al día | 9 M | ~70 TB | ~3.500 $/mes | ~100–200 €/mes (varios servidores + gestión) | no tiene sentido |

Costes fijos adicionales:
- Hosting estático: 0 €.
- Señalización: 0 € (plan gratuito de Durable Objects / Firebase) o un servidor de 4–5 €/mes, que aguanta miles de conexiones WebSocket simultáneas.
- Dominio: ~10 €/año.

**Resumen**: hasta unos miles de usuarios diarios el coste es **prácticamente 0–10 €/mes**. El único coste que crece con el uso es el TURN, y solo por el vídeo. El modo avatar (sin vídeo) lo reduciría casi a cero.

---

### 2.1 Qué es TURN
WebRTC intenta conectar los dos navegadores directamente (P2P). Con STUN cada navegador averigua su IP pública y eso basta en ~80–85 % de los casos. Si un router o firewall lo impide (NAT simétrico, redes corporativas o universitarias, algunas redes 4G/5G), se usa un servidor **TURN**: un intermediario que recibe los paquetes de un jugador y los reenvía al otro. El juego funciona igual, pero todo el tráfico de esa partida pasa por el servidor, que cobra o consume ancho de banda. Por eso es el único coste que crece con el uso.

### 2.2 Coste sin vídeo del rival
Sin vídeo solo se envían datos: pose de la pala a 30 Hz, eventos de golpe y, en su caso, unos 52 valores faciales para animar un avatar. En total son unos 10–25 kbps, lo que supone **~1–2 MB por partida** (unas 20 veces menos que con vídeo).

| Escenario | GB por TURN/mes | Coste TURN |
|---|---|---|
| 1.000 usuarios activos al día | ~35 GB | 0 $ |
| 10.000 usuarios activos al día | ~350 GB | 0 $ (dentro del TB gratis de Cloudflare) |
| 100.000 usuarios activos al día | ~3,5 TB | ~125 $/mes en Cloudflare, o ~5–10 €/mes con coturn propio |

Por tanto, sin vídeo el coste total es básicamente **0–10 €/mes** hasta unos 100.000 usuarios activos al día. Con un tráfico tan pequeño incluso se podría prescindir de WebRTC y reenviar todo por el propio servidor WebSocket, a cambio de algo más de latencia.

---

## 3. Plan de implementación propuesto (fases)
0. Guardar este documento como `plan.md` en la raíz del repo, y hacer commit y push en `claude/wonderful-babbage-fzf2gu`.
1. **Prueba de concepto para un jugador** (`src/tracking/`, `src/game/`): escena three.js con mesa, bola con físicas y pala controlada por `HandLandmarker`, contra una pared o un bot. *Objetivo: validar que se juega bien.*
2. **Multijugador por datos**: `server/signaling.ts` (WebSocket con salas por código), conexión WebRTC con DataChannel, modelo de autoridad del golpeador, sincronización de reloj.
3. **Cabeza del rival**: recorte de la cara con `FaceLandmarker`, pista de vídeo WebRTC, `VideoTexture` con máscara y posición según la pose de la cabeza.
4. **TURN y despliegue**: Cloudflare Pages + señalización + credenciales TURN temporales; marcador, emparejamiento y pulido.

## 4. Verificación
- Fase 1: `npm run dev`, probar con la webcam y medir el retraso entre cámara y pala con un overlay de depuración (debe quedar por debajo de 100 ms) y los fps (30 o más).
- Fase 2: dos pestañas o dos equipos; simular latencia con el throttling de Chrome DevTools (100–200 ms) y comprobar que la bola coincide en ambos lados.
- Fase 3: comprobar el ancho de banda real en `chrome://webrtc-internals` para ajustar la estimación de costes.
- Probar TURN forzando `iceTransportPolicy: 'relay'`.
