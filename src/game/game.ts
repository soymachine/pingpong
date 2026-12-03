// Reglas, marcador y bot. No depende de three.js.
import { ballisticShot, DT, stepBall, TABLE, type Ball, type Side, type V3 } from './physics.ts';

export interface Paddle {
  pos: V3;
  vel: V3;
  /** Normal de la cara de la pala (unitaria). */
  normal: V3;
}

export type GameEvent = 'hit' | 'bounce' | 'net' | 'point';
type Phase = 'serve' | 'rally' | 'pause';

const PLAYER_Z = 1.5;
const SERVE_POS: Record<Side, V3> = { 1: { x: 0, y: 1.05, z: 1.4 }, [-1]: { x: 0, y: 1.0, z: -1.3 } };
const WIN_SCORE = 11;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export class Game {
  ball: Ball = { pos: { ...SERVE_POS[1] }, vel: { x: 0, y: 0, z: 0 }, spin: { x: 0, y: 0, z: 0 } };
  bot: Paddle = { pos: { x: 0, y: 1.0, z: -PLAYER_Z }, vel: { x: 0, y: 0, z: 0 }, normal: { x: 0, y: 0, z: 1 } };
  score: Record<Side, number> = { 1: 0, [-1]: 0 };
  server: Side = 1;
  phase: Phase = 'serve';
  message = '';
  onEvent: (e: GameEvent) => void = () => {};

  private lastHitter: Side = 1;
  private bounces = 0;
  private timer = 0;
  private acc = 0;
  private time = 0;
  private botMiss = false;

  update(dt: number, player: Paddle) {
    this.acc += Math.min(dt, 0.1);
    while (this.acc >= DT) {
      this.acc -= DT;
      this.tick(player);
    }
  }

  private tick(player: Paddle) {
    this.time += DT;
    this.moveBot();

    if (this.phase === 'pause') {
      this.timer -= DT;
      if (this.timer <= 0) this.startServe();
      return;
    }

    if (this.phase === 'serve') {
      const p = SERVE_POS[this.server];
      this.ball.pos = { x: p.x, y: p.y + Math.sin(this.time * 3) * 0.02, z: p.z };
      if (this.server === 1) {
        if (this.touches(player)) this.hit(1, player, true);
      } else {
        this.timer -= DT;
        if (this.timer <= 0) this.botShot();
      }
      return;
    }

    const ev = stepBall(this.ball);
    if (ev?.type === 'bounce') {
      this.onEvent('bounce');
      if (ev.side === this.lastHitter) return this.point(-this.lastHitter as Side);
      if (++this.bounces === 2) return this.point(this.lastHitter);
    } else if (ev?.type === 'net') {
      this.onEvent('net');
    } else if (ev?.type === 'out') {
      return this.point(this.bounces >= 1 ? this.lastHitter : (-this.lastHitter as Side));
    }

    // Solo se puede devolver tras el bote en campo propio (sin voleas).
    if (this.bounces !== 1) return;
    const b = this.ball;
    if (this.lastHitter === -1 && b.vel.z > 0 && this.touches(player)) {
      this.hit(1, player, false);
    } else if (this.lastHitter === 1 && !this.botMiss) {
      const reachable = Math.abs(b.pos.x - this.bot.pos.x) < 0.2;
      const inPosition = b.pos.z < -1.25 || (b.vel.y < 0 && b.pos.y < TABLE.height + 0.2);
      if (reachable && inPosition) this.botShot();
    }
  }

  private touches(p: Paddle) {
    const b = this.ball.pos;
    return Math.abs(b.x - p.pos.x) < 0.16 && Math.abs(b.y - p.pos.y) < 0.16 && Math.abs(b.z - p.pos.z) < 0.25;
  }

  /** Golpe del jugador: tiro asistido cuya dirección, profundidad y efecto salen del movimiento de la pala. */
  private hit(side: Side, p: Paddle, isServe: boolean) {
    const speed = Math.hypot(p.vel.x, p.vel.y, p.vel.z);
    const power = clamp(speed / 3, 0, 1);
    const aim = clamp(p.vel.x * 0.25 + p.normal.x * 0.6, -1, 1);
    const tx = clamp(this.ball.pos.x * 0.3 + aim * 0.6, -0.65, 0.65);
    const tz = -side * (0.45 + 0.7 * power);
    const T = isServe ? 0.85 - 0.25 * power : 0.85 - 0.4 * power;
    this.launch(side, tx, tz, T, clamp(p.vel.y * 25, -80, 80));
  }

  private botShot() {
    const out = Math.random() < 0.12;
    const tx = out ? (Math.random() < 0.5 ? -1 : 1) : (Math.random() - 0.5) * 1.1;
    this.launch(-1, tx, 0.5 + Math.random() * 0.65, 0.6 + Math.random() * 0.25, Math.random() * 40);
  }

  private launch(side: Side, tx: number, tz: number, T: number, topspin: number) {
    this.ball.vel = ballisticShot(this.ball.pos, tx, tz, T);
    this.ball.spin = { x: -side * topspin, y: 0, z: 0 };
    this.lastHitter = side;
    this.bounces = 0;
    this.phase = 'rally';
    this.message = '';
    // El bot falla más cuanto más rápida va la bola.
    this.botMiss = side === 1 && Math.random() < 0.05 + 0.35 * clamp((0.85 - T) / 0.4, 0, 1);
    this.onEvent('hit');
  }

  private moveBot() {
    const b = this.ball;
    const bot = this.bot;
    const chasing = this.phase === 'rally' && this.lastHitter === 1;
    const tx = chasing ? b.pos.x + (this.botMiss ? 0.35 : 0) : this.phase === 'serve' && this.server === -1 ? 0 : bot.pos.x * 0.98;
    const ty = chasing ? clamp(b.pos.y, 0.85, 1.3) : 1.0;
    const max = 2.8 * DT;
    const dx = clamp(tx - bot.pos.x, -max, max);
    const dy = clamp(ty - bot.pos.y, -max, max);
    bot.pos.x += dx;
    bot.pos.y += dy;
    bot.vel = { x: dx / DT, y: dy / DT, z: 0 };
  }

  private point(winner: Side) {
    this.score[winner]++;
    this.onEvent('point');
    const total = this.score[1] + this.score[-1];
    if (total % 2 === 0) this.server = -this.server as Side;
    this.phase = 'pause';
    this.timer = 1.2;
    const [a, b] = [this.score[1], this.score[-1]];
    if (Math.max(a, b) >= WIN_SCORE && Math.abs(a - b) >= 2) {
      this.message = a > b ? '¡Has ganado!' : 'Has perdido';
      this.timer = 3;
      this.score = { 1: 0, [-1]: 0 };
      this.server = 1;
    } else {
      this.message = winner === 1 ? 'Punto para ti' : 'Punto para el rival';
    }
  }

  private startServe() {
    this.phase = 'serve';
    this.timer = 1;
    this.ball.vel = { x: 0, y: 0, z: 0 };
    this.ball.spin = { x: 0, y: 0, z: 0 };
    this.message = this.server === 1 ? 'Tu saque: golpea la bola' : '';
  }
}
