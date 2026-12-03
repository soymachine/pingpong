// Físicas deterministas de la bola. Sin dependencias: dado un golpe (pos, vel, spin),
// ambos jugadores pueden simular exactamente la misma trayectoria.

export type V3 = { x: number; y: number; z: number };

/** 1 = jugador local (z > 0), -1 = rival (z < 0). */
export type Side = 1 | -1;

export const TABLE = { length: 2.74, width: 1.525, height: 0.76, netHeight: 0.1525 };
export const BALL_R = 0.02;
export const G = 9.81;
export const DT = 1 / 240;

const DRAG = 0.04;
const MAGNUS = 0.004;
const RESTITUTION = 0.9;
const SPIN_KICK = 0.004;
const NET_OVERHANG = 0.15;
const FLOOR_Y = 0.2;

export interface Ball {
  pos: V3;
  vel: V3;
  spin: V3;
}

export type StepEvent = { type: 'bounce'; side: Side } | { type: 'net' } | { type: 'out' };

export function stepBall(b: Ball): StepEvent | null {
  const { pos, vel, spin } = b;
  const speed = Math.hypot(vel.x, vel.y, vel.z);
  const ax = MAGNUS * (spin.y * vel.z - spin.z * vel.y) - DRAG * speed * vel.x;
  const ay = MAGNUS * (spin.z * vel.x - spin.x * vel.z) - DRAG * speed * vel.y - G;
  const az = MAGNUS * (spin.x * vel.y - spin.y * vel.x) - DRAG * speed * vel.z;

  const prevY = pos.y;
  const prevZ = pos.z;
  vel.x += ax * DT;
  vel.y += ay * DT;
  vel.z += az * DT;
  pos.x += vel.x * DT;
  pos.y += vel.y * DT;
  pos.z += vel.z * DT;

  // Red
  if (
    prevZ !== 0 &&
    Math.sign(prevZ) !== Math.sign(pos.z) &&
    pos.y < TABLE.height + TABLE.netHeight + BALL_R * 0.5 &&
    pos.y > TABLE.height - BALL_R &&
    Math.abs(pos.x) < TABLE.width / 2 + NET_OVERHANG
  ) {
    pos.z = Math.sign(prevZ) * BALL_R;
    vel.z *= -0.25;
    vel.x *= 0.5;
    return { type: 'net' };
  }

  // Bote en la mesa
  const top = TABLE.height + BALL_R;
  if (
    vel.y < 0 &&
    pos.y < top &&
    prevY >= top &&
    Math.abs(pos.x) <= TABLE.width / 2 &&
    Math.abs(pos.z) <= TABLE.length / 2
  ) {
    pos.y = top;
    vel.y *= -RESTITUTION;
    vel.x = vel.x * 0.98 - SPIN_KICK * spin.z;
    vel.z = vel.z * 0.98 + SPIN_KICK * spin.x;
    spin.x *= 0.6;
    spin.y *= 0.6;
    spin.z *= 0.6;
    return { type: 'bounce', side: pos.z > 0 ? 1 : -1 };
  }

  if (pos.y < FLOOR_Y) return { type: 'out' };
  return null;
}

/**
 * Velocidad inicial para que la bola caiga en (targetX, targetZ) sobre la mesa.
 * `flightTime` se alarga si hace falta para pasar por encima de la red.
 */
export function ballisticShot(from: V3, targetX: number, targetZ: number, flightTime: number): V3 {
  const ty = TABLE.height + BALL_R;
  let T = flightTime;
  for (;;) {
    const vy = (ty - from.y + 0.5 * G * T * T) / T;
    const tNet = (T * -from.z) / (targetZ - from.z);
    const yNet = from.y + vy * tNet - 0.5 * G * tNet * tNet;
    if (yNet > TABLE.height + TABLE.netHeight + 0.06 || T >= 1.3) {
      return { x: (targetX - from.x) / T, y: vy, z: (targetZ - from.z) / T };
    }
    T += 0.04;
  }
}
