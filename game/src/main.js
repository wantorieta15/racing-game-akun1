// main.js — Senja Drift: game loop, race state, camera and staging glue.
// Fixed timestep (1/60s), seeded RNG, no Math.random / Date.now in the
// simulation: the same seed and the same inputs replay the same race.
// Shot mode (?shot=start|play|drift|end&seed=1) stages deterministic scenes
// for screenshots; normal play starts from the menu.

import { makeRng } from './random.js';
import { buildTrack, gridSlot, TOTAL_LAPS } from './track.js';
import { makeCar, stepCar, updateLap, CAR_LENGTH, CAR_WIDTH } from './car.js';
import { RIVAL_DEFS, aiInput } from './rivals.js';
import { buildWorldLayer, drawFrame } from './render.js';
import { makeInput } from './input.js';
import { makeAudio } from './audio.js';
import { stageShot } from './shots.js';

const DT = 1 / 60;
const PLAYER_DEF = { name: 'YOU', color: '#ff5e78', accent: '#ffd166', number: 1, skill: 1 };

function queryParams() {
  const q = new URLSearchParams(window.location.search);
  return { shot: q.get('shot') || '', seed: parseInt(q.get('seed') || '1', 10) || 1 };
}

export function createGame(canvas) {
  const { shot, seed } = queryParams();
  const game = {
    canvas,
    ctx: canvas.getContext('2d'),
    seed,
    shot,
    track: buildTrack(),
    cars: [],
    player: null,
    worldLayer: null,
    skids: [],
    particles: [],
    camera: { x: 1300, y: 850, zoom: 0.5 },
    state: 'menu', // menu | countdown | go | race | finished
    raceTime: 0,
    countdownT: 0,
    countdownText: '3',
    goT: 0,
    frozen: false,
    finishedAt: 0,
    rngVisual: makeRng(seed ^ 0x9e3779b9),
    input: makeInput(),
    audio: makeAudio(),
    lastSkid: new Map(),
  };
  game.input.attach();
  resetRace(game);
  if (shot) stageShot(game, shot);
  return game;
}

export function resetRace(game) {
  const rng = makeRng(game.seed * 31 + 7);
  game.worldLayer = buildWorldLayer(game.track, rng);
  game.skids = [];
  game.particles = [];
  game.cars = [];
  game.raceTime = 0;
  game.state = 'menu';
  game.countdownT = 0;
  game.goT = 0;
  game.frozen = false;
  game.lastSkid = new Map();
  const defs = [PLAYER_DEF, ...RIVAL_DEFS];
  defs.forEach((def, i) => {
    const slot = gridSlot(game.track, i);
    const car = makeCar({
      name: def.name,
      color: def.color,
      accent: def.accent,
      number: def.number,
      skill: def.skill || 1,
      laneOffset: def.laneOffset || 0,
      isPlayer: i === 0,
      x: slot.x,
      y: slot.y,
      angle: slot.angle,
      index: slot.index,
      position: i + 1,
    });
    game.cars.push(car);
  });
  game.player = game.cars[0];
  game.camera.x = 1300;
  game.camera.y = 850;
  game.camera.zoom = 0.5;
}

// One fixed simulation step. `playerInput` is the driving frame for the
// player (autopilot in shot mode, keys in normal play).
export function stepGame(game, playerInput) {
  const events = [];
  for (const car of game.cars) {
    if (car.finished) continue;
    const input = car.isPlayer ? playerInput : aiInput(car, game.track, game.player, null);
    stepCar(car, input, DT, game.track, events);
    const lapEvent = updateLap(car, game.track, game.raceTime);
    if (lapEvent === 'finish' && car.isPlayer) {
      game.audio.finishJingle();
      burstConfetti(game, car.x, car.y);
    }
  }
  // Positions from total progress.
  const ordered = [...game.cars].sort((a, b) => b.totalProgress - a.totalProgress);
  ordered.forEach((car, i) => { car.position = i + 1; });

  // Turn step events into skid marks and particles.
  for (const ev of events) {
    if (ev.type === 'skid') {
      addSkid(game, ev);
    } else if (ev.type === 'spark') {
      for (let k = 0; k < 8; k++) addParticle(game, ev.x, ev.y, '#ffd94d', 2.5, 0.4);
    } else if (ev.type === 'dust') {
      addParticle(game, ev.x, ev.y, '#d9b078', 4, 0.7);
    }
  }
  updateParticles(game, DT);
  // Expire old skid marks.
  for (let i = game.skids.length - 1; i >= 0; i--) {
    game.skids[i].life -= DT;
    if (game.skids[i].life <= 0) game.skids.splice(i, 1);
  }
  if (game.skids.length > 700) game.skids.splice(0, game.skids.length - 700);
}

function addSkid(game, ev) {
  const fx = Math.cos(ev.angle);
  const fy = Math.sin(ev.angle);
  const nx = -fy;
  const ny = fx;
  const bx = ev.x - fx * (CAR_LENGTH / 2 - 7);
  const by = ev.y - fy * (CAR_LENGTH / 2 - 7);
  // One short mark per rear wheel, trailing behind the car.
  for (const side of [-1, 1]) {
    const x = bx + nx * side * (CAR_WIDTH / 2 - 1);
    const y = by + ny * side * (CAR_WIDTH / 2 - 1);
    game.skids.push({ x1: x - fx * 9, y1: y - fy * 9, x2: x, y2: y, life: 9, maxLife: 9 });
  }
}

function addParticle(game, x, y, color, size, life) {
  if (game.particles.length > 420) return;
  const a = game.rngVisual.next() * Math.PI * 2;
  const sp = game.rngVisual.range(20, 90);
  game.particles.push({
    x, y,
    vx: Math.cos(a) * sp,
    vy: Math.sin(a) * sp,
    color, size: size * game.rngVisual.range(0.7, 1.3),
    life, maxLife: life,
  });
}

