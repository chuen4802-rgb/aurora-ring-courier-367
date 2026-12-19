// The courier aircraft: a cream-and-teal low-wing prop plane built from
// tapered boxes and wing panels, with a glass canopy, spinning propeller,
// blinking navigation lights and retractable gear. Local axes: nose -Z,
// right wing +X, up +Y. Roughly 11 m long, 15 m span.
import { GeometryBuilder, rgb } from './geometry.js';

const CREAM = rgb(246, 238, 222);
const TEAL = rgb(22, 128, 132);
const ORANGE = rgb(244, 124, 52);
const DARK = rgb(44, 48, 58);
const TYRE = rgb(30, 30, 36);

// A wing panel from root to tip with dihedral, chord taper and thickness.
function wingPanel(builder, sign, rootX, tipX, rootY, tipY, rootChord, tipChord, centreZ, thickness, colour, tipColour) {
  const panel = (x, y, chord, zOff) => [
    [sign * x, y + thickness / 2, centreZ + zOff - chord / 2],
    [sign * x, y + thickness / 2, centreZ + zOff + chord / 2],
    [sign * x, y - thickness / 2, centreZ + zOff + chord / 2],
    [sign * x, y - thickness / 2, centreZ + zOff - chord / 2],
  ];
  const root = panel(rootX, rootY, rootChord, 0);
  const tip = panel(tipX, tipY, tipChord, 0.35);
  const order = sign > 0 ? [root, tip] : [tip, root];
  const [a, b] = order;
  builder.quad(a[0], b[0], b[1], a[1], colour);                       // top
  builder.quad(a[2], b[2], b[3], a[3], rgb(210, 198, 178));          // underside
  builder.quad(a[3], b[3], b[0], a[0], colour);                       // leading edge
  builder.quad(a[1], b[1], b[2], a[2], colour);                       // trailing edge
  builder.quad(tip[0], tip[1], tip[2], tip[3], tipColour);            // tip cap
}

function buildBody(gl) {
  const b = new GeometryBuilder();
  // Fuselage in three tapered sections: engine cowling, cabin, tail cone.
  b.taperedBox(-5.6, -2.2, [0.78, 0.82], [1.12, 1.05], 0.1, TEAL);
  b.taperedBox(-2.4, 1.6, [1.14, 1.08], [1.02, 0.98], 0.18, CREAM);
  b.taperedBox(1.4, 5.6, [1.0, 0.95], [0.30, 0.42], 0.42, CREAM);
  // Orange cheatline stripe along the cabin and tail.
  b.taperedBox(-2.35, 1.55, [1.16, 0.30], [1.04, 0.28], -0.28, ORANGE);
  b.taperedBox(1.5, 5.0, [1.02, 0.24], [0.42, 0.16], -0.05, ORANGE);
  // Engine intakes and exhaust stubs.
  b.box(-0.62, -0.42, -5.55, 0.55, 0.5, 0.3, DARK);
  b.box(0.62, -0.42, -5.55, 0.55, 0.5, 0.3, DARK);
  b.box(-1.05, -0.75, -3.4, 0.22, 0.22, 1.1, rgb(120, 110, 104));
  b.box(1.05, -0.75, -3.4, 0.22, 0.22, 1.1, rgb(120, 110, 104));
  // Main wing (low wing, slight dihedral) with teal tips and orange fences.
  wingPanel(b, 1, 0.7, 7.5, -0.55, 0.05, 2.5, 1.55, -0.7, 0.24, CREAM, TEAL);
  wingPanel(b, -1, 0.7, 7.5, -0.55, 0.05, 2.5, 1.55, -0.7, 0.24, CREAM, TEAL);
  b.box(7.45, 0.32, -0.35, 0.14, 0.62, 1.5, ORANGE);
  b.box(-7.45, 0.32, -0.35, 0.14, 0.62, 1.5, ORANGE);
  // Aileron hinge lines suggested with thin dark strips.
  b.box(4.6, -0.28, 0.42, 4.6, 0.1, 0.16, DARK);
  b.box(-4.6, -0.28, 0.42, 4.6, 0.1, 0.16, DARK);
  // Tailplane and fin with rudder.
  wingPanel(b, 1, 0.25, 3.1, 0.62, 0.78, 1.5, 1.0, 5.0, 0.16, CREAM, TEAL);
  wingPanel(b, -1, 0.25, 3.1, 0.62, 0.78, 1.5, 1.0, 5.0, 0.16, CREAM, TEAL);
  const fin = [[-0.09, 0.6, 3.6], [0.09, 0.6, 3.6], [0.09, 0.6, 5.7], [-0.09, 0.6, 5.7],
    [-0.09, 2.75, 5.15], [0.09, 2.75, 5.15], [0.09, 2.75, 5.85], [-0.09, 2.75, 5.85]];
  b.quad(fin[0], fin[3], fin[6], fin[4], TEAL);
  b.quad(fin[1], fin[5], fin[7], fin[2], TEAL);
  b.quad(fin[4], fin[6], fin[7], fin[5], ORANGE);
  b.quad(fin[3], fin[2], fin[7], fin[6], TEAL);
  // Canopy frame pillars (the glass itself is a separate transparent mesh).
  b.box(-0.86, 1.28, -1.55, 0.14, 0.95, 0.16, DARK);
  b.box(0.86, 1.28, -1.55, 0.14, 0.95, 0.16, DARK);
  b.box(0, 1.78, -0.2, 1.5, 0.14, 0.18, DARK);
  // Navigation lights: red port, green starboard, white tail, amber beacon.
  b.box(-7.55, 0.05, -0.35, 0.34, 0.3, 0.5, rgb(255, 52, 44), { emissive: 2.2 });
  b.box(7.55, 0.05, -0.35, 0.34, 0.3, 0.5, rgb(52, 255, 140), { emissive: 2.2 });
  b.box(0, 0.55, 5.78, 0.3, 0.28, 0.24, rgb(255, 250, 238), { emissive: 2.0 });
  b.box(0, 2.86, 5.5, 0.3, 0.26, 0.3, rgb(255, 70, 50), { emissive: 2.4 });
  // Landing light in the left wing root, throwing its glow on approach.
  b.box(-1.7, -0.5, -1.98, 0.85, 0.42, 0.14, rgb(255, 244, 205), { emissive: 2.6 });
  b.box(1.7, -0.5, -1.98, 0.85, 0.42, 0.14, rgb(255, 244, 205), { emissive: 2.6 });
  // Courier cargo pod under the belly.
  b.taperedBox(-1.6, 1.8, [0.62, 0.42], [0.5, 0.36], -1.18, ORANGE);
  return b.build(gl);
}

