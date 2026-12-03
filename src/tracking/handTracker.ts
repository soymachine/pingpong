import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import type { Paddle } from '../game/game.ts';
import { OneEuro } from './oneEuro.ts';

const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

// Zona de juego de la pala (metros).
const RANGE = { x: 0.85, yMid: 1.15, y: 0.35, z: 1.5 };
/** Fracción del encuadre de la cámara que cubre todo el recorrido de la pala. */
const CAMERA_REACH = 0.3;
/** Se adelanta la pala este tiempo para compensar el retraso de cámara + inferencia. */
const LOOKAHEAD_S = 0.05;
const PALM = [0, 5, 9, 13, 17];
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export class HandTracker {
  readonly paddle: Paddle = {
    pos: { x: 0, y: RANGE.yMid, z: RANGE.z },
    vel: { x: 0, y: 0, z: 0 },
    normal: { x: 0, y: 0, z: -1 },
  };
  tracked = false;
  /** Estadísticas para el overlay de depuración. */
  stats = { inferMs: 0, fps: 0 };
  readonly video = document.createElement('video');

  private landmarker!: HandLandmarker;
  private fx = new OneEuro();
  private fy = new OneEuro();
  private fz = new OneEuro(1, 2);
  private lastT = 0;
  private baseSize = 0;
  private sizeSamples: number[] = [];

  async start() {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: 640, height: 480, frameRate: { ideal: 60 }, facingMode: 'user' },
      audio: false,
    });
    this.video.srcObject = stream;
    this.video.playsInline = true;
    this.video.muted = true;
    await this.video.play();

    const fileset = await FilesetResolver.forVisionTasks(`${import.meta.env.BASE_URL}mediapipe-wasm`);
    this.landmarker = await HandLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MODEL_URL, delegate: 'GPU' },
      runningMode: 'VIDEO',
      numHands: 1,
    });
    this.loop();
  }

  /** Vuelve a tomar la distancia actual de la mano como referencia de profundidad. */
  recalibrate() {
    this.baseSize = 0;
    this.sizeSamples = [];
  }

  private loop = () => {
    const v = this.video;
    if ('requestVideoFrameCallback' in v) v.requestVideoFrameCallback(this.loop);
    else requestAnimationFrame(this.loop);
    if (v.readyState < 2) return;

    const now = performance.now();
    const dt = this.lastT ? (now - this.lastT) / 1000 : 0;
    if (dt > 0 && dt < 0.004) return;
    this.lastT = now;

    const result = this.landmarker.detectForVideo(v, now);
    this.stats.inferMs += (performance.now() - now - this.stats.inferMs) * 0.1;
    if (dt > 0) this.stats.fps += (1 / dt - this.stats.fps) * 0.1;

    const lm = result.landmarks[0];
    this.tracked = !!lm;
    if (!lm) {
      this.paddle.vel = { x: 0, y: 0, z: 0 };
      return;
    }

    // Centro de la palma, con la imagen en espejo.
    let cx = 0;
    let cy = 0;
    for (const i of PALM) {
      cx += 1 - lm[i].x;
      cy += lm[i].y;
    }
    cx /= PALM.length;
    cy /= PALM.length;

    // Profundidad: cuanto más grande se ve la mano, más cerca de la cámara (hacia la mesa).
    const aspect = v.videoWidth / v.videoHeight;
    const size = Math.hypot((lm[0].x - lm[9].x) * aspect, lm[0].y - lm[9].y);
    if (!this.baseSize) {
      this.sizeSamples.push(size);
      if (this.sizeSamples.length >= 30) {
        this.baseSize = this.sizeSamples.sort((a, b) => a - b)[15];
      }
    }
    const depth = this.baseSize ? clamp((size / this.baseSize - 1) * 1.2, -0.25, 0.6) : 0;

    const x = this.fx.filter(clamp((cx - 0.5) / CAMERA_REACH, -1, 1) * RANGE.x, dt);
    const y = this.fy.filter(RANGE.yMid + clamp((0.5 - cy) / CAMERA_REACH, -1, 1) * RANGE.y, dt);
    const z = this.fz.filter(RANGE.z - depth, dt);
    const vel = { x: this.fx.dx, y: this.fy.dx, z: this.fz.dx };
    this.paddle.vel = vel;
    this.paddle.pos = {
      x: x + vel.x * LOOKAHEAD_S,
      y: y + vel.y * LOOKAHEAD_S,
      z: z + vel.z * LOOKAHEAD_S,
    };

    // Normal de la palma a partir de muñeca, base del índice y base del meñique.
    const p = (i: number) => ({ x: (1 - lm[i].x) * aspect, y: -lm[i].y, z: lm[i].z * aspect });
    const [a, b, c] = [p(0), p(5), p(17)];
    const u = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
    const w = { x: c.x - a.x, y: c.y - a.y, z: c.z - a.z };
    let nx = u.y * w.z - u.z * w.y;
    let ny = u.z * w.x - u.x * w.z;
    let nz = u.x * w.y - u.y * w.x;
    const len = Math.hypot(nx, ny, nz) || 1;
    const s = nz > 0 ? -1 / len : 1 / len;
    const n = this.paddle.normal;
    nx = n.x + (nx * s - n.x) * 0.3;
    ny = n.y + (ny * s - n.y) * 0.3;
    nz = n.z + (nz * s - n.z) * 0.3;
    const l2 = Math.hypot(nx, ny, nz) || 1;
    this.paddle.normal = { x: nx / l2, y: ny / l2, z: nz / l2 };
  };
}
