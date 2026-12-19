// Pilot input: keyboard for throttle/rudder/systems, arrow keys or mouse
// position for pitch and roll. Edge-triggered keys (gear, flaps, camera...)
// are queued as actions the main loop drains once per frame.
import { clamp } from './math.js';

export class PilotInput {
  constructor(canvas) {
    this.keys = new Set();
    this.actions = [];
    this.mouse = { x: 0, y: 0, active: false, down: false };
    this.enabled = true;

    window.addEventListener('keydown', (event) => {
      if (event.repeat) return;
      const key = event.key.toLowerCase();
      this.keys.add(key);
      const action = {
        f: 'flaps', g: 'gear', c: 'camera', m: 'mute', p: 'pause',
        escape: 'pause', r: 'restart', ' ': 'drop', enter: 'confirm',
      }[key];
      if (action) this.actions.push(action);
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) {
        event.preventDefault();
      }
    });
    window.addEventListener('keyup', (event) => this.keys.delete(event.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());

    canvas.addEventListener('mousemove', (event) => {
      this.mouse.x = clamp((event.clientX / window.innerWidth) * 2 - 1, -1, 1);
      this.mouse.y = clamp((event.clientY / window.innerHeight) * 2 - 1, -1, 1);
      this.mouse.active = true;
    });
    canvas.addEventListener('mousedown', () => { this.mouse.down = true; });
    window.addEventListener('mouseup', () => { this.mouse.down = false; });
    canvas.addEventListener('mouseleave', () => { this.mouse.active = false; });
  }

  drainActions() {
    const drained = this.actions;
    this.actions = [];
    return drained;
  }

  // Continuous control axes in [-1, 1]; mouse only steers while held down or
  // after the pilot has deliberately moved it away from centre.
  readControls() {
    if (!this.enabled) {
      return { pitch: 0, roll: 0, rudder: 0, throttleDelta: 0, brake: false };
    }
    const has = (...keys) => keys.some((key) => this.keys.has(key));
    let pitch = (has('arrowdown') ? 1 : 0) - (has('arrowup') ? 1 : 0); // pull = climb
    let roll = (has('arrowright') ? 1 : 0) - (has('arrowleft') ? 1 : 0);
    if (this.mouse.active && this.mouse.down) {
      pitch += clamp(-this.mouse.y * 1.35, -1, 1);
      roll += clamp(this.mouse.x * 1.5, -1, 1);
    }
    return {
      pitch: clamp(pitch, -1, 1),
      roll: clamp(roll, -1, 1),
      rudder: (has('d') ? 1 : 0) - (has('a') ? 1 : 0),
      throttleDelta: (has('w', 'shift') ? 1 : 0) - (has('s', 'control') ? 1 : 0),
      brake: has('b'),
    };
  }
}
