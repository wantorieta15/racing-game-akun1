// input.js — keyboard + mouse input for Senja Drift.
// Tracks held keys and turns them into a single input frame each step.
// No input is sampled inside the simulation: main.js reads one frame per
// fixed step, so replays stay deterministic.

const KEYMAP = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  Space: 'drift',
  ShiftLeft: 'boost',
  ShiftRight: 'boost',
};

export function makeInput() {
  const held = new Set();
  const pressed = new Set(); // edge-triggered keys, consumed once per step
  const state = {
    held,
    pressed,
    attach() {
      window.addEventListener('keydown', (e) => {
        if (KEYMAP[e.code] || e.code === 'Enter' || e.code === 'KeyR' || e.code === 'KeyP' || e.code === 'KeyM') {
          e.preventDefault();
        }
        if (!e.repeat) {
          held.add(e.code);
          pressed.add(e.code);
        }
      });
      window.addEventListener('keyup', (e) => held.delete(e.code));
      window.addEventListener('blur', () => held.clear());
      window.addEventListener('mousedown', () => pressed.add('MouseClick'));
    },
    // The driving frame for this fixed step.
    frame() {
      const f = { up: false, down: false, left: false, right: false, drift: false, boost: false };
      for (const code of held) {
        const name = KEYMAP[code];
        if (name) f[name] = true;
      }
      return f;
    },
    // True once when the key went down since the last consume.
    consume(code) {
      if (pressed.has(code)) {
        pressed.delete(code);
        return true;
      }
      return false;
    },
    clearPressed() {
      pressed.clear();
    },
  };
  return state;
}
