// Copia el runtime WASM de MediaPipe a public/ para servirlo desde el mismo origen.
import { cpSync, mkdirSync } from 'node:fs';
mkdirSync('public/mediapipe-wasm', { recursive: true });
cpSync('node_modules/@mediapipe/tasks-vision/wasm', 'public/mediapipe-wasm', { recursive: true });