function burstConfetti(game, x, y) {
  const colors = ['#ffd166', '#ff5e78', '#4ecdc4', '#f5f5f5', '#ff9f1c'];
  for (let k = 0; k < 90; k++) {
    const a = game.rngVisual.next() * Math.PI * 2;
    const sp = game.rngVisual.range(60, 260);
    game.particles.push({
      x: x + game.rngVisual.range(-20, 20),
      y: y + game.rngVisual.range(-20, 20),
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp - 60,
      color: colors[k % colors.length],
      size: game.rngVisual.range(2, 5),
      life: game.rngVisual.range(1.2, 2.4),
      maxLife: 2.4,
    });
  }
}

function updateParticles(game, dt) {
  for (let i = game.particles.length - 1; i >= 0; i--) {
    const p = game.particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 1 - 1.6 * dt;
    p.vy *= 1 - 1.6 * dt;
    p.life -= dt;
    if (p.life <= 0) game.particles.splice(i, 1);
  }
}

function updateCamera(game, dt) {
  const cam = game.camera;
  const p = game.player;
  let tx;
  let ty;
  let tz;
  if (game.state === 'menu' || (game.shot === 'start' && game.frozen)) {
    // Wide shot: the whole wave circuit in frame.
    tx = 1300;
    ty = 850;
    tz = 0.5;
  } else {
    tx = p.x + Math.cos(p.angle) * 70;
    ty = p.y + Math.sin(p.angle) * 70;
    tz = 0.8 - Math.min(0.06, Math.abs(p.speed) * 0.00008) + (p.boosting ? 0.08 : 0);
  }
  // Keep the view inside the world so no black bars show at the edges.
  const halfW = 640 / tz;
  const halfH = 360 / tz;
  tx = Math.max(halfW, Math.min(2600 - halfW, tx));
  ty = Math.max(halfH, Math.min(1700 - halfH, ty));
  const k = 1 - Math.exp(-4.5 * dt);
  cam.x += (tx - cam.x) * k;
  cam.y += (ty - cam.y) * k;
  cam.zoom += (tz - cam.zoom) * (1 - Math.exp(-3 * dt));
}

function startCountdown(game) {
  game.state = 'countdown';
  game.countdownT = 3.0;
  game.countdownText = '3';
  game.audio.ensure();
  game.audio.resume();
  game.audio.countdownBeep(false);
}

function beginRace(game) {
  game.state = 'race';
  game.raceTime = 0;
  for (const car of game.cars) {
    car.lapStartTime = 0;
    car.lapTime = 0;
  }
}

// The autopilot drives the player exactly like a rival does, so shot scenes
// and demos play themselves with the same code the AI uses.
export function autopilotInput(game) {
  return aiInput(game.player, game.track, null, null);
}

function runLoop(game) {
  let last = performance.now();
  let acc = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const elapsed = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (game.frozen) {
      drawFrame(game.ctx, game);
      return;
    }
    // Edge keys.
    if (game.input.consume('Enter') || game.input.consume('MouseClick')) {
      if (game.state === 'menu') startCountdown(game);
      game.audio.ensure();
      game.audio.resume();
    }
    if (game.input.consume('KeyR') && (game.state === 'race' || game.state === 'finished' || game.state === 'go')) {
      resetRace(game);
    }
    if (game.input.consume('KeyM')) game.audio.toggleMute();
    if (game.input.consume('KeyP') && game.state === 'race') {
      game.state = 'paused';
    } else if (game.input.consume('KeyP') && game.state === 'paused') {
      game.state = 'race';
    }

    acc += elapsed;
    let steps = 0;
    while (acc >= DT && steps < 5) {
      acc -= DT;
      steps++;
      if (game.state === 'countdown') {
        game.countdownT -= DT;
        const n = Math.ceil(game.countdownT);
        const text = game.countdownT > 0 ? String(Math.max(1, n)) : 'GO!';
        if (text !== game.countdownText) {
          game.countdownText = text;
          if (text !== 'GO!') game.audio.countdownBeep(false);
        }
        if (game.countdownT <= 0) {
          game.state = 'go';
          game.goT = 0.7;
          game.audio.countdownBeep(true);
          beginRace(game);
        }
      } else if (game.state === 'go') {
        game.goT -= DT;
        game.raceTime += DT;
        stepGame(game, game.input.frame());
        if (game.goT <= 0) game.state = 'race';
      } else if (game.state === 'race') {
        game.raceTime += DT;
        stepGame(game, game.input.frame());
        if (game.player.finished) {
          game.state = 'finished';
          game.finishedAt = game.raceTime;
        }
      } else if (game.state === 'finished') {
        // Rivals keep racing until they finish or 25s pass, then freeze.
        game.raceTime += DT;
        stepGame(game, { up: false, down: true, left: false, right: false, drift: false, boost: false });
        const allDone = game.cars.every((c) => c.finished);
        if (allDone || game.raceTime - game.finishedAt > 25) game.frozen = true;
      }
      // Lap-time display.
      game.player.lapTime = game.raceTime - game.player.lapStartTime;
      updateCamera(game, DT);
    }
    game.audio.update(game.player.speed, game.player.drifting, game.player.boosting);
    drawFrame(game.ctx, game);
  }
  requestAnimationFrame(frame);
}

function boot() {
  const canvas = document.getElementById('game');
  const game = createGame(canvas);
  runLoop(game);
  window.__senjaDrift = game;
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}

export { TOTAL_LAPS, beginRace };
