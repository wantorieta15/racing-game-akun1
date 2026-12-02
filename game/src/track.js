// track.js — the Senja Drift circuit: a closed loop shaped like a breaking
// wave, with a tight hairpin on the west side and an S-curve across the top.
// The centreline is a Catmull-Rom spline through hand-placed control points;
// everything else (checkpoints, kerbs, start line, AI racing line) derives
// from the sampled points, so the track has one source of truth.

export const WORLD_W = 2600;
export const WORLD_H = 1700;
export const HALF_WIDTH = 58;
export const TOTAL_LAPS = 3;

// Control points, clockwise, in world pixels. Start/finish sits on the
// long bottom straight, between the last point and the first.
const CONTROL = [
  [420, 1180],
  [760, 1300],
  [1180, 1330],
  [1560, 1260],
  [1900, 1120],
  [2120, 880],
  [2080, 620],
  [1820, 480],
  [1560, 620],
  [1380, 420],
  [1060, 380],
  [720, 420],
  [480, 560],
  [360, 800],
  [340, 1020],
];

const SAMPLES_PER_SEGMENT = 24;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export function buildTrack() {
  const n = CONTROL.length;
  const raw = [];
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n];
    const p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n];
    const p3 = CONTROL[(i + 2) % n];
    for (let s = 0; s < SAMPLES_PER_SEGMENT; s++) {
      raw.push(catmullRom(p0, p1, p2, p3, s / SAMPLES_PER_SEGMENT));
    }
  }
  // Resample to even spacing so "distance along track" is uniform.
  const count = raw.length;
  const cum = [0];
  for (let i = 1; i <= count; i++) {
    const a = raw[i - 1];
    const b = raw[i % count];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const totalLength = cum[count];
  const step = totalLength / count;
  const points = [];
  let seg = 0;
  for (let i = 0; i < count; i++) {
    const target = i * step;
    while (seg < count - 1 && cum[seg + 1] < target) seg++;
    const a = raw[seg];
    const b = raw[(seg + 1) % count];
    const segLen = cum[seg + 1] - cum[seg] || 1;
    const f = (target - cum[seg]) / segLen;
    const x = a[0] + (b[0] - a[0]) * f;
    const y = a[1] + (b[1] - a[1]) * f;
    const na = raw[(seg + 1) % count];
    const nb = raw[(seg + 2) % count];
    let tx = nb[0] - a[0];
    let ty = nb[1] - a[1];
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl;
    ty /= tl;
    points.push({ x, y, tx, ty, nx: -ty, ny: tx, dist: target });
  }
  // Curvature per point: how sharply the road turns here (0 = straight).
  // Used for kerb placement, AI braking and the minimap's corner glow.
  for (let i = 0; i < count; i++) {
    const prev = points[(i - 4 + count) % count];
    const next = points[(i + 4) % count];
    const a1 = Math.atan2(points[i].ty, points[i].tx);
    const a0 = Math.atan2(prev.ty, prev.tx);
    const a2 = Math.atan2(next.ty, next.tx);
    let d = a2 - a0;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    points[i].curvature = d;
    void a1;
  }
  const start = points[0];
  return {
    points,
    count,
    length: totalLength,
    halfWidth: HALF_WIDTH,
    startX: start.x,
    startY: start.y,
    startAngle: Math.atan2(start.ty, start.tx),
    // 8 checkpoints, evenly spaced; a lap only counts once all are passed.
    checkpointCount: 8,
  };
}

// Nearest centreline sample to (x, y). The hint index (last known) keeps the
// search local; a full scan is the fallback when the hint is stale.
export function nearestPoint(track, x, y, hint) {
  const pts = track.points;
  const n = track.count;
  let best = -1;
  let bestD = Infinity;
  const scan = (from, to) => {
    for (let k = from; k < to; k++) {
      const i = ((k % n) + n) % n;
      const dx = pts[i].x - x;
      const dy = pts[i].y - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
  };
  if (hint >= 0) {
    scan(hint - 24, hint + 25);
    // If the closest point is at the window edge the hint was wrong; rescan.
    if (best === ((hint - 24) % n + n) % n || best === ((hint + 24) % n + n) % n) {
      bestD = Infinity;
      scan(0, n);
    }
  } else {
    scan(0, n);
  }
  const p = pts[best];
  const dx = x - p.x;
  const dy = y - p.y;
  const lateral = dx * p.nx + dy * p.ny;
  const along = dx * p.tx + dy * p.ty;
  return { index: best, dist: Math.sqrt(bestD), lateral, along, point: p };
}

// Centreline point a given distance ahead of sample `index`.
export function pointAhead(track, index, distance) {
  const step = track.length / track.count;
  const steps = Math.round(distance / step);
  return track.points[((index + steps) % track.count + track.count) % track.count];
}

// Grid slot for starting position `slot` (0 = pole). Two columns, staggered.
export function gridSlot(track, slot) {
  const step = track.length / track.count;
  const back = 26 + Math.floor(slot / 2) * 52;
  const idx = ((-Math.round(back / step)) % track.count + track.count) % track.count;
  const p = track.points[idx];
  const side = slot % 2 === 0 ? -1 : 1;
  const off = side * HALF_WIDTH * 0.42;
  return {
    x: p.x + p.nx * off,
    y: p.y + p.ny * off,
    angle: Math.atan2(p.ty, p.tx),
    index: idx,
  };
}