function buildCanopyGlass(gl) {
  const b = new GeometryBuilder();
  b.blob(0, 0.95, -0.55, 0.92, 0.86, 1.75, rgb(150, 216, 240, 0.42), 0.5, 6, 12);
  return b.build(gl);
}

function buildPropeller(gl) {
  const b = new GeometryBuilder();
  // Two blades with orange tips plus a teal spinner, in the XY plane.
  for (const sign of [1, -1]) {
    b.box(0, sign * 1.55, 0, 0.34, 2.9, 0.09, DARK);
    b.box(0, sign * 2.82, 0, 0.36, 0.5, 0.1, ORANGE);
  }
  b.blob(0, 0, -0.28, 0.42, 0.42, 0.62, TEAL, 0.15, 6, 10);
  return b.build(gl);
}

function buildPropellerDisc(gl) {
  const b = new GeometryBuilder();
  b.disc(0, 0, 0, 3.05, rgb(226, 232, 240, 0.16), 0.25, 36);
  b.disc(0, 0, -0.02, 2.2, rgb(255, 220, 180, 0.10), 0.25, 32);
  return b.build(gl);
}

function buildLandingGear(gl) {
  const b = new GeometryBuilder();
  const strut = rgb(198, 202, 210);
  for (const sign of [1, -1]) {
    b.cylinder(sign * 2.1, -2.05, -0.55, 0.13, 1.5, strut, 6);
    b.blob(sign * 2.1, -2.25, -0.55, 0.34, 0.52, 0.52, TYRE, 0, 6, 10);
    b.blob(sign * 2.1, -2.25, -0.55, 0.38, 0.3, 0.3, strut, 0.1, 5, 8);
    b.box(sign * 2.1, -1.35, -0.55, 0.5, 0.75, 1.25, TEAL); // gear door
  }
  b.cylinder(0, -1.95, -4.15, 0.11, 1.25, strut, 6);
  b.blob(0, -2.12, -4.15, 0.26, 0.4, 0.4, TYRE, 0, 6, 10);
  return b.build(gl);
}

export function buildAircraft(gl) {
  return {
    body: buildBody(gl),
    glass: buildCanopyGlass(gl),
    propeller: buildPropeller(gl),
    propellerDisc: buildPropellerDisc(gl),
    gear: buildLandingGear(gl),
  };
}

// The supply crate dropped in the Cargo Drop mission, parachute and all.
export function buildCargoCrate(gl) {
  const b = new GeometryBuilder();
  b.box(0, 0, 0, 1.7, 1.7, 1.7, rgb(214, 164, 92), { topColour: rgb(188, 138, 74) });
  b.box(0, 0, 0, 1.78, 0.4, 1.78, ORANGE);
  b.box(0, 0, 0, 0.4, 1.78, 1.78, TEAL);
  b.cone(0, 2.6, 0, 2.6, 1.5, rgb(255, 140, 70), 10, 0.25); // canopy
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    b.box(sx * 1.15, 1.9, sz * 1.15, 0.07, 2.1, 0.07, DARK);
  }
  b.box(0, 1.0, 0, 0.5, 0.5, 0.5, rgb(255, 214, 130), { emissive: 1.8 });
  return b.build(gl);
}
