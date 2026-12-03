import * as THREE from 'three';
import { BALL_R, TABLE, type V3 } from './physics.ts';
import type { Paddle } from './game.ts';

const FORWARD = new THREE.Vector3(0, 0, 1);

export class GameScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(55, 1, 0.05, 50);
  private ball: THREE.Mesh;
  private shadow: THREE.Mesh;
  private playerPaddle: THREE.Group;
  private botPaddle: THREE.Group;
  private tmp = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.scene.background = new THREE.Color(0x10141c);
    this.scene.fog = new THREE.Fog(0x10141c, 6, 14);

    this.camera.position.set(0, 1.6, 2.9);
    this.camera.lookAt(0, 0.85, -0.3);

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x223044, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4);
    sun.position.set(1.5, 4, 2);
    this.scene.add(sun);

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshStandardMaterial({ color: 0x1b2230 }));
    floor.rotation.x = -Math.PI / 2;
    this.scene.add(floor);

    this.buildTable();

    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_R, 24, 16),
      new THREE.MeshStandardMaterial({ color: 0xffa726, emissive: 0x5a2d00 }),
    );
    this.scene.add(this.ball);
    this.shadow = new THREE.Mesh(
      new THREE.CircleGeometry(BALL_R * 1.3, 20),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35 }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.scene.add(this.shadow);

    this.playerPaddle = this.buildPaddle(0xe53935, 0.6);
    this.botPaddle = this.buildPaddle(0x1e88e5, 1);
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  private buildTable() {
    const { length, width, height, netHeight } = TABLE;
    const top = new THREE.Mesh(
      new THREE.BoxGeometry(width, 0.03, length),
      new THREE.MeshStandardMaterial({ color: 0x1f5fa8, roughness: 0.6 }),
    );
    top.position.y = height - 0.015;
    this.scene.add(top);

    const white = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const line = (w: number, l: number, x: number, z: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), white);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, height + 0.001, z);
      this.scene.add(m);
    };
    line(0.02, length, -width / 2 + 0.01, 0);
    line(0.02, length, width / 2 - 0.01, 0);
    line(width, 0.02, 0, -length / 2 + 0.01);
    line(width, 0.02, 0, length / 2 - 0.01);
    line(0.006, length, 0, 0);

    const net = new THREE.Mesh(
      new THREE.PlaneGeometry(width + 0.3, netHeight),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, side: THREE.DoubleSide }),
    );
    net.position.y = height + netHeight / 2;
    this.scene.add(net);

    const legMat = new THREE.MeshStandardMaterial({ color: 0x2a2f3a });
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, height - 0.03, 0.05), legMat);
        leg.position.set(sx * (width / 2 - 0.15), (height - 0.03) / 2, sz * (length / 2 - 0.25));
        this.scene.add(leg);
      }
  }

  private buildPaddle(color: number, opacity: number) {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color, transparent: opacity < 1, opacity, roughness: 0.5 });
    const blade = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.012, 32), mat);
    blade.rotation.x = Math.PI / 2;
    const handle = new THREE.Mesh(
      new THREE.BoxGeometry(0.028, 0.1, 0.02),
      new THREE.MeshStandardMaterial({ color: 0xc8a165, transparent: opacity < 1, opacity }),
    );
    handle.position.y = -0.125;
    g.add(blade, handle);
    this.scene.add(g);
    return g;
  }

  private place(g: THREE.Group, p: Paddle) {
    g.position.set(p.pos.x, p.pos.y, p.pos.z);
    this.tmp.set(p.normal.x, p.normal.y, p.normal.z);
    // Un disco es simétrico: se orienta siempre hacia +z para que el mango no se dé la vuelta.
    if (this.tmp.z < 0) this.tmp.negate();
    g.quaternion.setFromUnitVectors(FORWARD, this.tmp.normalize());
  }

  render(ball: V3, player: Paddle, bot: Paddle) {
    this.ball.position.set(ball.x, ball.y, ball.z);
    const overTable = Math.abs(ball.x) <= TABLE.width / 2 && Math.abs(ball.z) <= TABLE.length / 2;
    this.shadow.position.set(ball.x, (overTable ? TABLE.height : 0) + 0.002, ball.z);
    this.place(this.playerPaddle, player);
    this.place(this.botPaddle, bot);
    this.renderer.render(this.scene, this.camera);
  }

  private resize() {
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }
}
