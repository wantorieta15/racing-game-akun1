// render.js — everything Senja Drift draws.
// The beach, sea and asphalt are painted once onto an offscreen world layer;
// each frame draws that layer through the camera, then skid marks, particles,
// the six cars, and the HUD (lap, position, speed, boost, minimap, timer).

import { WORLD_W, WORLD_H } from './track.js';
import { CAR_LENGTH, CAR_WIDTH } from './car.js';

const SAND_A = '#e9c184';
const SAND_B = '#dfb06e';
const SEA_A = '#2fa8a0';
const SEA_B = '#1b6f8f';
const ASPHALT = '#3d414e';
const ASPHALT_EDGE = '#2c2f3a';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ---- static world layer -------------------------------------------------

export function buildWorldLayer(track, rng) {
  const c = document.createElement('canvas');
  c.width = WORLD_W;
  c.height = WORLD_H;
  const ctx = c.getContext('2d');

  // Sand.
  ctx.fillStyle = SAND_A;
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  for (let i = 0; i < 5200; i++) {
    const x = rng.range(0, WORLD_W);
    const y = rng.range(0, WORLD_H);
    ctx.fillStyle = rng.chance(0.5) ? SAND_B : '#f0cd96';
    ctx.globalAlpha = rng.range(0.12, 0.3);
    ctx.fillRect(x, y, rng.range(2, 6), rng.range(2, 6));
  }
  ctx.globalAlpha = 1;

  // Sea along the east edge, with a wavy shoreline and foam lines.
  const sea = ctx.createLinearGradient(WORLD_W - 420, 0, WORLD_W, 0);
  sea.addColorStop(0, SEA_A);
  sea.addColorStop(1, SEA_B);
  ctx.fillStyle = sea;
  ctx.beginPath();
  ctx.moveTo(WORLD_W, 0);
  ctx.lineTo(WORLD_W - 330, 0);
  for (let y = 0; y <= WORLD_H; y += 40) {
    ctx.lineTo(WORLD_W - 330 + Math.sin(y / 160) * 55, y);
  }
  ctx.lineTo(WORLD_W, WORLD_H);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 3;
  for (let k = 0; k < 4; k++) {
    ctx.beginPath();
    for (let y = 0; y <= WORLD_H; y += 40) {
      const x = WORLD_W - 330 + Math.sin(y / 160) * 55 + k * 26;
      if (y === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.globalAlpha = 0.5 - k * 0.1;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Sunset glow strip along the west edge (the sun sets over the sand).
  const glow = ctx.createLinearGradient(0, 0, 260, 0);
  glow.addColorStop(0, 'rgba(255,140,66,0.35)');
  glow.addColorStop(1, 'rgba(255,140,66,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 260, WORLD_H);

  const pts = track.points;
  const path = (ctx2) => {
    ctx2.beginPath();
    ctx2.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx2.lineTo(pts[i].x, pts[i].y);
    ctx2.closePath();
  };

  // Asphalt.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  path(ctx);
  ctx.strokeStyle = ASPHALT_EDGE;
  ctx.lineWidth = track.halfWidth * 2 + 14;
  ctx.stroke();
  path(ctx);
  ctx.strokeStyle = ASPHALT;
  ctx.lineWidth = track.halfWidth * 2;
  ctx.stroke();

  // Centre dashes.
  ctx.setLineDash([26, 34]);
  path(ctx);
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.setLineDash([]);

  // Edge lines.
  for (const side of [-1, 1]) {
    ctx.beginPath();
    for (let i = 0; i <= pts.length; i++) {
      const p = pts[i % pts.length];
      const x = p.x + p.nx * side * (track.halfWidth - 4);
      const y = p.y + p.ny * side * (track.halfWidth - 4);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  // Red/white kerbs where the road turns hard.
  for (let i = 0; i < pts.length; i += 2) {
    const p = pts[i];
    if (Math.abs(p.curvature) < 0.13) continue;
    const seg = Math.floor(i / 2) % 2 === 0;
    for (const side of [-1, 1]) {
      ctx.fillStyle = seg ? '#e74c3c' : '#fdfefe';
      const cx = p.x + p.nx * side * (track.halfWidth + 2);
      const cy = p.y + p.ny * side * (track.halfWidth + 2);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(Math.atan2(p.ty, p.tx));
      ctx.fillRect(-7, -8, 14, 16);
      ctx.restore();
    }
  }

  // Start / finish checker line.
  const s = pts[0];
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(Math.atan2(s.ty, s.tx));
  const rows = 2;
  const cols = 8;
  const cell = (track.halfWidth * 2) / cols;
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      ctx.fillStyle = (r + col) % 2 === 0 ? '#111111' : '#ffffff';
      ctx.fillRect(-9 + r * 9, -track.halfWidth + col * cell, 9, cell);
    }
  }
  ctx.restore();

  // "SENJA DRIFT" painted on the start straight.
  const paint = pts[6];
  ctx.save();
  ctx.translate(paint.x, paint.y);
  ctx.rotate(Math.atan2(paint.ty, paint.tx));
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = 'bold 44px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('SENJA DRIFT', 0, 0);
  ctx.restore();

  // Palm trees and beach umbrellas, kept clear of the road.
  const clearOfTrack = (x, y) => {
    for (let i = 0; i < pts.length; i += 6) {
      if (Math.hypot(pts[i].x - x, pts[i].y - y) < track.halfWidth + 70) return false;
    }
    return x < WORLD_W - 380; // not in the sea
  };
  for (let i = 0; i < 90; i++) {
    const x = rng.range(60, WORLD_W - 420);
    const y = rng.range(60, WORLD_H - 60);
    if (!clearOfTrack(x, y)) continue;
    drawPalm(ctx, x, y, rng);
  }
  for (let i = 0; i < 8; i++) {
    const x = rng.range(WORLD_W - 320, WORLD_W - 90);
    const y = rng.range(80, WORLD_H - 80);
    drawUmbrella(ctx, x, y, rng);
  }
  // Tyre stacks guarding the hairpin.
  const hair = pts[Math.floor(pts.length * 0.82)];
  for (let k = -2; k <= 2; k++) {
    drawTyres(ctx, hair.x + hair.nx * (track.halfWidth + 46) + hair.tx * k * 46, hair.y + hair.ny * (track.halfWidth + 46) + hair.ty * k * 46);
  }
  return c;
}

function drawPalm(ctx, x, y, rng) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rng.range(0, Math.PI * 2));
  ctx.strokeStyle = '#8a5a2b';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(6, -14, 2, -26);
  ctx.stroke();
  ctx.fillStyle = '#2e9e5b';
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    ctx.save();
    ctx.translate(2, -26);
    ctx.rotate(a);
    ctx.beginPath();
    ctx.ellipse(14, 0, 16, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = '#7a4a22';
  ctx.beginPath();
  ctx.arc(4, -20, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawUmbrella(ctx, x, y, rng) {
  const colors = ['#ff5e78', '#ffd166', '#4ecdc4'];
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = rng.pick(colors);
  ctx.beginPath();
  ctx.arc(0, 0, 22, Math.PI, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#8a5a2b';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 12);
  ctx.stroke();
  ctx.restore();
}

function drawTyres(ctx, x, y) {
  ctx.save();
  ctx.translate(x, y);
  for (const [dx, dy] of [[-9, -9], [9, -9], [0, 8]]) {
    ctx.fillStyle = '#22242c';
    ctx.beginPath();
    ctx.arc(dx, dy, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3a3d4a';
    ctx.beginPath();
    ctx.arc(dx, dy, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ---- cars -----------------------------------------------------------------

export function drawCar(ctx, car) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  // Boost glow.
  if (car.boosting) {
    ctx.fillStyle = 'rgba(255,180,60,0.35)';
    ctx.beginPath();
    ctx.ellipse(-CAR_LENGTH / 2 - 6, 0, 16, 12, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  roundRect(ctx, -CAR_LENGTH / 2 + 2, -CAR_WIDTH / 2 + 3, CAR_LENGTH, CAR_WIDTH, 6);
  ctx.fill();
  // Wheels (front pair steers visually when drifting).
  ctx.fillStyle = '#15161c';
  const steer = car.drifting ? 0.35 : 0;
  for (const [wx, wy, ws] of [
    [CAR_LENGTH / 2 - 8, -CAR_WIDTH / 2 - 2, steer],
    [CAR_LENGTH / 2 - 8, CAR_WIDTH / 2 - 2, steer],
    [-CAR_LENGTH / 2 + 7, -CAR_WIDTH / 2 - 2, 0],
    [-CAR_LENGTH / 2 + 7, CAR_WIDTH / 2 - 2, 0],
  ]) {
    ctx.save();
    ctx.translate(wx, wy);
    ctx.rotate(ws);
    ctx.fillRect(-6, -3, 12, 6);
    ctx.restore();
  }
  // Body.
  ctx.fillStyle = car.color;
  roundRect(ctx, -CAR_LENGTH / 2, -CAR_WIDTH / 2, CAR_LENGTH, CAR_WIDTH, 6);
  ctx.fill();
  // Nose stripe + roof + windshield + spoiler.
  ctx.fillStyle = car.accent;
  ctx.fillRect(CAR_LENGTH / 2 - 8, -CAR_WIDTH / 2 + 3, 4, CAR_WIDTH - 6);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  roundRect(ctx, -6, -CAR_WIDTH / 2 + 3, 14, CAR_WIDTH - 6, 3);
  ctx.fill();
  ctx.fillStyle = '#1c2733';
  ctx.fillRect(4, -CAR_WIDTH / 2 + 4, 7, CAR_WIDTH - 8);
  ctx.fillStyle = car.accent;
  ctx.fillRect(-CAR_LENGTH / 2 - 2, -CAR_WIDTH / 2 - 1, 4, CAR_WIDTH + 2);
  // Number.
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(car.number), -1, 0.5);
  ctx.restore();

  // Wall-hit sparks.
  if (car.spark > 0) {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.fillStyle = '#ffd94d';
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + car.spark;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 22, Math.sin(a) * 22, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  // Player marker.
  if (car.isPlayer) {
    ctx.save();
    ctx.translate(car.x, car.y - 26);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, 8);
    ctx.lineTo(-7, -4);
    ctx.lineTo(7, -4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

// ---- frame ----------------------------------------------------------------

export function drawFrame(ctx, game) {
  const W = 1280;
  const H = 720;
  const cam = game.camera;
  ctx.save();
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#1a1210';
  ctx.fillRect(0, 0, W, H);
  ctx.translate(W / 2, H / 2);
  ctx.scale(cam.zoom, cam.zoom);
  const shakeX = game.player && game.player.shake > 0 ? (game.rngVisual.next() - 0.5) * game.player.shake : 0;
  const shakeY = game.player && game.player.shake > 0 ? (game.rngVisual.next() - 0.5) * game.player.shake : 0;
  ctx.translate(-cam.x + shakeX, -cam.y + shakeY);
  ctx.drawImage(game.worldLayer, 0, 0);

  // Skid marks.
  ctx.lineCap = 'round';
  for (const m of game.skids) {
    ctx.strokeStyle = `rgba(20,20,24,${0.5 * (m.life / m.maxLife)})`;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(m.x1, m.y1);
    ctx.lineTo(m.x2, m.y2);
    ctx.stroke();
  }
  // Particles (dust, sparks, confetti).
  for (const p of game.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Cars, rivals first so the player draws on top.
  const cars = [...game.cars].sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0));
  for (const car of cars) drawCar(ctx, car);

  // Speed lines while boosting.
  if (game.player && game.player.boosting && game.player.speed > 380) {
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    for (let k = 0; k < 10; k++) {
      const a = game.rngVisual.next() * Math.PI * 2;
      const r = 130 + game.rngVisual.next() * 160;
      const x = game.player.x + Math.cos(a) * r;
      const y = game.player.y + Math.sin(a) * r;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(game.player.angle) * 46, y + Math.sin(game.player.angle) * 46);
      ctx.stroke();
    }
  }
  ctx.restore();

  drawHud(ctx, game);
}

// ---- HUD ------------------------------------------------------------------

function fmtTime(t) {
  if (t === null || t === undefined || Number.isNaN(t) || t < 0) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

function drawHud(ctx, game) {
  const W = 1280;
  const H = 720;
  const p = game.player;
  ctx.textBaseline = 'alphabetic';

  // Top-left: lap counter.
  ctx.fillStyle = 'rgba(12,10,16,0.62)';
  roundRect(ctx, 16, 14, 250, 86, 12);
  ctx.fill();
  ctx.fillStyle = '#ffd166';
  ctx.font = '900 34px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`LAP ${Math.min(p.lap, 3)}/3`, 32, 52);
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 15px sans-serif';
  const lapShown = game.state === 'finished' ? p.lastLap : p.lapTime;
  ctx.fillText(`Lap ${fmtTime(lapShown)}`, 32, 76);
  ctx.fillStyle = '#ffb703';
  ctx.fillText(`Best ${p.bestLap ? fmtTime(p.bestLap) : '--:--.---'}`, 150, 76);

  // Top-centre: race timer.
  ctx.fillStyle = 'rgba(12,10,16,0.62)';
  roundRect(ctx, W / 2 - 90, 14, 180, 46, 12);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 26px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(fmtTime(game.raceTime), W / 2, 47);

  // Top-right: position + minimap.
  ctx.fillStyle = 'rgba(12,10,16,0.62)';
  roundRect(ctx, W - 266, 14, 250, 86, 12);
  ctx.fill();
  ctx.fillStyle = '#4ecdc4';
  ctx.font = '900 34px sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`POS ${p.position}/6`, W - 32, 52);
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 15px sans-serif';
  ctx.fillText(game.state === 'finished' ? 'RACE OVER' : game.state === 'menu' ? 'SENJA DRIFT' : 'PANTAI SENJA CIRCUIT', W - 32, 76);
  drawMinimap(ctx, game, W - 266, 110, 250, 148);

  // Bottom-right: speed + boost.
  ctx.fillStyle = 'rgba(12,10,16,0.62)';
  roundRect(ctx, W - 266, H - 108, 250, 92, 12);
  ctx.fill();
  const kmh = Math.round(Math.abs(p.speed) * 0.55);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 44px sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(String(kmh), W - 78, H - 48);
  ctx.font = '600 15px sans-serif';
  ctx.fillStyle = '#ffd166';
  ctx.fillText('km/h', W - 32, H - 48);
  // Boost bar.
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 11px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('BOOST', W - 250, H - 44);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  roundRect(ctx, W - 250, H - 36, 218, 12, 6);
  ctx.fill();
  ctx.fillStyle = p.boosting ? '#ff9f1c' : '#4ecdc4';
  const bw = 218 * (p.boost / 100);
  if (bw > 2) {
    roundRect(ctx, W - 250, H - 36, bw, 12, 6);
    ctx.fill();
  }

  // Bottom-left: standings.
  ctx.fillStyle = 'rgba(12,10,16,0.55)';
  roundRect(ctx, 16, H - 172, 210, 156, 12);
  ctx.fill();
  ctx.font = '700 13px sans-serif';
  ctx.textAlign = 'left';
  const ordered = [...game.cars].sort((a, b) => b.totalProgress - a.totalProgress);
  ordered.forEach((car, i) => {
    const y = H - 148 + i * 23;
    ctx.fillStyle = car.isPlayer ? '#ffd166' : '#ffffff';
    ctx.fillText(`${i + 1}. ${car.name}`, 30, y);
    ctx.fillStyle = car.color;
    ctx.fillRect(196, y - 10, 14, 10);
  });

  // Countdown / banners.
  if (game.state === 'countdown') {
    ctx.fillStyle = 'rgba(12,10,16,0.35)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 150px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(game.countdownText, W / 2, H / 2 + 50);
    ctx.font = '700 28px sans-serif';
    ctx.fillStyle = '#ffd166';
    ctx.fillText('GET READY — PANTAI SENJA CIRCUIT', W / 2, H / 2 + 110);
  } else if (game.state === 'go') {
    ctx.fillStyle = '#4ecdc4';
    ctx.font = '900 130px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('GO!', W / 2, H / 2 + 45);
  } else if (game.state === 'menu') {
    ctx.fillStyle = 'rgba(12,10,16,0.55)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#ffd166';
    ctx.font = '900 84px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SENJA DRIFT', W / 2, H / 2 - 60);
    ctx.fillStyle = '#ffffff';
    ctx.font = '600 26px sans-serif';
    ctx.fillText('Top-down drift racing on a beach circuit at sunset', W / 2, H / 2 - 10);
    ctx.font = '700 24px sans-serif';
    ctx.fillStyle = '#4ecdc4';
    ctx.fillText('Press ENTER or click to race  •  3 laps  •  6 cars', W / 2, H / 2 + 44);
    ctx.fillStyle = '#ffffff';
    ctx.font = '500 18px sans-serif';
    ctx.fillText('↑ / W accelerate    ↓ / S brake    ← → steer    SPACE drift    SHIFT boost', W / 2, H / 2 + 84);
    ctx.fillText('Drift corners to charge boost — first across the line after 3 laps wins', W / 2, H / 2 + 112);
  } else if (game.state === 'finished') {
    ctx.fillStyle = 'rgba(12,10,16,0.6)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = p.position === 1 ? '#ffd166' : '#ffffff';
    ctx.font = '900 72px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(p.position === 1 ? 'YOU WIN!' : `FINISH — P${p.position}`, W / 2, 170);
    ctx.fillStyle = '#ffffff';
    ctx.font = '600 24px sans-serif';
    ctx.fillText(`Total ${fmtTime(p.finishTime)}   •   Best lap ${fmtTime(p.bestLap)}`, W / 2, 214);
    ctx.font = '600 20px sans-serif';
    ordered.forEach((car, i) => {
      const y = 268 + i * 34;
      ctx.fillStyle = car.isPlayer ? '#ffd166' : '#ffffff';
      ctx.fillText(`${i + 1}.  ${car.name}  ${car.finished ? fmtTime(car.finishTime) : '—'}`, W / 2, y);
    });
    ctx.fillStyle = '#4ecdc4';
    ctx.font = '700 22px sans-serif';
    ctx.fillText('Press R to race again', W / 2, 268 + 6 * 34 + 20);
  }

  // Final-lap flash.
  if (game.state === 'race' && p.lap === 3 && game.raceTime - p.lapStartTime < 2.5) {
    ctx.fillStyle = '#ffd166';
    ctx.font = '900 56px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('FINAL LAP', W / 2, 150);
  }
}

function drawMinimap(ctx, game, x, y, w, h) {
  ctx.fillStyle = 'rgba(12,10,16,0.62)';
  roundRect(ctx, x, y, w, h, 12);
  ctx.fill();
  const pts = game.track.points;
  const pad = 14;
  const sx = (w - pad * 2) / 2600;
  const sy = (h - pad * 2) / 1700;
  const s = Math.min(sx, sy);
  const ox = x + pad + ((w - pad * 2) - 2600 * s) / 2;
  const oy = y + pad + ((h - pad * 2) - 1700 * s) / 2;
  ctx.strokeStyle = '#8a8f9e';
  ctx.lineWidth = 7;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i <= pts.length; i++) {
    const p = pts[i % pts.length];
    const px = ox + p.x * s;
    const py = oy + p.y * s;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.stroke();
  // Start line tick.
  const sp = pts[0];
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(ox + sp.x * s - 5, oy + sp.y * s);
  ctx.lineTo(ox + sp.x * s + 5, oy + sp.y * s);
  ctx.stroke();
  // Cars.
  for (const car of game.cars) {
    ctx.fillStyle = car.isPlayer ? '#ffffff' : car.color;
    ctx.beginPath();
    ctx.arc(ox + car.x * s, oy + car.y * s, car.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
    if (car.isPlayer) {
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
}
