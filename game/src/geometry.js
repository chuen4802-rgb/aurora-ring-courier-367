// Triangle-soup builder: every mesh in the game (terrain, aircraft, town,
// rings, clouds) is assembled here with flat-shaded vertex colours and an
// emissive channel for lights, windows and the courier rings.
import { vec3 } from './math.js';

export class GeometryBuilder {
  constructor() {
    this.positions = [];
    this.normals = [];
    this.colours = [];
    this.emissive = [];
  }

  get vertexCount() { return this.positions.length / 3; }

  triangle(a, b, c, colour, emissive = 0, colourB = null, colourC = null) {
    const normal = vec3.normalize(vec3.cross(vec3.sub(b, a), vec3.sub(c, a)));
    const corners = [[a, colour], [b, colourB ?? colour], [c, colourC ?? colour]];
    for (const [p, col] of corners) {
      this.positions.push(p[0], p[1], p[2]);
      this.normals.push(normal[0], normal[1], normal[2]);
      this.colours.push(col[0], col[1], col[2], col[3] ?? 1);
      this.emissive.push(emissive);
    }
  }

  quad(a, b, c, d, colour, emissive = 0) {
    this.triangle(a, b, c, colour, emissive);
    this.triangle(a, c, d, colour, emissive);
  }

  // Axis-aligned box; optional yaw rotates it around its centre.
  box(cx, cy, cz, sx, sy, sz, colour, { yaw = 0, emissive = 0, topColour = null } = {}) {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    const corner = (x, y, z) => [cx + x * cos + z * sin, cy + y, cz - x * sin + z * cos];
    const p = [
      corner(-hx, -hy, -hz), corner(hx, -hy, -hz), corner(hx, hy, -hz), corner(-hx, hy, -hz),
      corner(-hx, -hy, hz), corner(hx, -hy, hz), corner(hx, hy, hz), corner(-hx, hy, hz),
    ];
    const shade = (f) => [colour[0] * f, colour[1] * f, colour[2] * f, colour[3] ?? 1];
    this.quad(p[3], p[2], p[6], p[7], topColour ?? shade(1.12), emissive); // top
    this.quad(p[0], p[4], p[5], p[1], shade(0.55), emissive);             // bottom
    this.quad(p[0], p[1], p[2], p[3], shade(0.86), emissive);             // north
    this.quad(p[5], p[4], p[7], p[6], shade(0.98), emissive);             // south
    this.quad(p[4], p[0], p[3], p[7], shade(0.74), emissive);             // west
    this.quad(p[1], p[5], p[6], p[2], shade(1.04), emissive);             // east
  }

  // Tapered box (frustum) along Z: front face at zFront with its own half-extents.
  taperedBox(zFront, zBack, frontHalf, backHalf, centreY, colour, emissive = 0) {
    const f = frontHalf, b = backHalf;
    const p = [
      [-f[0], centreY - f[1], zFront], [f[0], centreY - f[1], zFront],
      [f[0], centreY + f[1], zFront], [-f[0], centreY + f[1], zFront],
      [-b[0], centreY - b[1], zBack], [b[0], centreY - b[1], zBack],
      [b[0], centreY + b[1], zBack], [-b[0], centreY + b[1], zBack],
    ];
    const shade = (k) => [colour[0] * k, colour[1] * k, colour[2] * k, colour[3] ?? 1];
    this.quad(p[3], p[2], p[6], p[7], shade(1.14), emissive);
    this.quad(p[0], p[4], p[5], p[1], shade(0.6), emissive);
    this.quad(p[0], p[1], p[2], p[3], shade(0.95), emissive);
    this.quad(p[5], p[4], p[7], p[6], shade(0.9), emissive);
    this.quad(p[4], p[0], p[3], p[7], shade(0.78), emissive);
    this.quad(p[1], p[5], p[6], p[2], shade(1.05), emissive);
  }

