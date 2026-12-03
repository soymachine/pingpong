import { Game, type GameEvent, type Paddle } from './game/game.ts';
import { GameScene } from './game/scene.ts';
import { MouseInput } from './input/mouse.ts';
import { HandTracker } from './tracking/handTracker.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('game');
const scene = new GameScene(canvas);
const game = new Game();

let getPaddle: () => Paddle = () => game.bot;
let tracker: HandTracker | null = null;
let mouse: MouseInput | null = null;
let running = false;

// Sonidos mínimos con WebAudio.
let audio: AudioContext | null = null;
const TONES: Record<GameEvent, [number, number]> = { hit: [900, 0.05], bounce: [520, 0.04], net: [200, 0.1], point: [330, 0.25] };
game.onEvent = (e) => {
  if (!audio) return;
  const [freq, dur] = TONES[e];
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.15, audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + dur);
  osc.connect(gain).connect(audio.destination);
  osc.start();
  osc.stop(audio.currentTime + dur);
};

function begin() {
  audio = new AudioContext();
  $('start').hidden = true;
  $('hud').hidden = false;
  game.message = 'Tu saque: golpea la bola';
  running = true;
}

$('btn-webcam').onclick = async () => {
  const status = $('status');
  status.textContent = 'Cargando cámara y modelo de seguimiento…';
  try {
    tracker = new HandTracker();
    await tracker.start();
    getPaddle = () => tracker!.paddle;
    const preview = $('preview');
    preview.hidden = false;
    preview.prepend(tracker.video);
    begin();
  } catch (err) {
    tracker = null;
    status.textContent = `No se pudo iniciar la webcam (${(err as Error).message}). Prueba con el ratón.`;
  }
};

$('btn-mouse').onclick = () => {
  mouse = new MouseInput(canvas);
  getPaddle = () => mouse!.paddle;
  begin();
};

addEventListener('keydown', (e) => {
  if (e.key.toLowerCase() === 'c') tracker?.recalibrate();
});

let last = performance.now();
let renderFps = 60;
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = (now - last) / 1000;
  last = now;
  if (dt > 0) renderFps += (1 / dt - renderFps) * 0.05;

  mouse?.update();
  const paddle = getPaddle();
  if (running) game.update(dt, paddle);
  scene.render(game.ball.pos, paddle, game.bot);

  $('score').textContent = `${game.score[1]} : ${game.score[-1]}`;
  $('message').textContent = tracker && !tracker.tracked ? 'Muestra la mano a la cámara' : game.message;
  $('debug').textContent = tracker
    ? `render ${renderFps.toFixed(0)} fps · seguimiento ${tracker.stats.fps.toFixed(0)} fps · inferencia ${tracker.stats.inferMs.toFixed(0)} ms · C = recalibrar profundidad`
    : `render ${renderFps.toFixed(0)} fps`;
}
requestAnimationFrame(frame);
