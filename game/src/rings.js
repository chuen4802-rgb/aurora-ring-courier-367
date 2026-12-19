// Courier rings and objective markers. The next ring burns aurora-green,
// upcoming rings glow courier-gold, and cleared rings fade to a dim teal so
// the route reads at a glance from the cockpit.
import { GeometryBuilder, rgb } from './geometry.js';

export const RING_RADIUS = 34;

function ringMesh(gl, colour, emissive) {
  const b = new GeometryBuilder();
  b.ring(0, 0, 0, RING_RADIUS, 1.9, colour, emissive, 44, 8);
  // Four chevron studs around the rim so rotation/scale read in screenshots.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    b.box(Math.cos(a) * RING_RADIUS, Math.sin(a) * RING_RADIUS, 0, 5.2, 5.2, 4.6,
      rgb(255, 246, 220), { emissive: emissive + 0.5 });
  }
  return b.build(gl);
}

export function buildRingMeshes(gl) {
  return {
    next: ringMesh(gl, rgb(84, 255, 190), 1.75),
    upcoming: ringMesh(gl, rgb(255, 186, 74), 1.35),
    cleared: ringMesh(gl, rgb(70, 140, 150, 0.55), 0.35),
  };
}

// Vertical beacon column + ground target disc for the cargo drop zone and
// the landing threshold marker.
export function buildBeaconMesh(gl, colour = rgb(84, 255, 190)) {
  const b = new GeometryBuilder();
  b.cylinder(0, 0, 0, 3.2, 420, [colour[0], colour[1], colour[2], 0.20], 12, 1.1);
  b.cylinder(0, 0, 0, 1.3, 420, [1, 1, 1, 0.35], 8, 1.5);
  return b.build(gl);
}

export function buildTargetDiscMesh(gl, colour = rgb(255, 196, 84)) {
  const b = new GeometryBuilder();
  // Flat rings lying on the ground: rotate by building in XZ via thin boxes.
  for (const radius of [16, 30, 46]) {
    const segments = 36;
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      b.box(Math.cos(a) * radius, 0.6, Math.sin(a) * radius, 4.6, 1.1, 4.6, colour, { emissive: 1.5 });
    }
  }
  b.box(0, 0.7, 0, 7, 1.3, 7, rgb(255, 250, 235), { emissive: 1.9 });
  return b.build(gl);
}

// Wingtip vapour trails are drawn as fading ribbon segments in main.js using
// this small unit quad; kept here so all marker geometry lives together.
export function buildTrailQuad(gl) {
  const b = new GeometryBuilder();
  b.quad([-0.5, 0, 0], [0.5, 0, 0], [0.5, 0, -1], [-0.5, 0, -1], rgb(255, 244, 230, 0.35), 0.4);
  return b.build(gl);
}
