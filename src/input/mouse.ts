import type { Paddle } from '../game/game.ts';
import { OneEuro } from '../tracking/oneEuro.ts';

/** Control alternativo con ratón o dedo, para probar sin cámara. */
export class MouseInput {
  readonly paddle: Paddle = {
    pos: { x: 0, y: 1.15, z: 1.5 },
    vel: { x: 0, y: 0, z: 0 },
    normal: { x: 0, y: 0, z: -1 },
  };
  private fx = new OneEuro(4, 3);
  private fy = new OneEuro(4, 3);
  private lastT = 0;

  constructor(target: HTMLElement) {
    target.addEventListener('pointermove', (e) => {
      const now = performance.now();
      const dt = this.lastT ? (now - this.lastT) / 1000 : 0;
      this.lastT = now;
      const x = this.fx.filter((e.clientX / innerWidth - 0.5) * 2 * 0.85, dt);
      const y = this.fy.filter(1.15 + (0.5 - e.clientY / innerHeight) * 2 * 0.35, dt);
      this.paddle.pos = { x, y, z: 1.5 };
      this.paddle.vel = { x: this.fx.dx, y: this.fy.dx, z: 0 };
    });
  }

  /** La velocidad decae si el puntero deja de moverse. */
  update() {
    if (performance.now() - this.lastT > 80) this.paddle.vel = { x: 0, y: 0, z: 0 };
  }
}
