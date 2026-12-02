// car.js — arcade car physics for Senja Drift.
// A car has a heading, a forward speed and a sideways slide velocity.
// Steering turns the heading; grip pulls the slide back to zero. Holding
// the handbrake cuts grip, so the car slides, paints skid marks and charges
// the boost meter. Boost spends the meter for extra speed.

import { nearestPoint } from './track.js';

export const CAR_LENGTH = 34;
export const CAR_WIDTH = 18;

export const ENGINE_ACCEL = 460;
export const BRAKE_ACCEL = 620;
export const REVERSE_ACCEL = 260;
export const MAX_SPEED = 540;
export const MAX_REVERSE = 150;
export const DRAG = 0.35;
export const SAND_DRAG = 2.6;

export function makeCar(opts) {
  return {
    name: opts.name,
    color: opts.color,
    accent: opts.accent,
    number: opts.number,
    isPlayer: !!opts.isPlayer,
    x: opts.x,
    y: opts.y,
    angle: opts.angle,
    speed: 0,
    slide: 0, // sideways velocity (px/s), the drift you can feel
    boost: opts.isPlayer ? 35 : 0, // boost meter 0..100
    boosting: false,
    drifting: false,
    offTrack: false,
    spark: 0, // frames of wall-spark left to draw
    shake: 0, // camera shake impulse from a wall hit
    trackIndex: opts.index || 0,
    lap: 1,
    checkpoints: 0, // bitmask of the 8 checkpoints passed this lap
    totalProgress: 0, // lap * track length + distance along track
    lapStartTime: 0,
    lapTime: 0,
    lastLap: 0,
    bestLap: 0,
    finished: false,
    finishTime: 0,
    position: opts.position || 6,
    skill: opts.skill || 1,
    laneOffset: opts.laneOffset || 0,
  };
}

// One fixed 1/60s step. `input` is {up, down, left, right, drift, boost}.
// `events` collects visual/audio cues for this step: skid, spark, dust.
export function stepCar(car, input, dt, track, events) {
  const prevX = car.x;
  const prevY = car.y;
  const prevAngle = car.angle;

  // --- longitudinal ---
  let accel = 0;
  if (input.up) accel += ENGINE_ACCEL * car.skill;
  if (input.down) {
    accel += car.speed > 20 ? -BRAKE_ACCEL : -REVERSE_ACCEL;
  }
  if (car.boosting && car.boost > 0) accel += 340;
  car.speed += accel * dt;
  car.speed -= car.speed * DRAG * dt;
  if (!input.up && car.speed > 0) car.speed -= 90 * dt; // coast-down
  if (car.speed > MAX_SPEED * car.skill) car.speed = MAX_SPEED * car.skill;
  if (car.boosting && car.boost > 0 && car.speed > MAX_SPEED * car.skill) {
    car.speed = Math.min(car.speed, MAX_SPEED * car.skill + 170);
  }
  if (car.speed < -MAX_REVERSE) car.speed = -MAX_REVERSE;
  if (!input.up && !input.down && Math.abs(car.speed) < 8) car.speed = 0;

  // --- steering ---
  const speedFactor = Math.min(1, Math.abs(car.speed) / 180);
  const steerInput = (input.left ? -1 : 0) + (input.right ? 1 : 0);
  const reversing = car.speed < -5 ? -1 : 1;
  const gripNow = car.drifting ? 0.32 : 1;
  const turnRate = steerInput * (2.55 + (car.drifting ? 1.15 : 0)) * speedFactor * reversing * gripNow;
  car.angle += turnRate * dt;

  // --- drift state ---
  const wantDrift = !!input.drift && Math.abs(car.speed) > 150 && steerInput !== 0;
  car.drifting = wantDrift;
  if (car.drifting) {
    car.slide += steerInput * 260 * dt;
    car.boost = Math.min(100, car.boost + 26 * dt);
    if (Math.abs(car.speed) > 200) {
      events.push({ type: 'skid', x: car.x, y: car.y, angle: car.angle });
    }
  } else {
    car.boost = Math.max(0, car.boost - 1.5 * dt);
  }

  // --- boost ---
  car.boosting = !!input.boost && car.boost > 1 && car.speed > 60;
  if (car.boosting) {
    car.boost = Math.max(0, car.boost - 42 * dt);
    if (car.speed > 420) events.push({ type: 'speedline', x: car.x, y: car.y, angle: car.angle });
  }

  // --- integrate: heading + slide ---
  const slideDecay = car.drifting ? 0.55 : 4.2;
  car.slide -= car.slide * slideDecay * dt;
  const vx = Math.cos(car.angle) * car.speed - Math.sin(car.angle) * car.slide;
  const vy = Math.sin(car.angle) * car.speed + Math.cos(car.angle) * car.slide;
  car.x += vx * dt;
  car.y += vy * dt;

  // --- track limits: sand slows, the wall bites ---
  const near = nearestPoint(track, car.x, car.y, car.trackIndex);
  car.trackIndex = near.index;
  const absLat = Math.abs(near.lateral);
  car.offTrack = absLat > track.halfWidth;
  if (car.offTrack) {
    car.speed -= car.speed * SAND_DRAG * dt;
    if (Math.abs(car.speed) > 120 && events) {
      events.push({ type: 'dust', x: car.x, y: car.y, angle: car.angle });
    }
  }
  const wallAt = track.halfWidth + 30;
  if (absLat > wallAt) {
    // Push the car back inside the wall and bleed speed off.
    const over = absLat - wallAt;
    const sign = near.lateral > 0 ? 1 : -1;
    car.x -= near.point.nx * sign * over;
    car.y -= near.point.ny * sign * over;
    if (Math.abs(car.speed) > 90) {
      car.speed *= 0.55;
      car.slide *= 0.4;
      car.spark = 14;
      car.shake = 9;
      events.push({ type: 'spark', x: car.x, y: car.y, angle: car.angle });
    }
  }
  if (car.spark > 0) car.spark -= 1;
  if (car.shake > 0) car.shake = Math.max(0, car.shake - 0.6);

  return { moved: Math.hypot(car.x - prevX, car.y - prevY), turned: car.angle - prevAngle };
}

// Checkpoint + lap bookkeeping. Call after stepCar, once per car per step.
// `now` is race time in seconds; returns 'lap' | 'finish' | null.
export function updateLap(car, track, now) {
  const pts = track.points;
  const per = track.checkpointCount;
  const cp = Math.floor((car.trackIndex / track.count) * per) % per;
  const bit = 1 << cp;
  car.checkpoints |= bit;
  const all = (1 << per) - 1;
  // Crossed the start line (index wraps from the end of the lap to 0)
  // with every checkpoint collected: a lap counts.
  if (car.trackIndex < 40 && car.prevIndex !== undefined && car.prevIndex > track.count - 40) {
    if ((car.checkpoints & all) === all) {
      car.lapTime = now - car.lapStartTime;
      car.lastLap = car.lapTime;
      if (car.bestLap === 0 || car.lapTime < car.bestLap) car.bestLap = car.lapTime;
      car.lap += 1;
      car.lapStartTime = now;
      car.checkpoints = 1; // start-line checkpoint already passed
      if (car.lap > 3) {
        car.finished = true;
        car.finishTime = now;
        return 'finish';
      }
      return 'lap';
    }
  }
  car.prevIndex = car.trackIndex;
  car.totalProgress = (car.lap - 1) * track.length + car.trackIndex * (track.length / track.count);
  return null;
}
