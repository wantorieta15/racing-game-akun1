// rivals.js — the five AI rivals of Senja Drift.
// Each rival chases a point ahead on the centreline, brakes for corners it
// cannot take flat out, drifts the hairpin, and rubber-bands gently so the
// field stays close for a whole race. Difficulty rises a little every lap.

import { pointAhead } from './track.js';

export const RIVAL_DEFS = [
  { name: 'MIRA', color: '#e74c3c', accent: '#ffd166', number: 7, skill: 0.965, laneOffset: -26 },
  { name: 'BAYU', color: '#2ecc71', accent: '#eafaf1', number: 12, skill: 0.945, laneOffset: 24 },
  { name: 'SARI', color: '#9b59b6', accent: '#f5d0fe', number: 23, skill: 0.93, laneOffset: -14 },
  { name: 'DEWA', color: '#f39c12', accent: '#2c3e50', number: 41, skill: 0.915, laneOffset: 16 },
  { name: 'LALA', color: '#3498db', accent: '#fdfefe', number: 5, skill: 0.90, laneOffset: -6 },
];

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

// How fast this corner allows, from the road's curvature ahead.
function cornerSpeed(track, index, base) {
  let worst = 0;
  for (let s = 0; s < 14; s++) {
    const p = track.points[(index + s * 4) % track.count];
    worst = Math.max(worst, Math.abs(p.curvature));
  }
  // curvature ~0.06 on sweepers, ~0.35 in the hairpin.
  if (worst < 0.08) return base;
  if (worst < 0.16) return base * 0.82;
  if (worst < 0.26) return base * 0.62;
  return base * 0.45;
}

export function aiInput(car, track, player, rng) {
  const look = 90 + Math.abs(car.speed) * 0.42;
  const target = pointAhead(track, car.trackIndex, look);
  const tx = target.x + target.nx * car.laneOffset;
  const ty = target.y + target.ny * car.laneOffset;
  const wantAngle = Math.atan2(ty - car.y, tx - car.x);
  const diff = angleDiff(wantAngle, car.angle);

  // Rubber-band: a rival far behind the player gains a little pace,
  // one far ahead eases off, so the pack never strings out.
  let band = 1;
  if (player && !player.finished) {
    const gap = player.totalProgress - car.totalProgress;
    if (gap > 900) band = 1.045;
    else if (gap > 450) band = 1.02;
    else if (gap < -900) band = 0.965;
    else if (gap < -450) band = 0.985;
  }
  // Later laps: the field gets a touch quicker.
  const lapBoost = 1 + 0.012 * (car.lap - 1);
  const targetSpeed = cornerSpeed(track, car.trackIndex, 540 * car.skill * band * lapBoost);

  const input = { up: false, down: false, left: false, right: false, drift: false, boost: false };
  if (car.speed < targetSpeed) input.up = true;
  else if (car.speed > targetSpeed + 40) input.down = true;

  const steerDead = 0.04;
  if (diff > steerDead) input.right = true;
  else if (diff < -steerDead) input.left = true;

  // Drift the hairpin and the tight S: big steering angle at speed.
  const ahead = pointAhead(track, car.trackIndex, 170);
  if (Math.abs(ahead.curvature) > 0.24 && Math.abs(car.speed) > 230 && Math.abs(diff) > 0.12) {
    input.drift = true;
  }
  // Spend a full boost meter on the long bottom straight.
  if (car.boost > 85 && Math.abs(ahead.curvature) < 0.05 && car.speed > 300) {
    input.boost = true;
  }
  void rng;
  return input;
}
