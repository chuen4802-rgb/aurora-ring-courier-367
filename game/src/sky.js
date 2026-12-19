// Sky dressing in the same golden-hour palette as the terrain: a gradient
// dome warmed toward the setting sun, pink-lit cloud puffs, a faint aurora
// ribbon in the north (the courier's namesake) and the first stars.
import { GeometryBuilder, rgb, mixColour } from './geometry.js';
import { clamp, makeRng } from './math.js';

const ZENITH = rgb(38, 52, 108);
const MID_SKY = rgb(112, 118, 178);
const HORIZON = rgb(250, 158, 102);
const SUN_GLOW = rgb(255, 196, 110);

function skyColour(direction) {
  const elevation = clamp(direction[1], -0.08, 1);
  let colour = elevation < 0.22
    ? mixColour(HORIZON, MID_SKY, clamp(elevation / 0.22, 0, 1))
    : mixColour(MID_SKY, ZENITH, clamp((elevation - 0.22) / 0.62, 0, 1));
  // Warm the sky around the sun's azimuth so the west glows.
  const sunAzimuth = Math.atan2(-0.62, -0.55);
  const azimuth = Math.atan2(direction[0], direction[2]);
  let delta = Math.abs(azimuth - sunAzimuth);
  if (delta > Math.PI) delta = Math.PI * 2 - delta;
  const warmth = Math.pow(clamp(1 - delta / 1.5, 0, 1), 2) * clamp(1 - elevation * 1.7, 0, 1);
  return mixColour(colour, SUN_GLOW, warmth * 0.75);
}

function buildSkyDome(gl) {
  const builder = new GeometryBuilder();
  const radius = 8600;
  const rings = 14, segments = 36;
  const point = (ring, seg) => {
    const phi = (ring / rings) * Math.PI * 0.62; // a little below the horizon
    const theta = (seg / segments) * Math.PI * 2;
    return [
      Math.sin(phi) * Math.cos(theta) * radius,
      Math.cos(phi) * radius - 300,
      Math.sin(phi) * Math.sin(theta) * radius,
    ];
  };
  const colourAt = (p) => {
    const len = Math.hypot(p[0], p[1] + 300, p[2]) || 1;
    return skyColour([p[0] / len, (p[1] + 300) / len, p[2] / len]);
  };
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segments; s++) {
      const a = point(r, s), b = point(r, s + 1), c = point(r + 1, s + 1), d = point(r + 1, s);
      builder.triangle(a, c, b, colourAt(a), 0.62, colourAt(c), colourAt(b));
      builder.triangle(a, d, c, colourAt(a), 0.62, colourAt(d), colourAt(c));
    }
  }
  // The sun itself: a bright core with a soft halo, low over the sea.
  builder.blob(-4700, 2350, -4150, 255, 255, 255, rgb(255, 226, 160), 1.9, 8, 14);
  builder.blob(-4700, 2350, -4150, 620, 620, 620, rgb(255, 170, 92, 0.26), 1.2, 6, 12);
  // A pale early moon in the east.
  builder.blob(5600, 3900, -2600, 260, 260, 260, rgb(238, 240, 248), 0.9, 7, 12);
  // First stars overhead, brighter away from the sunset.
  const rng = makeRng(777);
  for (let i = 0; i < 180; i++) {
    const theta = rng() * Math.PI * 2;
    const phi = Math.acos(1 - rng() * 0.72);
    const x = Math.sin(phi) * Math.cos(theta) * 8300;
    const y = Math.cos(phi) * 8300;
    const z = Math.sin(phi) * Math.sin(theta) * 8300;
    if (y < 1500) continue;
    const size = 9 + rng() * 15;
    builder.box(x, y, z, size, size, size, rgb(255, 250, 235), { emissive: 1.5 });
  }
  return builder.build(gl);
}

function buildClouds(gl) {
  const builder = new GeometryBuilder();
  const rng = makeRng(31337);
  const lit = rgb(255, 206, 178, 0.74);
  const shadowed = rgb(168, 152, 196, 0.70);
  for (let i = 0; i < 24; i++) {
    const angle = rng() * Math.PI * 2;
    const dist = 1500 + rng() * 4200;
    const cx = Math.cos(angle) * dist;
    const cz = Math.sin(angle) * dist;
    const cy = 620 + rng() * 780;
    const puffs = 5 + ((rng() * 5) | 0);
    for (let p = 0; p < puffs; p++) {
      const px = cx + (rng() - 0.5) * 560;
      const pz = cz + (rng() - 0.5) * 280;
      const py = cy + (rng() - 0.5) * 110;
      const rx = 120 + rng() * 210;
      builder.blob(px, py, pz, rx, rx * (0.34 + rng() * 0.16), rx * 0.62,
        rng() > 0.45 ? lit : shadowed, 0.30, 5, 9);
    }
  }
  // A low bank of cloud catching fire over the western sea.
  for (let i = 0; i < 9; i++) {
    const cx = -3800 + rng() * 1400;
    const cz = -2600 + i * 560 + rng() * 240;
    builder.blob(cx, 430 + rng() * 180, cz, 520 + rng() * 380, 78, 240,
      rgb(255, 178, 128, 0.82), 0.5, 5, 10);
  }
  return builder.build(gl);
}

function buildAurora(gl) {
  const builder = new GeometryBuilder();
  // Two wavy ribbons high in the northern sky, teal melting into violet.
  for (let ribbon = 0; ribbon < 2; ribbon++) {
    const baseY = 2350 + ribbon * 520;
    const baseZ = -5600 - ribbon * 700;
    const steps = 42;
    for (let i = 0; i < steps; i++) {
      const x0 = -5200 + (i / steps) * 10400;
      const x1 = -5200 + ((i + 1) / steps) * 10400;
      const wave = (x) => Math.sin(x / 1150 + ribbon * 1.7) * 330 + Math.sin(x / 430) * 90;
      const top = (x) => baseY + 560 + wave(x);
      const bottom = (x) => baseY + wave(x);
      const fade = Math.sin((i / steps) * Math.PI);
      const topColour = mixColour(rgb(64, 230, 190, 0), rgb(120, 90, 220, 0.05), ribbon * 0.6);
      const bottomColour = rgb(70, 255, 196, 0.13 * fade + 0.015);
      builder.triangle([x0, bottom(x0), baseZ], [x1, bottom(x1), baseZ], [x1, top(x1), baseZ],
        bottomColour, 1.25, bottomColour, topColour);
      builder.triangle([x0, bottom(x0), baseZ], [x1, top(x1), baseZ], [x0, top(x0), baseZ],
        bottomColour, 1.25, topColour, topColour);
    }
  }
  return builder.build(gl);
}

export function buildSky(gl) {
  return { dome: buildSkyDome(gl), clouds: buildClouds(gl), aurora: buildAurora(gl) };
}
