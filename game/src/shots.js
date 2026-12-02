// shots.js — deterministic screenshot staging for Senja Drift.
// ?shot=start shows the grid and countdown over the whole wave circuit.
// ?shot=play drops the player into lap 2, mid-drift through a corner.
// ?shot=drift stages a full opposite-lock slide through the hairpin.
// ?shot=end crosses the finish line after lap 3 with confetti.
// Each scene runs the real simulation with the autopilot for a fixed number
// of steps, then freezes, so the same seed always stages the same frame.

import { stepGame, autopilotInput, beginRace } from './main.js';

const DT = 1 / 60;

function startRaceNow(game) {
  beginRace(game);
}

function stepMany(game, count, inputFn) {
  for (let i = 0; i < count; i++) {
    game.raceTime += DT;
    stepGame(game, inputFn(game, i));
    game.player.lapTime = game.raceTime - game.player.lapStartTime;
    if (game.player.finished) break;
  }
}

function forceDriftSteps(game, count, steerLeft) {
  stepMany(game, count, () => ({
    up: true, down: false,
    left: steerLeft, right: !steerLeft,
    drift: true, boost: false,
  }));
}

export function stageShot(game, name) {
  if (name === 'start') {
    // Grid + countdown, wide camera over the whole circuit.
    game.state = 'countdown';
    game.countdownT = 2.6;
    game.countdownText = '3';
    game.camera.x = 1300;
    game.camera.y = 850;
    game.camera.zoom = 0.5;
    game.frozen = true;
    return;
  }

  if (name === 'play') {
    startRaceNow(game);
    // Race until the player is on lap 2 and in a corner, then drift through it.
    let guard = 0;
    while (guard < 60 * 90) {
      game.raceTime += DT;
      stepGame(game, autopilotInput(game));
      game.player.lapTime = game.raceTime - game.player.lapStartTime;
      guard++;
      const p = game.player;
      const curv = Math.abs(game.track.points[p.trackIndex].curvature);
      if (p.lap === 2 && curv > 0.15 && p.speed > 300) break;
    }
    // A short forced drift so skid marks and slide read in the frame.
    const p = game.player;
    const ahead = game.track.points[(p.trackIndex + 12) % game.track.count];
    const turn = ahead.curvature > 0;
    forceDriftSteps(game, 14, !turn);
    // Follow camera on the player, close enough to read the drift.
    game.camera.x = Math.max(820, Math.min(1780, p.x + Math.cos(p.angle) * 70));
    game.camera.y = Math.max(460, Math.min(1240, p.y + Math.sin(p.angle) * 70));
    game.camera.zoom = 0.78;
    game.frozen = true;
    return;
  }

  if (name === 'drift') {
    startRaceNow(game);
    // Find the hairpin: the sharpest curvature on the track.
    let hairIndex = 0;
    let hairCurv = 0;
    for (let i = 0; i < game.track.count; i++) {
      const c = Math.abs(game.track.points[i].curvature);
      if (c > hairCurv) {
        hairCurv = c;
        hairIndex = i;
      }
    }
    let guard = 0;
    while (guard < 60 * 60) {
      game.raceTime += DT;
      stepGame(game, autopilotInput(game));
      game.player.lapTime = game.raceTime - game.player.lapStartTime;
      guard++;
      const idx = game.player.trackIndex;
      const dist = Math.min(
        Math.abs(idx - hairIndex),
        game.track.count - Math.abs(idx - hairIndex),
      );
      if (dist < 26 && game.player.speed > 260) break;
    }
    game.player.boost = 92;
    const p = game.player;
    const ahead = game.track.points[(p.trackIndex + 12) % game.track.count];
    forceDriftSteps(game, 22, ahead.curvature <= 0);
    game.camera.x = Math.max(710, Math.min(1890, p.x + Math.cos(p.angle) * 60));
    game.camera.y = Math.max(400, Math.min(1300, p.y + Math.sin(p.angle) * 60));
    game.camera.zoom = 0.9;
    game.frozen = true;
    return;
  }

  if (name === 'end') {
    startRaceNow(game);
    let guard = 0;
    while (guard < 60 * 240 && !game.player.finished) {
      game.raceTime += DT;
      stepGame(game, autopilotInput(game));
      game.player.lapTime = game.raceTime - game.player.lapStartTime;
      guard++;
    }
    game.state = 'finished';
    game.finishedAt = game.raceTime;
    game.camera.x = Math.max(800, Math.min(1800, game.player.x));
    game.camera.y = Math.max(450, Math.min(1250, game.player.y));
    game.camera.zoom = 0.8;
    game.frozen = true;
    return;
  }

  // Unknown shot name: leave the menu up.
  game.state = 'menu';
  game.frozen = true;
}
