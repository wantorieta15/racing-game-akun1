# Senja Drift

A top-down drift circuit racer set on a beach at sunset. Six cars, three
laps around the Pantai Senja Circuit — a wave-shaped track with a tight
hairpin and an S-curve across the top — racing for the line as the sun goes
down over the sand.

## Play

Serve `game/` with any static server (or run `node serve.ts`, then open
http://localhost:8080) and press **Enter** or click to race.

- **↑ / W** accelerate, **↓ / S** brake / reverse
- **← → / A D** steer
- **Space** drift (handbrake) — sliding charges the boost meter
- **Shift** boost
- **P** pause, **M** mute, **R** restart

Drift the corners to charge boost, spend it on the long bottom straight,
and stay off the sand: the beach is slow, and the wall bites.

## Shots

`game/index.html?shot=start|play|drift|end&seed=1` stages a deterministic
scene for screenshots: the grid and countdown, lap 2 mid-drift, a full
slide through the hairpin, and the finish after lap 3.

## Build

No build step, no libraries, no network requests. Plain static files:
`game/index.html` plus ES modules under `game/src/`. `main.ts` (Node 22)
copies `game/` and `screenshots/` to `/output` and writes
`/output/dossier.json` for the make.fun entry.

## License

MIT — see [LICENSE](LICENSE).
