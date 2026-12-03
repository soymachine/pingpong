# pingpong

Ping pong 3D para navegador (three.js) en el que la pala se mueve con la mano delante de la webcam.
El análisis de viabilidad, la arquitectura y la estimación de costes están en [plan.md](plan.md).

Estado: fase 1 (un jugador contra un bot). El multijugador y la cabeza del rival aún no están hechos.

```
npm install
npm run dev     # juego en http://localhost:5173
npm test        # tests de las físicas
npm run build
```

La webcam necesita `localhost` o HTTPS. Si no hay cámara se puede jugar con el ratón.
