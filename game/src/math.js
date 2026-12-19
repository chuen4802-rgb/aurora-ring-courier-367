// Small vector / matrix toolkit for the hand-written WebGL renderer.
// Matrices are column-major Float32Array(16), matching WebGL uniform layout.

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const degToRad = (d) => (d * Math.PI) / 180;
export const radToDeg = (r) => (r * 180) / Math.PI;
export const wrapAngle = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};
export const headingDegrees = (yaw) => ((radToDeg(yaw) % 360) + 360) % 360;

// Deterministic PRNG so terrain, town and clouds are identical every flight
// (and every screenshot) for a given seed.
export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export const vec3 = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ],
  length: (a) => Math.hypot(a[0], a[1], a[2]),
  normalize: (a) => {
    const len = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / len, a[1] / len, a[2] / len];
  },
  lerp: (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)],
  distance: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
};

export function identityMatrix() {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}

export function multiplyMatrices(a, b) {
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[k * 4 + row] * b[col * 4 + k];
      out[col * 4 + row] = sum;
    }
  }
  return out;
}

export function perspectiveMatrix(fovY, aspect, near, far) {
  const f = 1 / Math.tan(fovY / 2);
  const out = new Float32Array(16);
  out[0] = f / aspect; out[5] = f;
  out[10] = (far + near) / (near - far); out[11] = -1;
  out[14] = (2 * far * near) / (near - far);
  return out;
}

export function lookAtMatrix(eye, target, up) {
  const forward = vec3.normalize(vec3.sub(eye, target)); // camera looks down -Z
  const right = vec3.normalize(vec3.cross(up, forward));
  const trueUp = vec3.cross(forward, right);
  const out = identityMatrix();
  out[0] = right[0]; out[4] = right[1]; out[8] = right[2];
  out[1] = trueUp[0]; out[5] = trueUp[1]; out[9] = trueUp[2];
  out[2] = forward[0]; out[6] = forward[1]; out[10] = forward[2];
  out[12] = -vec3.dot(right, eye);
  out[13] = -vec3.dot(trueUp, eye);
  out[14] = -vec3.dot(forward, eye);
  return out;
}

// Aircraft orientation: yaw around Y, then pitch around X, then roll around Z.
// Heading 0 faces -Z (north, toward the mountains and the far end of the runway).
export function orientationMatrix(yaw, pitch, roll) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const yawM = new Float32Array([cy, 0, -sy, 0, 0, 1, 0, 0, sy, 0, cy, 0, 0, 0, 0, 1]);
  const pitchM = new Float32Array([1, 0, 0, 0, 0, cp, sp, 0, 0, -sp, cp, 0, 0, 0, 0, 1]);
  const rollM = new Float32Array([cr, sr, 0, 0, -sr, cr, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  return multiplyMatrices(multiplyMatrices(yawM, pitchM), rollM);
}

export function composeMatrix(position, yaw, pitch, roll, scale = 1) {
  const m = orientationMatrix(yaw, pitch, roll);
  m[0] *= scale; m[1] *= scale; m[2] *= scale;
  m[4] *= scale; m[5] *= scale; m[6] *= scale;
  m[8] *= scale; m[9] *= scale; m[10] *= scale;
  m[12] = position[0]; m[13] = position[1]; m[14] = position[2];
  return m;
}

export function transformPoint(m, p) {
  return [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
  ];
}

// Forward / right / up basis vectors for a yaw-pitch-roll attitude.
export function attitudeBasis(yaw, pitch, roll) {
  const m = orientationMatrix(yaw, pitch, roll);
  return {
    right: [m[0], m[1], m[2]],
    up: [m[4], m[5], m[6]],
    back: [m[8], m[9], m[10]],
    forward: [-m[8], -m[9], -m[10]],
  };
}

// Project a world point to screen pixels; returns null when behind the camera.
export function projectToScreen(point, viewProjection, width, height) {
  const x = point[0], y = point[1], z = point[2];
  const clipX = viewProjection[0] * x + viewProjection[4] * y + viewProjection[8] * z + viewProjection[12];
  const clipY = viewProjection[1] * x + viewProjection[5] * y + viewProjection[9] * z + viewProjection[13];
  const clipW = viewProjection[3] * x + viewProjection[7] * y + viewProjection[11] * z + viewProjection[15];
  if (clipW <= 0.1) return null;
  return {
    x: ((clipX / clipW) * 0.5 + 0.5) * width,
    y: (0.5 - (clipY / clipW) * 0.5) * height,
    depth: clipW,
  };
}

export function formatClock(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