  cone(cx, cy, cz, radius, height, colour, segments = 7, emissive = 0) {
    const tip = [cx, cy + height, cz];
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      const shade = 0.82 + 0.3 * ((i % 2) ? 1 : 0.4);
      this.triangle(
        [cx + Math.cos(a0) * radius, cy, cz + Math.sin(a0) * radius],
        [cx + Math.cos(a1) * radius, cy, cz + Math.sin(a1) * radius],
        tip,
        [colour[0] * shade, colour[1] * shade, colour[2] * shade, colour[3] ?? 1],
        emissive,
      );
    }
  }

  cylinder(cx, cy, cz, radius, height, colour, segments = 10, emissive = 0) {
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      const shade = 0.8 + 0.35 * Math.abs(Math.cos(a0));
      const col = [colour[0] * shade, colour[1] * shade, colour[2] * shade, colour[3] ?? 1];
      this.quad(
        [cx + Math.cos(a0) * radius, cy, cz + Math.sin(a0) * radius],
        [cx + Math.cos(a1) * radius, cy, cz + Math.sin(a1) * radius],
        [cx + Math.cos(a1) * radius, cy + height, cz + Math.sin(a1) * radius],
        [cx + Math.cos(a0) * radius, cy + height, cz + Math.sin(a0) * radius],
        col, emissive,
      );
    }
  }

  // Flattened ellipsoid for cloud puffs and hillocks.
  blob(cx, cy, cz, rx, ry, rz, colour, emissive = 0, rings = 5, segments = 9) {
    const point = (ring, seg) => {
      const phi = (ring / rings) * Math.PI;
      const theta = (seg / segments) * Math.PI * 2;
      return [
        cx + Math.sin(phi) * Math.cos(theta) * rx,
        cy + Math.cos(phi) * ry,
        cz + Math.sin(phi) * Math.sin(theta) * rz,
      ];
    };
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < segments; s++) {
        const shade = 0.88 + 0.2 * Math.sin((s / segments) * Math.PI);
        const col = [colour[0] * shade, colour[1] * shade, colour[2] * shade, colour[3] ?? 1];
        this.quad(point(r, s), point(r, s + 1), point(r + 1, s + 1), point(r + 1, s), col, emissive);
      }
    }
  }

  // Courier ring: a torus standing in the XY plane, facing +/-Z.
  ring(cx, cy, cz, radius, tube, colour, emissive = 1, segments = 40, sides = 8) {
    const point = (seg, side) => {
      const a = (seg / segments) * Math.PI * 2;
      const b = (side / sides) * Math.PI * 2;
      const ringR = radius + Math.cos(b) * tube;
      return [cx + Math.cos(a) * ringR, cy + Math.sin(a) * ringR, cz + Math.sin(b) * tube];
    };
    for (let s = 0; s < segments; s++) {
      for (let k = 0; k < sides; k++) {
        this.quad(point(s, k), point(s + 1, k), point(s + 1, k + 1), point(s, k + 1), colour, emissive);
      }
    }
  }

  // Flat disc in the XY plane (propeller blur, sun, target markers).
  disc(cx, cy, cz, radius, colour, emissive = 0, segments = 28) {
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      this.triangle(
        [cx, cy, cz],
        [cx + Math.cos(a0) * radius, cy + Math.sin(a0) * radius, cz],
        [cx + Math.cos(a1) * radius, cy + Math.sin(a1) * radius, cz],
        colour, emissive,
      );
    }
  }

  build(gl) {
    const makeBuffer = (data) => {
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
      return buffer;
    };
    return {
      positions: makeBuffer(this.positions),
      normals: makeBuffer(this.normals),
      colours: makeBuffer(this.colours),
      emissive: makeBuffer(this.emissive),
      count: this.vertexCount,
    };
  }
}

export const rgb = (r, g, b, a = 1) => [r / 255, g / 255, b / 255, a];
export function mixColour(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
    (a[3] ?? 1) + ((b[3] ?? 1) - (a[3] ?? 1)) * t,
  ];
}
